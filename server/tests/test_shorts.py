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
        json={"query": "database joins"},
    )
    assert allowed.status_code == 200
    assert allowed.json()["allow"] is True


def test_unapproved_short_is_blocked():
    start_and_allow_search()
    response = client.post(
        "/check/video",
        headers=headers,
        json={"video_id": "abcdefghijk", "is_short": True, "description": ""},
    )
    assert response.status_code == 200
    assert response.json()["allow"] is False


def test_approved_short_redirects_to_watch():
    start_and_allow_search()
    batch = client.post(
        "/check/batch",
        headers=headers,
        json={"items": [{
            "video_id": "abcdefghijk",
            "title": "Database joins short",
            "channel": "University",
            "is_short": True,
        }]},
    )
    assert batch.status_code == 200
    assert batch.json()["items"][0]["allow"] is True

    response = client.post(
        "/check/video",
        headers=headers,
        json={"video_id": "abcdefghijk", "is_short": False, "description": ""},
    )
    assert response.status_code == 200
    assert response.json()["allow"] is True
    assert response.json()["redirect_url"] == "/watch?v=abcdefghijk"


def test_approved_list_cleared_at_daily_end():
    start_and_allow_search()
    client.post(
        "/check/batch",
        headers=headers,
        json={"items": [{
            "video_id": "abcdefghijk",
            "title": "Database joins short",
            "channel": "University",
            "is_short": True,
        }]},
    )
    ended = client.post(
        "/session/end",
        headers=headers,
        json={"reason": "Finished early"},
    )
    assert ended.status_code == 200
    with db.connect() as connection:
        count = connection.execute("SELECT COUNT(*) AS count FROM approved").fetchone()["count"]
    assert count == 0
