import re

STUDY_WORDS = (
    "lecture", "tutorial", "course", "explained", "chapter",
    "solved", "exam", "study with me", "pomodoro",
)
FUN_WORDS = (
    "song", "music", "lofi", "funny", "vlog", "gaming",
    "highlights", "trailer", "prank",
)

FOCUS_PHRASES = ("study with me", "pomodoro")
SOFT_FUN = ("music", "lofi")  # background music is fine in a study-with-me video

def _fun_words(text: str) -> tuple:
    focus = any(phrase in text for phrase in FOCUS_PHRASES)
    return tuple(word for word in FUN_WORDS if not (focus and word in SOFT_FUN))

def keyword_label(title: str = "", channel: str = "", description: str = "") -> str:
    text = " ".join((title, channel, description)).lower()
    if any(word in text for word in STUDY_WORDS) and not any(word in text for word in _fun_words(text)):
        return "clear"
    return "not_study"

def has_fun_word(text: str) -> bool:
    lowered = text.lower()
    return any(re.search(r"\b" + re.escape(word) + r"\b", lowered) for word in _fun_words(lowered))