"""Discover cloned repositories and record exactly what we analysed."""

from __future__ import annotations

import subprocess
from pathlib import Path

from .config import REPO_DIR
from .models import Repo


def _git(repo_path: Path, *args: str) -> str:
    out = subprocess.run(
        ["git", "-C", str(repo_path), *args],
        capture_output=True, text=True, check=True,
    )
    return out.stdout.strip()


def repo_dir(name: str) -> Path:
    """Map owner/name to the clone directory, tolerating both separator styles."""
    candidates = [
        REPO_DIR / name.replace("/", "__", 1),
        REPO_DIR / name.replace("/", "_", 1),
        REPO_DIR / name,
    ]
    for candidate in candidates:
        if candidate.is_dir():
            return candidate
    return candidates[0]


def discover() -> list[Repo]:
    repos: list[Repo] = []
    if not REPO_DIR.exists():
        return repos
    for path in sorted(REPO_DIR.iterdir()):
        if not (path / ".git").is_dir():
            continue
        name = path.name.replace("__", "/", 1) if "__" in path.name else path.name.replace("_", "/", 1)
        try:
            commit = _git(path, "rev-parse", "HEAD")
        except subprocess.CalledProcessError:
            continue
        files = [p for p in path.rglob("*") if p.is_file() and ".git" not in p.parts]
        py = [p for p in files if p.suffix == ".py"]
        repos.append(Repo(name=name, path=str(path), commit=commit,
                          files=len(files), python_files=len(py)))
    return repos
