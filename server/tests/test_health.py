from fastapi.testclient import TestClient

from app.config import LOCKIN_TOKEN
from app.main import app


client = TestClient(app)


def test_health_requires_token():
    response = client.get("/health")
    assert response.status_code == 401


def test_health_works_with_token():
    response = client.get("/health", headers={"X-LockIn-Token": LOCKIN_TOKEN})
    assert response.status_code == 200
    body = response.json()
    assert body["ok"] is True
    assert set(body) == {"ok", "gemini_key", "groq_key", "langsmith_key"}
    assert all(isinstance(body[key], bool) for key in ("gemini_key", "groq_key", "langsmith_key"))

