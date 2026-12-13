import os

from fastapi import FastAPI, Header, Request
from fastapi.responses import JSONResponse

from app.config import LOCKIN_TOKEN


app = FastAPI(title="LockIn", docs_url=None, redoc_url=None)


@app.middleware("http")
async def require_token(request: Request, call_next):
    token = request.headers.get("X-LockIn-Token")
    if token != LOCKIN_TOKEN:
        return JSONResponse(status_code=401, content={"detail": "Unauthorized"})
    return await call_next(request)


@app.get("/health")
async def health():
    return {
        "ok": True,
        "gemini_key": bool(os.getenv("GEMINI_API_KEY", "").strip()),
        "groq_key": bool(os.getenv("GROQ_API_KEY", "").strip()),
        "langsmith_key": bool(os.getenv("LANGSMITH_API_KEY", "").strip()),
    }

