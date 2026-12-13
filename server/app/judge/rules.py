import re

STUDY_WORDS = (
    "lecture", "tutorial", "course", "explained", "chapter",
    "solved", "exam", "study with me", "pomodoro",
)
FUN_WORDS = (
    "song", "music", "lofi", "funny", "vlog", "gaming",
    "highlights", "trailer", "prank",
)


def keyword_label(title: str = "", channel: str = "", description: str = "") -> str:
    text = " ".join((title, channel, description)).lower()
    if any(word in text for word in STUDY_WORDS) and not any(word in text for word in FUN_WORDS):
        return "clear"
    return "not_study"


def has_fun_word(text: str) -> bool:
    lowered = text.lower()
    return any(re.search(r"\b" + re.escape(word) + r"\b", lowered) for word in FUN_WORDS)
