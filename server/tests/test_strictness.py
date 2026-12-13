from datetime import date, timedelta

from app.strictness import level_for_session


def test_every_strictness_level_combination():
    today = date.today().isoformat()
    tomorrow = (date.today() + timedelta(days=1)).isoformat()
    far = (date.today() + timedelta(days=10)).isoformat()

    assert level_for_session([], 0) == 1
    assert level_for_session([{"subject": "Quiz", "date": today}], 0) == 2
    assert level_for_session([{"subject": "Quiz", "date": tomorrow}], 0) == 2
    assert level_for_session([], 2) == 1
    assert level_for_session([], 3) == 2
    assert level_for_session([{"subject": "Quiz", "date": tomorrow}], 3) == 3
    assert level_for_session([{"subject": "Quiz", "date": far}], 3) == 2


def test_near_exam_is_included_at_zero_to_two_days():
    tomorrow = (date.today() + timedelta(days=1)).isoformat()
    assert level_for_session([{"subject": "Database", "date": tomorrow}], 0) == 2


def test_repeat_attempt_is_counted_once(tmp_path, monkeypatch):
    import app.db as db
    from app.sessions import get_session_level

    monkeypatch.setattr(db, "DB_PATH", tmp_path / "lockin.db")
    db.init_db()
    with db.connect() as connection:
        cursor = connection.execute(
            "INSERT INTO sessions(goal, mode, start_at, end_at, study_min, break_min) "
            "VALUES ('Study', 'daily', 100, 10000, 50, 10)"
        )
        session_id = cursor.lastrowid
        for _ in range(2):
            connection.execute(
                "INSERT INTO events(at, session_id, type, key, title, level) "
                "VALUES (100, ?, 'blocked_video', 'same-video', 'Music', 1)",
                (session_id,),
            )
    assert get_session_level(session_id) == 1
