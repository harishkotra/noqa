"""Extract suppression comments together with the code they silence.

The interesting part is not the comment, it is the decision behind it. For every
``# noqa`` we recover the statement it applies to, the enclosing definition, the
statements that ran before it, and a coarse structural classification. That is
the unit Savant reasons over.
"""

from __future__ import annotations

import ast
import hashlib
import io
import re
import textwrap
import tokenize
from collections.abc import Iterable
from pathlib import Path

from .config import CONTEXT_LINES, MAX_SNIPPET_CHARS, SKIP_DIRS
from .models import Repo, Suppression

NOQA_RE = re.compile(r"#\s*noqa\b(?::\s*([A-Za-z0-9_,\s]+))?", re.IGNORECASE)
OTHER_SUPPRESSIONS = {
    "type: ignore": re.compile(r"#\s*type:\s*ignore", re.IGNORECASE),
    "pylint: disable": re.compile(r"#\s*pylint:\s*disable", re.IGNORECASE),
    "pyright: ignore": re.compile(r"#\s*pyright:\s*ignore", re.IGNORECASE),
    "mypy: ignore": re.compile(r"#\s*mypy:\s*ignore", re.IGNORECASE),
    "eslint-disable": re.compile(r"//\s*eslint-disable|/\*\s*eslint-disable", re.IGNORECASE),
    "ts-ignore": re.compile(r"//\s*@ts-(ignore|expect-error)", re.IGNORECASE),
    "clippy allow": re.compile(r"#\[allow\(clippy::", re.IGNORECASE),
}


def iter_python_files(root: Path) -> Iterable[Path]:
    for path in root.rglob("*.py"):
        if any(part in SKIP_DIRS for part in path.parts):
            continue
        try:
            if path.stat().st_size > 2_000_000:
                continue
        except OSError:
            continue
        yield path


def _noqa_comments(source: str) -> list[tuple[int, str, list[str]]]:
    found: list[tuple[int, str, list[str]]] = []
    try:
        tokens = tokenize.generate_tokens(io.StringIO(source).readline)
        for tok in tokens:
            if tok.type != tokenize.COMMENT:
                continue
            match = NOQA_RE.search(tok.string)
            if not match:
                continue
            codes = []
            if match.group(1):
                codes = [c.strip().upper() for c in re.split(r"[,\s]+", match.group(1)) if c.strip()]
            found.append((tok.start[0], tok.string, codes))
    except (tokenize.TokenError, IndentationError):
        return found
    return found


def _node_summary(node: ast.AST, source: str) -> str:
    try:
        text = ast.get_source_segment(source, node) or ""
    except Exception:
        text = ""
    text = " ".join(text.split())
    if len(text) > 180:
        text = text[:177] + "..."
    return text


def _shape(node: ast.AST) -> str:
    if isinstance(node, ast.Import):
        return "import"
    if isinstance(node, ast.ImportFrom):
        return "from-import"
    if isinstance(node, ast.Expr) and isinstance(node.value, ast.Call):
        func = node.value.func
        parts: list[str] = []
        while isinstance(func, ast.Attribute):
            parts.append(func.attr)
            func = func.value
        if isinstance(func, ast.Name):
            parts.append(func.id)
        return ".".join(reversed(parts)) or "call"
    if isinstance(node, ast.Assign):
        targets = [t.id for t in node.targets if isinstance(t, ast.Name)]
        return "assign:" + ",".join(targets[:2]) if targets else "assign"
    if isinstance(node, ast.If):
        return "if"
    if isinstance(node, ast.Try):
        return "try"
    if isinstance(node, (ast.With, ast.AsyncWith)):
        return "with"
    return type(node).__name__.lower()


def classify_text(statement: str, before: list[str], parent_types: set[str] | None = None) -> str:
    """Structural classification usable both live and over saved evidence."""
    blob = " ".join(before + [statement])
    parents = parent_types or set()
    if "Try" in parents and re.search(r"ImportError|ModuleNotFoundError|Exception", blob):
        return "optional dependency"
    if re.search(r"pytest\.importorskip|pytestmark|pytest\.mark", blob):
        return "test configuration"
    if re.search(r"require_driver|importorskip|skipif", blob):
        return "optional dependency"
    if re.search(r"\bsys\.path\.(insert|append|extend)\b", blob):
        return "sys.path setup"
    if re.search(r"load_dotenv|dotenv|os\.environ", blob):
        return "environment setup"
    if re.search(r"matplotlib\.use|matplotlib\.pyplot", blob):
        return "plot backend"
    if re.search(r"warnings\.filterwarnings|simplefilter", blob):
        return "warning configuration"
    if re.search(r"logging\.(basicConfig|getLogger|config)", blob):
        return "logging configuration"
    if re.search(r"django\.setup|settings\.configure|apps\.populate", blob):
        return "framework setup"
    if re.search(r"\brevision\s*=\s*[\"']", blob) and re.search(r"\bdown_revision\s*=", blob):
        return "migration metadata"
    if re.search(r"\bDAG\(|\bwith\s+(?:models\.)?DAG", blob):
        return "dag definition"
    if re.search(r"tests_common|conftest|test_utils|pytest_plugins|\bfixtures\b", blob):
        return "test harness"
    if re.search(r"inject_\w+|register|entry_point|pkg_resources|importlib\.metadata", blob):
        return "plugin registration"
    if any(re.match(r"^[A-Z][A-Z0-9_]*\s*(?::[^=]+)?=", b.strip()) for b in before):
        return "configuration bootstrap"
    if "If" in parents or any(b.strip().startswith("if ") for b in before):
        return "conditional import"
    if re.search(r"__file__|Path\(__file__\)|\b\w*(?:path|chdir)\w*\(", blob):
        return "path setup"
    if re.search(r"monkeypatch|patch\(|\b\w+(?:\.\w+)+\s*=\s*", blob):
        return "monkeypatch"
    if any(re.match(r"^(async )?(def|class) ", b.strip()) for b in before):
        return "definition before import"
    return "unclassified"


def _classify(statement: ast.AST, before: list[str], ancestors: list[ast.AST], source: str) -> str:
    parent_types = {type(a).__name__ for a in ancestors}
    return classify_text(_node_summary(statement, source), before, parent_types)


def _context(source_lines: list[str], line: int) -> str:
    start = max(1, line - CONTEXT_LINES)
    end = min(len(source_lines), line + CONTEXT_LINES)
    out = []
    for n in range(start, end + 1):
        marker = ">" if n == line else " "
        out.append(f"{marker}{n:5d}  {source_lines[n - 1]}")
    text = "\n".join(out)
    return text[:MAX_SNIPPET_CHARS]


def parent_map(tree: ast.AST) -> dict[ast.AST, ast.AST]:
    parents: dict[ast.AST, ast.AST] = {}
    for parent in ast.walk(tree):
        for child in ast.iter_child_nodes(parent):
            parents[child] = parent
    return parents


def _statement_for_line(tree: ast.Module, line: int,
                        parents: dict[ast.AST, ast.AST] | None = None) -> tuple[ast.AST | None, list[ast.AST]]:
    """Smallest statement containing the line, plus its ancestor chain."""
    best: ast.AST | None = None
    best_span = 10**9
    if parents is None:
        parents = parent_map(tree)
    for node in ast.walk(tree):
        if not isinstance(node, ast.stmt):
            continue
        start = getattr(node, "lineno", 0)
        end = getattr(node, "end_lineno", start)
        if start <= line <= end and (end - start) < best_span:
            best, best_span = node, end - start
    chain: list[ast.AST] = []
    node = best
    while node is not None:
        chain.append(node)
        node = parents.get(node)
    return best, chain


def _enclosing(chain: list[ast.AST]) -> str:
    for node in chain:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            return f"function {node.name}"
        if isinstance(node, ast.ClassDef):
            return f"class {node.name}"
    return "module"


def _before_nodes(statement: ast.AST, chain: list[ast.AST], limit: int = 8) -> list[ast.stmt]:
    for ancestor in chain[1:]:
        body = getattr(ancestor, "body", None)
        if not isinstance(body, list):
            continue
        for i, node in enumerate(body):
            if node is statement:
                return [n for n in body[max(0, i - limit):i] if isinstance(n, ast.stmt)]
    return []


def _before(statement: ast.AST, chain: list[ast.AST], source: str) -> list[str]:
    return [_node_summary(n, source) for n in _before_nodes(statement, chain)]


def _block(statement: ast.AST, before_nodes: list[ast.stmt], source: str) -> str:
    """A dedented, parseable fragment: preceding siblings plus the statement."""
    lines = source.splitlines()
    start = min([statement.lineno] + [n.lineno for n in before_nodes])
    end = getattr(statement, "end_lineno", statement.lineno)
    raw = lines[start - 1:end]
    raw = [NOQA_RE.sub("", line) for line in raw]
    text = textwrap.dedent("\n".join(raw)).strip()
    try:
        ast.parse(text)
        return text[:2000]
    except SyntaxError:
        text = textwrap.dedent(ast.get_source_segment(source, statement) or "")
        try:
            ast.parse(text)
            return NOQA_RE.sub("", text)[:2000]
        except SyntaxError:
            return ""


def document_repo(repo: Repo) -> tuple[list[Suppression], dict[str, int]]:
    root = Path(repo.path)
    suppressions: list[Suppression] = []
    other_counts = {k: 0 for k in OTHER_SUPPRESSIONS}
    for path in iter_python_files(root):
        rel = str(path.relative_to(root))
        try:
            source = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        for kind, pattern in OTHER_SUPPRESSIONS.items():
            if path.suffix == ".py" and kind in ("eslint-disable", "ts-ignore", "clippy allow"):
                continue
            other_counts[kind] += len(pattern.findall(source))
        comments = _noqa_comments(source)
        if not comments:
            continue
        try:
            tree = ast.parse(source)
        except SyntaxError:
            continue
        lines = source.splitlines()
        parents = parent_map(tree)
        for line, raw, codes in comments:
            statement, chain = _statement_for_line(tree, line, parents)
            if statement is None:
                continue
            before_nodes = _before_nodes(statement, chain)
            before = [_node_summary(n, source) for n in before_nodes]
            category = _classify(statement, before, chain, source)
            block = _block(statement, before_nodes, source)
            statement_src = ast.get_source_segment(source, statement) or ""
            if len(statement_src) > 400:
                statement_src = statement_src[:397] + "..."
            digest = hashlib.sha1(
                f"{repo.name}:{rel}:{line}:{raw}".encode()
            ).hexdigest()[:12]
            suppressions.append(Suppression(
                id=digest,
                repo=repo.name,
                path=rel,
                line=line,
                codes=codes,
                raw=raw.strip(),
                statement=statement_src,
                enclosing=_enclosing(chain),
                before=before,
                block=block,
                context=_context(lines, line),
                category=category,
                shape=_shape(statement),
                url=f"https://github.com/{repo.name}/blob/{repo.commit}/{rel}#L{line}",
            ))
    return suppressions, other_counts
