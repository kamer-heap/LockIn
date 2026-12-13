import csv
import subprocess
import sys
from collections import Counter
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
DATASET = ROOT / "evals" / "dataset.csv"


def test_starter_dataset_has_60_rows_and_required_labels():
    with DATASET.open("r", encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    assert len(rows) == 60
    counts = Counter(row["expected_label"] for row in rows)
    assert counts["clear"] == 15
    assert counts["partial"] == 8
    assert counts["study_with_me"] == 7
    assert counts["music"] == 10
    assert counts["not_study"] >= 20
    urdu_rows = [
        row for row in rows
        if any(word in (row["title"] + " " + row["description"]).lower()
               for word in ("urdu", "roman urdu"))
    ]
    assert len(urdu_rows) >= 5


def test_evals_script_runs_without_langsmith():
    result = subprocess.run(
        [sys.executable, str(ROOT / "evals" / "run_evals.py")],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert result.returncode == 0
    assert "BEFORE/AFTER eval table" in result.stdout
