from datetime import date, datetime, timezone


def level_for_session(exams: list[dict], blocked_attempts: int) -> int:
    level = 1
    today = date.today()
    for exam in exams:
        try:
            exam_date = date.fromisoformat(str(exam["date"]))
        except (KeyError, TypeError, ValueError):
            continue
        days = (exam_date - today).days
        if 0 <= days <= 2:
            level += 1
            break
    if blocked_attempts >= 3:
        level += 1
    return min(level, 3)


def nearest_exam(exams: list[dict], now: int | None = None) -> dict | None:
    today = datetime.fromtimestamp(now, timezone.utc).date() if now else date.today()
    candidates = []
    for exam in exams:
        try:
            exam_date = date.fromisoformat(str(exam["date"]))
        except (KeyError, TypeError, ValueError):
            continue
        days = (exam_date - today).days
        if 0 <= days <= 2:
            candidates.append((days, exam))
    if not candidates:
        return None
    candidates.sort(key=lambda item: item[0])
    days, exam = candidates[0]
    return {
        "subject": exam["subject"],
        "days": days,
        "date": exam["date"],
    }
