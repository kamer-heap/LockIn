import json
import os

import httpx
from langsmith import traceable

from app.judge.prompts import SEARCH_CRITERIA, SEARCH_INSTRUCTIONS, VIDEO_CRITERIA, video_instructions

class SafetyBlock(Exception):
    pass

@traceable
def classify_with_gemini(
    kind: str,
    title: str,
    channel: str,
    description: str,
    courses: list[str],
    goal: str = "",
) -> dict:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("Gemini key is missing")

    if kind == "search":
        instructions = SEARCH_INSTRUCTIONS
        criteria = SEARCH_CRITERIA
        data = {"search_words": title, "goal": goal, "courses": courses}
    else:
        instructions = video_instructions(courses)
        criteria = VIDEO_CRITERIA
        data = {
            "title": title,
            "channel": channel,
            "description": description,
            "goal": goal,
            "courses": courses,
        }

    question_name = "kind"
    payload = {
        "model": "gemini-decision-1",
        "input": json.dumps(data, ensure_ascii=False),
        "questions": {
            question_name: {
                "type": "choice",
                "instructions": instructions,
                "criteria": criteria,
            }
        },
    }
    try:
        response = httpx.post(
            "https://generativelanguage.googleapis.com/v1beta/decisions",
            headers={
                "x-goog-api-key": api_key,
                "Content-Type": "application/json",
            },
            json=payload,
            timeout=6.0,
        )
    except httpx.TimeoutException as error:
        raise RuntimeError("Gemini timed out") from error
    except httpx.HTTPError as error:
        raise RuntimeError("Gemini request failed") from error

    if response.status_code == 400:
        try:
            body = response.json()
            code = body.get("error", {}).get("code")
            if code == "SAFETY" or "safety" in str(body).lower():
                raise SafetyBlock("Safety block")
        except SafetyBlock:
            raise
        except Exception:
            pass
    if response.status_code == 429:
        raise RuntimeError("Gemini rate limit")
    if response.status_code >= 400:
        raise RuntimeError(f"Gemini HTTP {response.status_code}: {response.text[:200]}")

    body = response.json()
    answer = body.get("answers", {}).get("kind")
    if not isinstance(answer, dict):
        raise RuntimeError("Gemini returned no answer")
    probabilities = answer.get("probabilities")
    if not isinstance(probabilities, dict):
        raise RuntimeError("Gemini returned no probabilities")
    label = answer.get("choice")
    if isinstance(label, str):
        probabilities.setdefault(label, 1.0)
    normalized = {
        str(key): float(value)
        for key, value in probabilities.items()
        if isinstance(value, (int, float))
    }
    if not normalized:
        raise RuntimeError("Gemini returned invalid probabilities")
    return normalized
