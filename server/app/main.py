import json
import os
import time
import datetime

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse

from app.config import LOCKIN_TOKEN
from app.db import init_db, connect
from app.models import EndSessionRequest, SessionMode, SettingsRequest, StartSessionRequest
from app.sessions import active_session, get_setting, session_state
from app.sessions import get_session_level, get_nearest_exam
from app.models import VideoCheckRequest
from app.judge.graph import Judge
from app.sessions import phase_from_times
import httpx
import hashlib
from app.models import SearchCheckRequest
from app.judge.groq_backup import suggest_search
from app.models import BatchCheckRequest
from app.judge.gemini import SafetyBlock
from app.judge.groq_backup import classify_batch_with_groq
from app.judge.rules import keyword_label
from app.config import ALLOW_AT
from app.models import UsageRequest, OverrideRequest


app = FastAPI(title="LockIn", docs_url=None, redoc_url=None)

init_db()
judge = Judge()
allowed_result_searches: dict[int, set[str]] = {}


@app.middleware("http")
async def require_token(request: Request, call_next):
    token = request.headers.get("X-LockIn-Token")
    if token != LOCKIN_TOKEN:
        return JSONResponse(status_code=401, content={"detail": "Unauthorized"})
    return await call_next(request)


@app.get("/health")
async def health():
    return {
        "ok": True,
        "gemini_key": bool(os.getenv("GEMINI_API_KEY", "").strip()),
        "groq_key": bool(os.getenv("GROQ_API_KEY", "").strip()),
        "langsmith_key": bool(os.getenv("LANGSMITH_API_KEY", "").strip()),
    }


@app.get("/state")
async def state():
    return session_state()


@app.post("/session/start")
async def start_session(payload: StartSessionRequest):
    if not get_setting("consent", False):
        raise HTTPException(status_code=422, detail="Consent to the data note is required")
    if active_session() is not None:
        raise HTTPException(status_code=409, detail="A session is already active")

    dev_mode = os.getenv("LOCKIN_DEV", "0") == "1"
    if not dev_mode and not 15 <= payload.minutes <= 240:
        raise HTTPException(status_code=422, detail="Minutes must be from 15 to 240")
    if dev_mode and not 1 <= payload.minutes <= 240:
        raise HTTPException(status_code=422, detail="Minutes must be from 1 to 240")

    study_min = payload.study_min
    break_min = payload.break_min
    if break_min == 0:
        study_min = payload.minutes
    elif study_min == 0:
        raise HTTPException(status_code=422, detail="study_min is required when break_min is set")
    if break_min > 0 and study_min + break_min > payload.minutes:
        raise HTTPException(status_code=422, detail="Break plan exceeds session length")

    now = int(time.time())
    end_at = now + payload.minutes * 60
    with connect() as connection:
        cursor = connection.execute(
            """
            INSERT INTO sessions(goal, mode, start_at, end_at, study_min, break_min)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (payload.goal, payload.mode.value, now, end_at, study_min, break_min),
        )
        session_id = cursor.lastrowid
    allowed_result_searches.pop(session_id, None)
    return {
        "session": {
            "id": session_id,
            "goal": payload.goal,
            "mode": payload.mode.value,
            "start_at": now,
            "end_at": end_at,
            "study_min": study_min,
            "break_min": break_min,
        }
    }


@app.post("/session/end")
async def end_session(payload: EndSessionRequest):
    session = active_session()
    if session is None:
        raise HTTPException(status_code=404, detail="No active session")
    if session["mode"] == SessionMode.exam.value:
        now = int(time.time())
        if now < session["end_at"]:
            raise HTTPException(status_code=403, detail="Exam Mode cannot end early")

    now = int(time.time())
    with connect() as connection:
        connection.execute(
            "UPDATE sessions SET ended_at = ?, end_reason = ? WHERE id = ?",
            (now, payload.reason, session["id"]),
        )
        connection.execute("DELETE FROM approved WHERE session_id = ?", (session["id"],))
    return {"saved": True}


@app.put("/settings")
async def put_settings(payload: SettingsRequest):
    if active_session() is not None:
        raise HTTPException(status_code=403, detail="Settings cannot change during a session")
    import re

    courses = [course.strip() for course in payload.courses]
    if any(not course or len(course) > 100 for course in courses):
        raise HTTPException(status_code=422, detail="Invalid course")
    for exam in payload.exams:
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", exam.date):
            raise HTTPException(status_code=422, detail="Invalid exam date")
        if not exam.subject.strip():
            raise HTTPException(status_code=422, detail="Exam subject is required")

    values = {
        "courses": courses,
        "exams": [exam.model_dump() for exam in payload.exams],
        "measure_mode": payload.measure_mode,
        "consent": payload.consent,
    }
    with connect() as connection:
        connection.executemany(
            "INSERT INTO settings(key, value) VALUES (?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            [(key, json.dumps(value)) for key, value in values.items()],
        )
        connection.execute("DELETE FROM exams")
        connection.executemany(
            "INSERT INTO exams(subject, date) VALUES (?, ?)",
            [(exam.subject.strip(), exam.date) for exam in payload.exams],
        )
    return {"saved": True}


@app.get("/settings")
async def get_settings():
    return {
        "courses": get_setting("courses", []),
        "exams": get_setting("exams", []),
        "measure_mode": get_setting("measure_mode", False),
        "consent": get_setting("consent", False),
    }


@app.post("/check/video")
async def check_video(payload: VideoCheckRequest):
    session = active_session()
    if session is None:
        raise HTTPException(status_code=409, detail="No active study session")
    phase = phase_from_times(
        session["start_at"],
        session["end_at"],
        session["study_min"],
        session["break_min"],
        int(time.time()),
    )
    if phase != "study":
        raise HTTPException(status_code=409, detail="No active study session")

    level = get_session_level(session["id"])
    nearest = get_nearest_exam(int(time.time()))
    with connect() as connection:
        approved = connection.execute(
            "SELECT 1 FROM approved WHERE session_id = ? AND video_id = ?",
            (session["id"], payload.video_id),
        ).fetchone()
    if approved and level < 3:
        return {
            "allow": True,
            "label": "study_with_me",
            "message": "Approved Short.",
            "redirect_url": f"/watch?v={payload.video_id}",
        }
    if payload.is_short:
        return {
            "allow": False,
            "label": "not_study",
            "message": "Shorts are not approved.",
            "redirect_url": None,
        }

    title = ""
    channel = ""
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            response = await client.get(
                "https://www.youtube.com/oembed",
                params={
                    "url": f"https://www.youtube.com/watch?v={payload.video_id}",
                    "format": "json",
                },
            )
            if response.status_code == 200:
                oembed = response.json()
                title = str(oembed.get("title", ""))[:200]
                channel = str(oembed.get("author_name", ""))[:100]
    except httpx.HTTPError:
        pass

    if not title or not channel:
        with connect() as connection:
            saved = connection.execute(
                "SELECT title, channel FROM verdicts "
                "WHERE key = ? AND kind = 'video' ORDER BY created_at DESC LIMIT 1",
                (payload.video_id,),
            ).fetchone()
        if saved:
            title = title or saved["title"]
            channel = channel or saved["channel"]
    if not title or not channel:
        return {
            "allow": False,
            "label": "not_study",
            "message": "Could not check",
            "redirect_url": None,
        }

    if payload.is_short:
        with connect() as connection:
            approved = connection.execute(
                "SELECT 1 FROM approved WHERE session_id = ? AND video_id = ?",
                (session["id"], payload.video_id),
            ).fetchone()
        if approved is None:
            result = {
                "allow": False,
                "label": "not_study",
                "message": "Shorts are not approved.",
                "redirect_url": None,
            }
        else:
            result = {
                "allow": True,
                "label": "clear",
                "message": "Approved Short.",
                "redirect_url": f"/watch?v={payload.video_id}",
            }
    else:
        courses = get_setting("courses", [])
        level = get_session_level(session["id"])
        result = judge.classify(
            kind="video",
            key=payload.video_id,
            title=title,
            channel=channel,
            description=payload.description or "",
            goal=session["goal"],
            courses=courses,
            level=level,
            session_id=session["id"],
        )
        result["redirect_url"] = None

    if not payload.is_short:
        with connect() as connection:
            approved = connection.execute(
                "SELECT 1 FROM approved WHERE session_id = ? AND video_id = ?",
                (session["id"], payload.video_id),
            ).fetchone()
        if approved:
            result = {
                "allow": True,
                "label": "study_with_me",
                "message": "Approved Short.",
                "redirect_url": f"/watch?v={payload.video_id}",
            }

    if not result["allow"]:
        with connect() as connection:
            connection.execute(
                "INSERT INTO events(at, session_id, type, key, title, level) "
                "VALUES (?, ?, 'blocked_video', ?, ?, ?)",
                (int(time.time()), session["id"], payload.video_id, title, level),
            )
        exam_text = ""
        if nearest:
            days = nearest["days"]
            exam_text = f" {nearest['subject']} is {days} day{'s' if days != 1 else ''} away."
        result["message"] = f"{result['message']}{exam_text}"
    return result


@app.post("/check/search")
async def check_search(payload: SearchCheckRequest):
    session = active_session()
    if session is None:
        raise HTTPException(status_code=409, detail="No active study session")
    phase = phase_from_times(
        session["start_at"],
        session["end_at"],
        session["study_min"],
        session["break_min"],
        int(time.time()),
    )
    if phase != "study":
        raise HTTPException(status_code=409, detail="No active study session")

    courses = get_setting("courses", [])
    key = hashlib.sha1(payload.query.lower().encode("utf-8")).hexdigest()[:16]
    level = get_session_level(session["id"])
    result = judge.classify(
        kind="search",
        key=key,
        title=payload.query,
        channel="",
        description="",
        goal=session["goal"],
        courses=courses,
        level=level,
        session_id=session["id"],
    )
    if result["allow"]:
        allowed_result_searches.setdefault(session["id"], set()).add(key)
        return {
            "allow": True,
            "label": result["label"],
            "suggestion": "",
            "message": "Allowed.",
        }

    suggestion = suggest_search(session["goal"], courses)
    nearest = get_nearest_exam(int(time.time()))
    exam_text = ""
    if nearest:
        days = nearest["days"]
        exam_text = f" {nearest['subject']} is {days} day{'s' if days != 1 else ''} away."
    with connect() as connection:
        existing = connection.execute(
            "SELECT 1 FROM events "
            "WHERE session_id = ? AND type = 'blocked_search' AND key = ?",
            (session["id"], key),
        ).fetchone()
        if existing is None:
            connection.execute(
                "INSERT INTO events(at, session_id, type, key, title, level) "
                "VALUES (?, ?, 'blocked_search', ?, ?, ?)",
                (int(time.time()), session["id"], key, payload.query, level),
            )
    return {
        "allow": False,
        "label": result["label"],
        "suggestion": suggestion,
        "message": "Not for study time." + exam_text,
    }


@app.post("/check/batch")
async def check_batch(payload: BatchCheckRequest):
    session = active_session()
    if session is None:
        raise HTTPException(status_code=409, detail="No active study session")
    phase = phase_from_times(
        session["start_at"],
        session["end_at"],
        session["study_min"],
        session["break_min"],
        int(time.time()),
    )
    if phase != "study":
        raise HTTPException(status_code=409, detail="No active study session")
    if not allowed_result_searches.get(session["id"]):
        raise HTTPException(status_code=409, detail="Batch filtering requires an allowed search")
    if len(payload.items) > 20:
        raise HTTPException(status_code=422, detail="Maximum 20 result items")

    courses = get_setting("courses", [])
    level = get_session_level(session["id"])
    if not payload.items:
        return {"items": []}

    try:
        judge.gemini(
            "video",
            payload.items[0].title,
            payload.items[0].channel,
            "",
            courses,
            session["goal"],
        )
        gemini_available = True
    except SafetyBlock:
        gemini_available = True
        safety_block = True
    except Exception:
        gemini_available = False
        safety_block = False

    batch_probs = None
    if not gemini_available:
        batch_probs = classify_batch_with_groq(
            [
                {
                    "title": item.title,
                    "channel": item.channel,
                    "is_short": item.is_short,
                }
                for item in payload.items
            ],
            courses,
        )

    output = []
    for index, item in enumerate(payload.items):
        if item.is_short:
            allow = False
            if level < 3 and gemini_available and not ("safety_block" in locals() and safety_block):
                result = judge.classify(
                    kind="video",
                    key=item.video_id,
                    title=item.title,
                    channel=item.channel,
                    description="",
                    goal=session["goal"],
                    courses=courses,
                    level=level,
                    session_id=session["id"],
                )
                allow = result["allow"]
            elif not gemini_available and batch_probs:
                probabilities = batch_probs[index]
                allow, _ = __import__("app.judge.graph", fromlist=["apply_allow_rule"]).apply_allow_rule(
                    "video", level, probabilities
                )
            if allow:
                with connect() as connection:
                    connection.execute(
                        "INSERT OR IGNORE INTO approved(session_id, video_id, is_short) "
                        "VALUES (?, ?, 1)",
                        (session["id"], item.video_id),
                    )
            output.append({"video_id": item.video_id, "allow": allow})
            continue
        if not gemini_available:
            if batch_probs:
                probabilities = batch_probs[index]
                allow, _ = __import__("app.judge.graph", fromlist=["apply_allow_rule"]).apply_allow_rule(
                    "video", level, probabilities
                )
                output.append({"video_id": item.video_id, "allow": allow})
                continue
            label = keyword_label(item.title, item.channel, "")
            probabilities = {label: 1.0}
            allow, _ = __import__("app.judge.graph", fromlist=["apply_allow_rule"]).apply_allow_rule(
                "video", level, probabilities
            )
            output.append({"video_id": item.video_id, "allow": allow})
            continue
        if "safety_block" in locals() and safety_block:
            output.append({"video_id": item.video_id, "allow": False})
            continue
        result = judge.classify(
            kind="video",
            key=item.video_id,
            title=item.title,
            channel=item.channel,
            description="",
            goal=session["goal"],
            courses=courses,
            level=level,
            session_id=session["id"],
        )
        output.append({"video_id": item.video_id, "allow": result["allow"]})
    return {"items": output}


@app.post("/usage")
async def save_usage(payload: UsageRequest):
    session = active_session(payload.at)
    if payload.state == "measure":
        if session is not None:
            raise HTTPException(status_code=409, detail="Measure mode is unavailable during a session")
        if not get_setting("measure_mode", False):
            raise HTTPException(status_code=409, detail="Measure mode is off")
    elif session is None:
        raise HTTPException(status_code=409, detail="No active session")
    else:
        phase = phase_from_times(
            session["start_at"],
            session["end_at"],
            session["study_min"],
            session["break_min"],
            payload.at,
        )
        if payload.state == "session" and phase != "study":
            raise HTTPException(status_code=409, detail="Not in study phase")
        if payload.state == "break" and phase != "break":
            raise HTTPException(status_code=409, detail="Not in break phase")

    with connect() as connection:
        connection.execute(
            "INSERT INTO usage(at, video_id, state) VALUES (?, ?, ?)",
            (payload.at, payload.video_id, payload.state),
        )
    return {"saved": True}


@app.get("/report")
async def get_report():
    with connect() as connection:
        usage_rows = connection.execute(
            "SELECT at, video_id, state FROM usage"
        ).fetchall()
        sessions = connection.execute(
            "SELECT id, goal, mode, start_at, end_at, ended_at, end_reason "
            "FROM sessions ORDER BY start_at DESC"
        ).fetchall()
        blocked_events = connection.execute(
            "SELECT at, type, key, title, level FROM events "
            "WHERE type IN ('blocked_video', 'blocked_search')"
        ).fetchall()
        overrides = connection.execute(
            "SELECT kind, key, created_at FROM overrides"
        ).fetchall()

    measure_rows = [row for row in usage_rows if row["state"] == "measure"]
    session_rows = [row for row in usage_rows if row["state"] == "session"]
    break_rows = [row for row in usage_rows if row["state"] == "break"]
    measure_minutes = round(len(measure_rows) * 0.5, 1)
    session_minutes = round(len(session_rows) * 0.5, 1)
    break_minutes = round(len(break_rows) * 0.5, 1)

    study_minutes = 0.0
    off_study_minutes = 0.0
    measure_video_ids = {
        row["video_id"] for row in measure_rows if row["video_id"]
    }
    counts = {}
    for row in measure_rows:
        if row["video_id"]:
            counts[row["video_id"]] = counts.get(row["video_id"], 0) + 1
    known_split = True
    for video_id, count in counts.items():
        with connect() as connection:
            verdict = connection.execute(
                "SELECT probs FROM verdicts "
                "WHERE key = ? AND kind = 'video' ORDER BY created_at DESC LIMIT 1",
                (video_id,),
            ).fetchone()
        if verdict is None:
            known_split = False
            continue
        import json
        probs = json.loads(verdict["probs"])
        allowed = sum(float(probs.get(label, 0.0)) for label in ("clear", "partial", "study_with_me"))
        minutes = count * 0.5
        if allowed >= 0.70:
            study_minutes += minutes
        else:
            off_study_minutes += minutes

    hour_counts = {}
    for event in blocked_events:
        hour = datetime.datetime.fromtimestamp(event["at"], datetime.timezone.utc).hour
        hour_counts[hour] = hour_counts.get(hour, 0) + 1
    most_tempting_hour = None
    if hour_counts:
        most_tempting_hour = max(hour_counts, key=lambda hour: hour_counts[hour])

    by_day = {}
    for row in usage_rows:
        day = datetime.datetime.fromtimestamp(row["at"], datetime.timezone.utc).date().isoformat()
        by_day[day] = by_day.get(day, 0) + 0.5

    session_reports = [
        {
            "id": row["id"],
            "goal": row["goal"],
            "mode": row["mode"],
            "start_at": row["start_at"],
            "end_at": row["end_at"],
            "ended_at": row["ended_at"],
            "end_reason": row["end_reason"],
        }
        for row in sessions
    ]
    early_ends = [
        {"reason": row["end_reason"], "ended_at": row["ended_at"]}
        for row in sessions
        if row["ended_at"] is not None and row["end_reason"] is not None
    ]
    enough_data = len(sessions) > 0 or len(measure_rows) >= 4
    return {
        "youtube_minutes_per_day": by_day,
        "measure_minutes": measure_minutes,
        "study_minutes": round(study_minutes, 1),
        "off_study_minutes": round(off_study_minutes, 1),
        "session_minutes": session_minutes,
        "break_minutes": break_minutes,
        "videos_played": sum(1 for row in usage_rows if row["video_id"] is not None),
        "videos_blocked": sum(1 for event in blocked_events if event["type"] == "blocked_video"),
        "searches_blocked": sum(1 for event in blocked_events if event["type"] == "blocked_search"),
        "most_tempting_hour": most_tempting_hour,
        "sessions": session_reports,
        "early_ends": early_ends,
        "before_after": {
            "before_days": len({datetime.datetime.fromtimestamp(row["at"], datetime.timezone.utc).date().isoformat() for row in measure_rows}),
            "after_days": len({datetime.datetime.fromtimestamp(row["at"], datetime.timezone.utc).date().isoformat() for row in session_rows}),
        },
        "mistake_overrides": len(overrides),
        "not_enough_data": not enough_data,
    }


@app.get("/review")
async def get_review():
    if active_session() is not None:
        raise HTTPException(status_code=409, detail="Mistake review is only available after sessions end")
    with connect() as connection:
        rows = connection.execute(
            "SELECT DISTINCT type, key, title FROM events "
            "WHERE type IN ('blocked_video', 'blocked_search') "
            "AND session_id IN (SELECT id FROM sessions WHERE ended_at IS NOT NULL)"
        ).fetchall()
    return {
        "items": [
            {
                "kind": "video" if row["type"] == "blocked_video" else "search",
                "key": row["key"],
                "title": row["title"],
            }
            for row in rows
        ]
    }


@app.post("/review/override")
async def override_review(payload: OverrideRequest):
    if active_session() is not None:
        raise HTTPException(status_code=403, detail="Overrides cannot change during a session")
    with connect() as connection:
        connection.execute(
            "INSERT OR IGNORE INTO overrides(kind, key, created_at) VALUES (?, ?, ?)",
            (payload.kind, payload.key, int(time.time())),
        )
    return {"saved": True}

