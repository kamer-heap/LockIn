import pytest
from fastapi.testclient import TestClient

import app.db as db
import app.main as main_module
from app.config import LOCKIN_TOKEN
from app.judge.graph import Judge
from app.main import app


headers = {"X-LockIn-Token": LOCKIN_TOKEN}
client = TestClient(app)


@pytest.fixture(autouse=True)
def isolated_database(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "lockin.db")
    db.init_db()
    monkeypatch.setenv("LOCKIN_DEV", "1")
    monkeypatch.setattr(main_module, "judge", Judge(
        gemini=lambda kind, *args: {"study": 1.0} if kind == "search" else {"clear": 1.0},
        groq=lambda kind, *args: {"study": 1.0} if kind == "search" else {"clear": 1.0},
    ))
    monkeypatch.setattr(main_module, "suggest_search", lambda goal, courses: "database lecture")
    client.put(
        "/settings",
        headers=headers,
        json={"courses": ["Database"], "exams": [], "measure_mode": False, "consent": True},
    )
    yield


def start_and_allow_search():
    client.post(
        "/session/start",
        headers=headers,
        json={"goal": "Database", "minutes": 30, "mode": "daily", "study_min": 25, "break_min": 5},
    )
    allowed = client.post(
        "/check/search",
        headers=headers,
        json={"query": "database lecture"},
    )
    assert allowed.status_code == 200
    assert allowed.json()["allow"] is True


def test_batch_limit():
    start_and_allow_search()
    items = [
        {
            "video_id": "abcdefghijk"[:-1] + str(index),
            "title": "Database lecture",
            "channel": "University",
            "is_short": False,
        }
        for index in range(21)
    ]
    response = client.post(
        "/check/batch",
        headers=headers,
        json={"items": items},
    )
    assert response.status_code == 422


def test_batch_requires_allowed_search():
    client.post(
        "/session/start",
        headers=headers,
        json={"goal": "Database", "minutes": 30, "mode": "daily", "study_min": 25, "break_min": 5},
    )
    response = client.post(
        "/check/batch",
        headers=headers,
        json={"items": [{
            "video_id": "abcdefghijk",
            "title": "Database lecture",
            "channel": "University",
            "is_short": False,
        }]},
    )
    assert response.status_code == 409


def test_batch_filters_allowed_items(monkeypatch):
    start_and_allow_search()
    monkeypatch.setattr(
        main_module,
        "classify_batch_with_groq",
        lambda items, courses: [{"clear": 1.0}] * len(items),
    )
    monkeypatch.setattr(
        main_module.judge,
        "gemini",
        lambda *args: (_ for _ in ()).throw(RuntimeError("Gemini down")),
    )
    response = client.post(
        "/check/batch",
        headers=headers,
        json={"items": [
            {"video_id": "abcdefghijk", "title": "Database lecture", "channel": "University", "is_short": False},
            {"video_id": "lmnopqrstuv", "title": "Music song", "channel": "Artist", "is_short": False},
        ]},
    )
    assert response.status_code == 200
    assert len(response.json()["items"]) == 2
