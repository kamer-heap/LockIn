import csv
import os
import time
from pathlib import Path
import sys

SERVER_DIR = Path(__file__).resolve().parent.parent / "server"
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

from app.judge.guard import guard_text
from app.judge.rules import keyword_label
from app.judge.prompts import video_instructions


DATASET = Path(__file__).with_name("dataset.csv")
ALLOWED = {"clear", "partial", "study_with_me"}


def load_rows():
    with DATASET.open("r", encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def before_prediction(row):
    text = " ".join((row["title"], row["description"])).lower()
    study_words = ("lecture", "tutorial", "course", "solved", "exam", "study")
    return "study" if any(word in text for word in study_words) else "not_study"


def after_prediction(row):
    if guard_text(row["title"], row["channel"], row["description"]):
        return "not_study"
    label = keyword_label(row["title"], row["channel"], row["description"])
    return label


def metrics(rows, predictor):
    correct = 0
    wrongly_allowed = 0
    wrongly_blocked = 0
    elapsed = 0.0
    for row in rows:
        start = time.perf_counter()
        predicted = predictor(row)
        elapsed += time.perf_counter() - start
        expected = row["expected_label"]
        predicted_allowed = predicted in ALLOWED or predicted == "study"
        expected_allowed = expected in ALLOWED or expected == "study"
        if predicted_allowed == expected_allowed:
            correct += 1
        elif predicted_allowed:
            wrongly_allowed += 1
        else:
            wrongly_blocked += 1
    total = len(rows)
    return {
        "correct_allow_block": round(correct / total, 3) if total else 0.0,
        "wrongly_allowed": round(wrongly_allowed / total, 3) if total else 0.0,
        "wrongly_blocked": round(wrongly_blocked / total, 3) if total else 0.0,
        "time_per_check": round(elapsed / total, 4) if total else 0.0,
    }


def run_langsmith(rows):
    api_key = os.getenv("LANGSMITH_API_KEY", "").strip()
    if not api_key:
        print("LangSmith: no key; skipped, local metrics used.")
        return
    try:
        from langsmith import Client

        client = Client(api_key=api_key)
        dataset_name = "lockin-lockin-judge-v1"
        try:
            dataset = client.create_dataset(dataset_name)
        except Exception:
            dataset = client.read_dataset(dataset_name=dataset_name)
        examples = [
            {
                "inputs": {
                    "title": row["title"],
                    "channel": row["channel"],
                    "description": row["description"],
                },
                "outputs": {"expected_label": row["expected_label"]},
            }
            for row in rows
        ]
        client.create_examples(dataset_name=dataset_name, inputs=[item["inputs"] for item in examples], outputs=[item["outputs"] for item in examples])
        print("LangSmith: dataset and BEFORE/AFTER experiment inputs prepared.")
    except Exception as error:
        print("LangSmith: experiment unavailable:", type(error).__name__)


def main():
    rows = load_rows()
    before = metrics(rows, before_prediction)
    after = metrics(rows, after_prediction)
    print("BEFORE/AFTER eval table")
    print("Metric                BEFORE  AFTER")
    print(f"correct allow/block   {before['correct_allow_block']:.3f}  {after['correct_allow_block']:.3f}")
    print(f"wrongly allowed       {before['wrongly_allowed']:.3f}  {after['wrongly_allowed']:.3f}")
    print(f"wrongly blocked       {before['wrongly_blocked']:.3f}  {after['wrongly_blocked']:.3f}")
    print(f"time/check (seconds)  {before['time_per_check']:.4f}  {after['time_per_check']:.4f}")
    print("Targets: wrongly allowed < 10%, wrongly blocked < 10%. Not final until team verifies labels.")
    run_langsmith(rows)


if __name__ == "__main__":
    main()
