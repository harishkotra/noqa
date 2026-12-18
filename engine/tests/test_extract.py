import ast
import textwrap

from noqa_engine.extract import (
    _before_nodes,
    _block,
    _classify,
    _noqa_comments,
    _statement_for_line,
    parent_map,
)
from noqa_engine.pack import count_tokens, pack_request

SOURCE = textwrap.dedent(
    """\
    import sys
    sys.path.insert(0, "vendor")

    import json  # noqa: E402
    """
)


def test_noqa_codes_are_parsed():
    found = _noqa_comments(SOURCE)
    assert len(found) == 1
    line, _, codes = found[0]
    assert line == 4
    assert codes == ["E402"]


def test_bare_noqa_has_no_codes():
    found = _noqa_comments("import json  # noqa\n")
    assert found[0][2] == []


def test_statement_and_classification():
    tree = ast.parse(SOURCE)
    parents = parent_map(tree)
    statement, chain = _statement_for_line(tree, 4, parents)
    before = _before_nodes(statement, chain)
    assert [n.lineno for n in before] == [1, 2]
    category = _classify(statement, ["import sys", 'sys.path.insert(0, "vendor")'], chain, SOURCE)
    assert category == "sys.path setup"


def test_block_is_parseable_and_has_no_noqa():
    tree = ast.parse(SOURCE)
    parents = parent_map(tree)
    statement, chain = _statement_for_line(tree, 4, parents)
    block = _block(statement, _before_nodes(statement, chain), SOURCE)
    assert "noqa" not in block
    ast.parse(block)


def test_pack_ledger_matches_sections():
    sections = {"implementation": "def rule(): ...", "examples": "import os\n" * 20}
    request = pack_request("E402", "import order", sections)
    assert set(request["ledger"]) == {"implementation", "examples"}
    assert request["ledger"]["examples"] > request["ledger"]["implementation"]
    assert request["total_tokens"] == count_tokens(request["system"]) + count_tokens(request["user"])
