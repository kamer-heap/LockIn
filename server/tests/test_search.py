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


def test_obvious_entertainment_search_stays_blocked_if_ai_says_study(monkeypatch):
    calls = {"count": 0}

    def wrongly_allow_search(kind, *args):
        calls["count"] += 1
        return {"study": 1.0}

    monkeypatch_judge = Judge(gemini=wrongly_allow_search, groq=wrongly_allow_search)
    monkeypatch.setattr(main_module, "judge", monkeypatch_judge)
    assert start_session().status_code == 200
    response = client.post(
        "/check/search",
        headers=headers,
        json={"query": "funny memes compilation"},
    )
    assert response.status_code == 200
    assert response.json()["allow"] is False
    assert calls["count"] == 0


def test_obvious_entertainment_search_overrides_stale_allowed_cache():
    import hashlib
    import json

    from app.judge.graph import judge_version

    assert start_session().status_code == 200
    query = "funny memes compilation"
    key = hashlib.sha1(query.lower().encode("utf-8")).hexdigest()[:16]
    with db.connect() as connection:
        connection.execute(
            "INSERT INTO verdicts(key, kind, title, channel, probs, source, version, created_at) "
            "VALUES (?, 'search', ?, '', ?, 'gemini', ?, 1)",
            (key, query, json.dumps({"study": 1.0}), judge_version(["Database"])),
        )
    response = client.post(
        "/check/search",
        headers=headers,
        json={"query": query},
    )
    assert response.status_code == 200
    assert response.json()["allow"] is False
