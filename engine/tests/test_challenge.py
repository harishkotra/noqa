import subprocess
import sys

from noqa_engine.challenge import evaluate, probes, rank


def test_import_order(tmp_path):
    docs, gold = probes(17)
    for name, code in docs.items():
        (tmp_path / name.split("/")[1]).write_text(code)
    for case in gold:
        source = docs[case["chain"][0].split(":")[0]]
        a, b, c, d = source.splitlines()

        def observed(lines):
            return subprocess.check_output(
                [sys.executable, "-S", "-c", "\n".join(lines) + "\nprint(result)"],
                cwd=tmp_path,
            )

        assert (observed([a, b, c, d]) != observed([a, c, b, d])) == case["changes"]


def test_credit_requires_evidence_and_verdict():
    docs, gold = probes(5)
    row = dict(gold[0], reason="read timing")
    wrong = dict(row, changes=not row["changes"])
    assert evaluate([row], gold, [])["correct"] == 0
    assert evaluate([wrong], gold, [0])["grounded"] == 1
    assert evaluate([wrong, row], gold, [0])["correct"] == 0
    assert evaluate([row, row], gold, [0])["correct"] == 1
    assert evaluate([{}, None], gold, [0])["invalid"] == 2
    assert rank({k: (v, 100) for k, v in docs.items()}, True)[:3] == [
        c.split(":")[0] for c in gold[0]["chain"]
    ]


def test_blind_review():
    from noqa_engine.challenge import review_card

    row = dict(
        chain=["a/b/x.py:1", "a/b/x.py:9", "unknown"],
        changes=True,
        reason="snapshot",
        strategy="4M",
    )
    card = review_card(row, {"a/b/x.py": ("import os", 2)}, {"a/b": "abc"})
    assert "strategy" not in card
    assert card["evidence"][0]["commit"] == "abc"
    assert "error" in card["evidence"][1]
    assert "error" in card["evidence"][2]
