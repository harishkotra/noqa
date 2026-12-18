"""Small dataclasses shared across the pipeline."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass
class Repo:
    name: str                 # owner/name
    path: str
    commit: str
    files: int = 0
    python_files: int = 0

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class Suppression:
    id: str
    repo: str
    path: str
    line: int
    codes: list[str]
    raw: str
    statement: str
    enclosing: str
    before: list[str]
    block: str
    context: str
    category: str
    shape: str
    verified: bool = False
    obsolete: bool = False
    url: str = ""
    tokens: int = 0

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class Diagnostics:
    """Ruff output for one repository, keyed by (relative path, line)."""

    suppressed: dict[tuple[str, int], list[str]] = field(default_factory=dict)
    active: dict[tuple[str, int], list[str]] = field(default_factory=dict)
