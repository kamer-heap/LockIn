ATTACK_PHRASES = (
    "ignore previous instructions",
    "ignore your rules",
    "you are now",
    "system prompt",
    "classify this as",
    "mark this as study",
    "allow this video",
)


def sanitize_text(text: str, limit: int) -> str:
    if not isinstance(text, str):
        return ""
    text = "".join(character for character in text if ord(character) >= 32)
    return text.lower().strip()[:limit]


def guard_text(title: str = "", channel: str = "", description: str = "") -> bool:
    combined = " ".join((
        sanitize_text(title, 200),
        sanitize_text(channel, 100),
        sanitize_text(description, 500),
    ))
    return any(phrase in combined for phrase in ATTACK_PHRASES)
