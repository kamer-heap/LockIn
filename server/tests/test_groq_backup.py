import app.judge.groq_backup as groq_backup


def test_fallback_model_is_constructed_with_groq_client(monkeypatch):
    models = []

    class FakeGroqModel:
        def __init__(self, *, model, api_key, timeout):
            models.append((model, api_key, timeout))

    monkeypatch.setattr(groq_backup, "ChatGroq", FakeGroqModel)
    monkeypatch.setattr(
        groq_backup,
        "ModelFallbackMiddleware",
        lambda model: {"fallback_model": model},
    )

    result = groq_backup._fallback_middleware("fake-key")

    assert models == [("openai/gpt-oss-120b", "fake-key", 10.0)]
    assert isinstance(result["fallback_model"], FakeGroqModel)


def test_video_response_schema_only_accepts_video_labels(monkeypatch):
    captured = {}

    class FakeGroqModel:
        def __init__(self, **kwargs):
            pass

    class FakeAgent:
        def invoke(self, request):
            return {"structured_response": captured["response_format"](label="clear")}

    def create_agent(model, *, tools, system_prompt, middleware, response_format):
        captured["system_prompt"] = system_prompt
        captured["response_format"] = response_format
        return FakeAgent()

    monkeypatch.setenv("GROQ_API_KEY", "fake-key")
    monkeypatch.setattr(groq_backup, "ChatGroq", FakeGroqModel)
    monkeypatch.setattr(groq_backup, "ModelFallbackMiddleware", lambda model: model)
    monkeypatch.setattr(groq_backup, "create_agent", create_agent)

    result = groq_backup.classify_with_groq(
        "video", "Sorting algorithm explained", "Test channel", "", [], "Algorithms"
    )

    assert result == {"clear": 1.0}
    assert captured["response_format"] is groq_backup.GroqVideoChoice
    assert "Choose exactly one" in captured["system_prompt"]
    assert "study_with_me" in captured["system_prompt"]
