import sqlite3
from pathlib import Path
from typing import Iterable, Sequence


SERVER_DIR = Path(__file__).resolve().parent.parent
DB_PATH = SERVER_DIR / "lockin.db"


def connect() -> sqlite3.Connection:
    connection = sqlite3.connect(DB_PATH, timeout=5)
    connection.row_factory = sqlite3.Row
    return connection


def init_db() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with connect() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS exams (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                subject TEXT NOT NULL,
                date TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                goal TEXT NOT NULL,
                mode TEXT NOT NULL,
                start_at INTEGER NOT NULL,
                end_at INTEGER NOT NULL,
                study_min INTEGER NOT NULL,
                break_min INTEGER NOT NULL,
                ended_at INTEGER,
                end_reason TEXT
            );
            CREATE TABLE IF NOT EXISTS verdicts (
                key TEXT NOT NULL,
                kind TEXT NOT NULL,
                title TEXT NOT NULL,
                channel TEXT NOT NULL,
                probs TEXT NOT NULL,
                source TEXT NOT NULL,
                version TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                PRIMARY KEY (key, kind, version)
            );
            CREATE TABLE IF NOT EXISTS approved (
                session_id INTEGER NOT NULL,
                video_id TEXT NOT NULL,
                is_short INTEGER NOT NULL,
                PRIMARY KEY (session_id, video_id)
            );
            CREATE TABLE IF NOT EXISTS events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                at INTEGER NOT NULL,
                session_id INTEGER,
                type TEXT NOT NULL,
                key TEXT,
                title TEXT,
                level INTEGER
            );
            CREATE TABLE IF NOT EXISTS usage (
                at INTEGER NOT NULL,
                video_id TEXT,
                state TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS overrides (
                kind TEXT NOT NULL,
                key TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                PRIMARY KEY (kind, key)
            );
            """
        )
        default_settings = (
            ("courses", "[]"),
            ("exams", "[]"),
            ("measure_mode", "false"),
            ("consent", "false"),
        )
        connection.executemany(
            "INSERT OR IGNORE INTO settings(key, value) VALUES (?, ?)",
            default_settings,
        )

