import time
from typing import Literal

from app.db import connect


Phase = Literal["study", "break", "ended", "none"]


def phase_from_times(
    start_at: int,
    end_at: int,
    study_min: int,
    break_min: int,
    now: int,
) -> Phase:
    if now >= end_at:
        return "ended"
    if now < start_at:
        return "none"
    if break_min <= 0:
        return "study"

    cycle_seconds = (study_min + break_min) * 60
    if cycle_seconds <= 0:
        return "study"
    elapsed = now - start_at
    cycle_offset = elapsed % cycle_seconds
    if cycle_offset < study_min * 60:
        return "study"
    return "break"


def active_session(now: int | None = None) -> dict | None:
    now = int(time.time()) if now is None else now
    with connect() as connection:
        row = connection.execute(
            """
            SELECT * FROM sessions
            WHERE ended_at IS NULL AND end_at > ?
            ORDER BY id DESC LIMIT 1
            """,
            (now,),
        ).fetchone()
    return dict(row) if row else None


def session_state(now: int | None = None) -> dict:
    now = int(time.time()) if now is None else now
    session = active_session(now)
    if session is None:
        with connect() as connection:
            ended = connection.execute(
                "SELECT * FROM sessions ORDER BY id DESC LIMIT 1"
            ).fetchone()
        if ended is None:
            return {
                "session": None,
                "phase": "none",
                "phase_end": None,
                "end_at": None,
                "level": 1,
                "mode": None,
                "measure_mode": get_measure_mode(),
            }
        session = dict(ended)
        with connect() as connection:
            if int(ended["end_at"]) <= now:
                connection.execute(
                    "DELETE FROM approved WHERE session_id = ?",
                    (ended["id"],),
                )
        return {
            "session": session,
            "phase": "ended",
            "phase_end": session["end_at"],
            "end_at": session["end_at"],
            "level": 1,
            "mode": session["mode"],
            "measure_mode": get_measure_mode(),
        }

    phase = phase_from_times(
        session["start_at"],
        session["end_at"],
        session["study_min"],
        session["break_min"],
        now,
    )
    phase_end = session["end_at"]
    if phase == "study" and session["break_min"] > 0:
        cycle = (session["study_min"] + session["break_min"]) * 60
        offset = (now - session["start_at"]) % cycle
        phase_end = now + max(0, session["study_min"] * 60 - offset)
    elif phase == "break" and session["break_min"] > 0:
        cycle = (session["study_min"] + session["break_min"]) * 60
        offset = (now - session["start_at"]) % cycle
        phase_end = now + max(0, cycle - offset)

    return {
        "session": session,
        "phase": phase,
        "phase_end": phase_end,
        "end_at": session["end_at"],
        "level": 1,
        "mode": session["mode"],
        "measure_mode": get_measure_mode(),
    }


def get_setting(key: str, default):
    import json

    with connect() as connection:
        row = connection.execute(
            "SELECT value FROM settings WHERE key = ?", (key,)
        ).fetchone()
    if row is None:
        return default
    return json.loads(row["value"])


def get_measure_mode() -> bool:
    return bool(get_setting("measure_mode", False))

