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
        gemini=lambda kind, *args: (
            {"not_study": 1.0} if "music" in str(args).lower() or "funny" in str(args).lower()
            else {"study": 1.0}
        ),
        groq=lambda *args: {"study": 1.0},
    ))
    client.put(
        "/settings",
        headers=headers,
        json={"courses": ["Database"], "exams": [], "measure_mode": False, "consent": True},
    )
    yield


def start_session():
    return client.post(
        "/session/start",
        headers=headers,
        json={"goal": "Database", "minutes": 30, "mode": "daily", "study_min": 25, "break_min": 5},
    )


def test_music_search_blocked(monkeypatch):
    assert start_session().status_code == 200
    monkeypatch.setattr(main_module, "suggest_search", lambda goal, courses: "database lecture")
    response = client.post(
        "/check/search",
        headers=headers,
        json={"query": "funny cricket music"},
    )
    assert response.status_code == 200
    assert response.json()["allow"] is False
    assert response.json()["suggestion"] == "database lecture"


def test_study_search_allowed(monkeypatch):
    assert start_session().status_code == 200
    monkeypatch.setattr(main_module, "suggest_search", lambda goal, courses: "database lecture")
    response = client.post(
        "/check/search",
        headers=headers,
        json={"query": "database join tutorial"},
    )
    assert response.status_code == 200
    assert response.json()["allow"] is True


def test_suggestion_fallback(monkeypatch):
    from app.judge.groq_backup import suggest_search

    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    assert suggest_search("SQL joins", ["Database"]) == "SQL joins lecture"
