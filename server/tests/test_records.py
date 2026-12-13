import time

import pytest
from fastapi.testclient import TestClient

import app.db as db
from app.config import LOCKIN_TOKEN
from app.main import app


headers = {"X-LockIn-Token": LOCKIN_TOKEN}
client = TestClient(app)


@pytest.fixture(autouse=True)
def isolated_database(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "lockin.db")
    db.init_db()
    monkeypatch.setenv("LOCKIN_DEV", "1")
    yield


def test_usage_and_minutes_math():
    client.put(
        "/settings",
        headers=headers,
        json={"courses": [], "exams": [], "measure_mode": True, "consent": True},
    )
    now = int(time.time())
    first = client.post(
        "/usage",
        headers=headers,
        json={"at": now, "video_id": "abcdefghijk", "state": "measure"},
    )
    second = client.post(
        "/usage",
        headers=headers,
        json={"at": now + 30, "video_id": "abcdefghijk", "state": "measure"},
    )
    assert first.status_code == 200
    assert second.status_code == 200
    report = client.get("/report", headers=headers)
    assert report.status_code == 200
    assert report.json()["measure_minutes"] == 1.0
    assert report.json()["youtube_minutes_per_day"]


def test_override_is_forbidden_during_session_then_allowed():
    client.put(
        "/settings",
        headers=headers,
        json={"courses": [], "exams": [], "measure_mode": False, "consent": True},
    )
    client.post(
        "/session/start",
        headers=headers,
        json={"goal": "Database", "minutes": 30, "mode": "daily", "study_min": 25, "break_min": 5},
    )
    forbidden = client.post(
        "/review/override",
        headers=headers,
        json={"kind": "video", "key": "abcdefghijk"},
    )
    assert forbidden.status_code == 403

    ended = client.post(
        "/session/end",
        headers=headers,
        json={"reason": "Finished early"},
    )
    assert ended.status_code == 200
    allowed = client.post(
        "/review/override",
        headers=headers,
        json={"kind": "video", "key": "abcdefghijk"},
    )
    assert allowed.status_code == 200


def test_review_only_lists_ended_blocked_items():
    client.put(
        "/settings",
        headers=headers,
        json={"courses": [], "exams": [], "measure_mode": False, "consent": True},
    )
    client.post(
        "/session/start",
        headers=headers,
        json={"goal": "Database", "minutes": 30, "mode": "daily", "study_min": 25, "break_min": 5},
    )
    with db.connect() as connection:
        session = connection.execute("SELECT id FROM sessions ORDER BY id DESC LIMIT 1").fetchone()
        connection.execute(
            "INSERT INTO events(at, session_id, type, key, title, level) "
            "VALUES (?, ?, 'blocked_video', 'abcdefghijk', 'Music', 1)",
            (int(time.time()), session["id"]),
        )
    client.post(
        "/session/end",
        headers=headers,
        json={"reason": "Tired"},
    )
    review = client.get("/review", headers=headers)
    assert review.status_code == 200
    assert review.json()["items"][0]["key"] == "abcdefghijk"
