import os
import secrets
from pathlib import Path

from dotenv import load_dotenv


SERVER_DIR = Path(__file__).resolve().parent.parent
ENV_PATH = SERVER_DIR / ".env"

load_dotenv(ENV_PATH)


def get_or_create_token() -> str:
    token = os.getenv("LOCKIN_TOKEN", "").strip()
    if token:
        return token

    token = secrets.token_urlsafe(32)
    lines = ENV_PATH.read_text(encoding="utf-8").splitlines() if ENV_PATH.exists() else []
    without_token = [line for line in lines if not line.startswith("LOCKIN_TOKEN=")]
    without_token.append(f"LOCKIN_TOKEN={token}")
    ENV_PATH.write_text("\n".join(without_token) + "\n", encoding="utf-8")
    os.environ["LOCKIN_TOKEN"] = token
    return token


LOCKIN_TOKEN = get_or_create_token()
ALLOW_AT = 0.70

