import os
import time

import pytest
from fastapi.testclient import TestClient

import app.db as db
from app.config import LOCKIN_TOKEN
from app.main import app
from app.sessions import phase_from_times


@pytest.fixture(autouse=True)
def isolated_database(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "lockin.db")
    db.init_db()
    monkeypatch.setenv("LOCKIN_DEV", "1")
    yield


client = TestClient(app)
headers = {"X-LockIn-Token": LOCKIN_TOKEN}


def set_consent():
    response = client.put(
        "/settings",
        headers=headers,
        json={"courses": ["Database"], "exams": [], "measure_mode": False, "consent": True},
    )
    assert response.status_code == 200


def test_phase_study_break_edges():
    start = 100
    assert phase_from_times(start, start + 180 * 60, 50, 10, start) == "study"
    assert phase_from_times(start, start + 180 * 60, 50, 10, start + 49 * 60) == "study"
    assert phase_from_times(start, start + 180 * 60, 50, 10, start + 50 * 60) == "break"
    assert phase_from_times(start, start + 180 * 60, 50, 10, start + 60 * 60) == "study"
    assert phase_from_times(start, start + 180 * 60, 50, 10, start + 180 * 60) == "ended"


def test_phase_no_break_plan_is_study():
    assert phase_from_times(100, 1000, 15, 0, 500) == "study"


def test_one_minute_study_break_cycle():
    start = 100
    assert phase_from_times(start, start + 120, 1, 1, start) == "study"
    assert phase_from_times(start, start + 120, 1, 1, start + 60) == "break"
    assert phase_from_times(start, start + 120, 1, 1, start + 120) == "ended"


def test_exam_early_end_is_forbidden():
    set_consent()
    start = client.post(
        "/session/start",
        headers=headers,
        json={"goal": "Database", "minutes": 30, "mode": "exam", "study_min": 25, "break_min": 5},
    )
    assert start.status_code == 200
    end = client.post("/session/end", headers=headers, json={"reason": "Emergency"})
    assert end.status_code == 403


def test_daily_end_works():
    set_consent()
    start = client.post(
        "/session/start",
        headers=headers,
        json={"goal": "Database", "minutes": 30, "mode": "daily", "study_min": 25, "break_min": 5},
    )
    assert start.status_code == 200
    end = client.post("/session/end", headers=headers, json={"reason": "Finished early"})
    assert end.status_code == 200
    assert end.json() == {"saved": True}


def test_second_session_conflict():
    set_consent()
    body = {"goal": "Databases", "minutes": 30, "mode": "daily", "study_min": 25, "break_min": 5}
    assert client.post("/session/start", headers=headers, json=body).status_code == 200
    assert client.post("/session/start", headers=headers, json=body).status_code == 409


def test_settings_locked_during_session():
    set_consent()
    client.post(
        "/session/start",
        headers=headers,
        json={"goal": "Databases", "minutes": 30, "mode": "daily", "study_min": 25, "break_min": 5},
    )
    response = client.put(
        "/settings",
        headers=headers,
        json={"courses": ["New course"], "exams": [], "measure_mode": False, "consent": True},
    )
    assert response.status_code == 403

