"""Paths, rules and shared constants."""

from __future__ import annotations

import os
from pathlib import Path

ENGINE_ROOT = Path(__file__).resolve().parent.parent


def load_env() -> None:
    """Read .env files without ever overriding a real environment variable.

    Both the repository root and engine/ are supported; a value in engine/.env
    wins over the same key at the root because it is more specific.
    """
    try:
        from dotenv import dotenv_values
    except ImportError:  # the engine still works with plain environment vars
        return
    merged: dict[str, str] = {}
    for candidate in (ENGINE_ROOT.parent / ".env", ENGINE_ROOT / ".env"):
        if candidate.is_file():
            merged.update({k: v for k, v in dotenv_values(candidate).items() if v is not None})
    for key, value in merged.items():
        if key not in os.environ:
            os.environ[key] = value


load_env()

DATA_DIR = Path(os.environ.get("NOQA_DATA", ENGINE_ROOT / "data"))
REPO_DIR = DATA_DIR / "repos"
OUT_DIR = Path(os.environ.get("NOQA_OUT", ENGINE_ROOT / "out"))
WEB_DATA = ENGINE_ROOT.parent / "web" / "data" / "report.json"

# Rules we investigate. Each maps to a human label used in the report.
RULES = {
    "E402": "Module level import not at top of file",
    "B008": "Function call in default argument",
    "RUF012": "Mutable class attribute should be annotated with ClassVar",
}

# Directories that are not first-party source.
SKIP_DIRS = {
    ".git", ".venv", "venv", "node_modules", "build", "dist", "site-packages",
    "__pycache__", ".mypy_cache", ".pytest_cache", ".ruff_cache", "vendor",
    "vendored", "third_party", ".tox", ".eggs",
}

# How many source lines of context we keep around a suppression.
CONTEXT_LINES = 14
# Hard cap on a single evidence snippet, in characters.
MAX_SNIPPET_CHARS = 2400


def ensure_dirs() -> None:
    for path in (DATA_DIR, REPO_DIR, OUT_DIR):
        path.mkdir(parents=True, exist_ok=True)
