import os
from typing import Literal

from langchain.agents import create_agent
from langchain.agents.middleware import (
    ModelCallLimitMiddleware,
    ModelFallbackMiddleware,
    ModelRetryMiddleware,
)
from langchain_groq import ChatGroq
from pydantic import BaseModel

from app.judge.prompts import SEARCH_INSTRUCTIONS, SEARCH_CRITERIA, VIDEO_CRITERIA, video_instructions


def _fallback_middleware(api_key: str) -> ModelFallbackMiddleware:
    fallback = ChatGroq(
        model="openai/gpt-oss-120b",
        api_key=api_key,
        timeout=10.0,
    )
    return ModelFallbackMiddleware(fallback)


class GroqVideoChoice(BaseModel):
    label: Literal["clear", "partial", "study_with_me", "not_study"]


class GroqSearchChoice(BaseModel):
    label: Literal["study", "study_with_me", "not_study"]


class GroqSearchSuggestion(BaseModel):
    search: str


class GroqBatchLabels(BaseModel):
    labels: list[str]


def classify_batch_with_groq(items: list[dict], courses: list[str]) -> list[dict]:
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key:
        return []
    try:
        model = ChatGroq(
            model="openai/gpt-oss-20b",
            api_key=api_key,
            timeout=10.0,
        )
        agent = create_agent(
            model,
            tools=None,
            system_prompt=(
                "Classify each YouTube video title and channel as one of "
                "clear, partial, study_with_me, or not_study."
            ),
            middleware=[
                ModelRetryMiddleware(max_retries=1),
                _fallback_middleware(api_key),
                ModelCallLimitMiddleware(thread_limit=1),
            ],
            response_format=GroqBatchLabels,
        )
        response = agent.invoke({
            "messages": [{
                "role": "human",
                "content": str({"items": items, "courses": courses}),
            }],
        })
        structured = response.get("structured_response")
        if not isinstance(structured, GroqBatchLabels):
            return []
        allowed_labels = {"clear", "partial", "study_with_me", "not_study"}
        labels = structured.labels
        output = []
        for index in range(len(items)):
            label = labels[index] if index < len(labels) else "not_study"
            if label not in allowed_labels:
                label = "not_study"
            output.append({label: 1.0})
        return output
    except Exception:
        return []


def suggest_search(goal: str, courses: list[str]) -> str:
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key:
        return f"{goal} lecture"
    try:
        model = ChatGroq(
            model="openai/gpt-oss-20b",
            api_key=api_key,
            timeout=10.0,
        )
        agent = create_agent(
            model,
            tools=None,
            system_prompt=(
                "Write one YouTube search of at most 8 words for the student's goal "
                "and courses. Return only the search words."
            ),
            middleware=[
                ModelRetryMiddleware(max_retries=1),
                _fallback_middleware(api_key),
                ModelCallLimitMiddleware(thread_limit=1),
            ],
            response_format=GroqSearchSuggestion,
        )
        response = agent.invoke({
            "messages": [{
                "role": "human",
                "content": str({"goal": goal, "courses": courses}),
            }],
        })
        structured = response.get("structured_response")
        if not isinstance(structured, GroqSearchSuggestion):
            return f"{goal} lecture"
        words = " ".join(structured.search.strip().split())
        if not words:
            return f"{goal} lecture"
        return " ".join(words.split()[:8])[:200]
    except Exception:
        return f"{goal} lecture"


def classify_with_groq(
    kind: str,
    title: str,
    channel: str,
    description: str,
    courses: list[str],
    goal: str = "",
) -> dict:
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("Groq key is missing")

    model = ChatGroq(
        model="openai/gpt-oss-20b",
        api_key=api_key,
        timeout=10.0,
    )
    if kind == "search":
        instructions = SEARCH_INSTRUCTIONS
        data = {"search_words": title, "goal": goal, "courses": courses}
        criteria = SEARCH_CRITERIA
        response_model = GroqSearchChoice
    else:
        instructions = video_instructions(courses)
        data = {
            "title": title,
            "channel": channel,
            "description": description,
            "goal": goal,
            "courses": courses,
        }
        criteria = VIDEO_CRITERIA
        response_model = GroqVideoChoice

    label_guide = "\n".join(
        f"{label}: {description}" for label, description in criteria.items()
    )
    system_prompt = (
        instructions
        + "\nChoose exactly one of these labels and return it in the label field:\n"
        + label_guide
    )

    agent = create_agent(
        model,
        tools=None,
        system_prompt=system_prompt,
        middleware=[
            ModelRetryMiddleware(max_retries=1),
            _fallback_middleware(api_key),
            ModelCallLimitMiddleware(thread_limit=1),
        ],
        response_format=response_model,
    )
    response = agent.invoke({
        "messages": [{"role": "human", "content": str(data)}],
    })
    structured = response.get("structured_response")
    if not isinstance(structured, (GroqVideoChoice, GroqSearchChoice)):
        raise RuntimeError("Groq returned no structured response")
    label = structured.label
    if label not in criteria:
        raise RuntimeError("Groq returned an unknown label")
    return {label: 1.0}
