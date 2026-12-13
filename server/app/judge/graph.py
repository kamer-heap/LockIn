import hashlib
import json
import logging
import sqlite3
import threading
import time
from typing import Callable, TypedDict

from langgraph.graph import StateGraph
from langgraph.checkpoint.sqlite import SqliteSaver

from app.config import ALLOW_AT
from app.db import SERVER_DIR, connect
from app.judge.guard import guard_text
from app.judge.gemini import SafetyBlock, classify_with_gemini
from app.judge.groq_backup import classify_with_groq
from app.judge.rules import has_fun_word, keyword_label

class JudgeState(TypedDict, total=False):
    kind: str
    title: str
    channel: str
    description: str
    goal: str
    courses: list[str]
    level: int
    key: str
    version: str
    probs: dict
    allow: bool
    label: str
    message: str
    source: str
    session_id: int | None

def judge_version(courses: list[str]) -> str:
    seed = "lockin-video-judge-v1|" + "|".join(sorted(courses))
    return hashlib.sha1(seed.encode("utf-8")).hexdigest()[:12]

def allowed_labels(kind: str, level: int) -> set[str]:
    if kind == "search":
        return {"study", "study_with_me"}
    if level == 1:
        return {"clear", "partial", "study_with_me"}
    return {"clear", "study_with_me"}

def apply_allow_rule(kind: str, level: int, probabilities: dict) -> tuple[bool, str]:
    labels = allowed_labels(kind, level)
    allowed_sum = sum(float(probabilities.get(label, 0.0)) for label in labels)
    if allowed_sum >= ALLOW_AT:
        chosen = max(labels, key=lambda label: float(probabilities.get(label, 0.0)))
        return True, chosen
    chosen = max(probabilities, key=lambda label: float(probabilities.get(label, 0.0)))
    return False, chosen

class Judge:
    def __init__(
        self,
        gemini: Callable | None = None,
        groq: Callable | None = None,
    ):
        self.gemini = gemini or classify_with_gemini
        self.groq = groq or classify_with_groq
        self.locks: dict[str, threading.Lock] = {}
        self.lock_guard = threading.Lock()
        self.checkpoint_connection = sqlite3.connect(
            SERVER_DIR / "graph.db",
            check_same_thread=False,
        )
        self.checkpointer = SqliteSaver(self.checkpoint_connection)

    def classify(
        self,
        kind: str,
        key: str,
        title: str,
        channel: str = "",
        description: str = "",
        goal: str = "",
        courses: list[str] | None = None,
        level: int = 1,
        session_id: int | None = None,
    ) -> dict:
        courses = courses or []
        version = judge_version(courses)
        with self.lock_guard:
            lock = self.locks.setdefault(f"{kind}:{key}", threading.Lock())
        with lock:
            return self._classify_locked(
                kind, key, title, channel, description, goal, courses, level, version
            )

    def _classify_locked(
        self,
        kind: str,
        key: str,
        title: str,
        channel: str,
        description: str,
        goal: str,
        courses: list[str],
        level: int,
        version: str,
    ) -> dict:
        with connect() as connection:
            override = connection.execute(
                "SELECT 1 FROM overrides WHERE kind = ? AND key = ?",
                (kind, key),
            ).fetchone()
        if override:
            return {
                "allow": True,
                "label": "clear" if kind == "video" else "study",
                "probs": {},
                "source": "override",
                "message": "Allowed by your mistake review.",
            }

        if kind == "search" and has_fun_word(title):
            return {
                "allow": False,
                "label": "not_study",
                "probs": {"not_study": 1.0},
                "source": "search_guard",
                "message": "Not for study time.",
            }

        with connect() as connection:
            saved = connection.execute(
                "SELECT probs, title, channel, source FROM verdicts "
                "WHERE key = ? AND kind = ? AND version = ?",
                (key, kind, version),
            ).fetchone()
        if saved:
            probabilities = json.loads(saved["probs"])
            allow, label = apply_allow_rule(kind, level, probabilities)
            return {
                "allow": allow,
                "label": label,
                "probs": probabilities,
                "source": saved["source"],
                "message": "Allowed." if allow else "Not for study time.",
            }

        if guard_text(title, channel, description):
            return {
                "allow": False,
                "label": "not_study",
                "probs": {"not_study": 1.0},
                "source": "guard",
                "message": "Blocked by the safety guard.",
            }

        probabilities = None
        source = "keyword"
        try:
            probabilities = self.gemini(
                kind, title, channel, description, courses, goal
            )
            source = "gemini"
        except SafetyBlock:
            probabilities = {"not_study": 1.0}
            source = "safety"
        except Exception as error:
            logging.warning("Gemini failed: %s", error)
            try:
                probabilities = self.groq(
                    kind, title, channel, description, courses, goal
                )
                source = "groq"
            except Exception as groq_error:
                logging.warning("Groq failed: %s: %s", type(groq_error).__name__, str(groq_error)[:200])
                label = keyword_label(title, channel, description)
                if kind == "search" and label == "clear":
                    label = "study"
                probabilities = {label: 1.0}
                source = "keyword"

        allow, label = apply_allow_rule(kind, level, probabilities)
        if source in {"gemini", "groq"}:
            with connect() as connection:
                connection.execute(
                    "INSERT OR REPLACE INTO verdicts "
                    "(key, kind, title, channel, probs, source, version, created_at) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    (
                        key,
                        kind,
                        title[:200],
                        channel[:100],
                        json.dumps(probabilities),
                        source,
                        version,
                        int(time.time()),
                    ),
                )
        return {
            "allow": allow,
            "label": label,
            "probs": probabilities,
            "source": source,
            "message": "Allowed." if allow else "Not for study time.",
        }

def build_judge_graph(judge: Judge, checkpointer: SqliteSaver | None = None):
    graph = StateGraph(JudgeState)

    def classify(state: JudgeState) -> JudgeState:
        result = judge.classify(
            kind=state["kind"],
            key=state["key"],
            title=state["title"],
            channel=state.get("channel", ""),
            description=state.get("description", ""),
            goal=state.get("goal", ""),
            courses=state.get("courses", []),
            level=state.get("level", 1),
            session_id=state.get("session_id"),
        )
        return {**state, **result}

    graph.add_node("classify", classify)
    graph.set_entry_point("classify")
    graph.set_finish_point("classify")
    return graph.compile(checkpointer=checkpointer)
