# LockIn

LockIn is a local Chrome extension and FastAPI server for blocking off-study YouTube use during study sessions.

## Windows setup

1. Install Python 3.11+, Node.js 20+, Chrome, Git, and VS Code.
2. In a terminal at the project root, create the environment:
   `python -m venv .venv`
3. Install server dependencies:
   `.venv\Scripts\python.exe -m pip install -r server\requirements.txt`
4. Copy `server\.env.example` to `server\.env`.
5. On the first server start, LockIn creates a local `LOCKIN_TOKEN` in `server\.env`.
6. Start the server:
   `server\run.bat`
7. Open `chrome://extensions`, enable Developer mode, and choose Load unpacked with the `extension` folder.
8. In setup, enter the same token from `server\.env`.

## Safety note

The server listens only on `127.0.0.1`. Never place API keys in the Chrome extension or commit `server\.env`.

## Demo script

1. Start with normal YouTube and show Measure mode and Before numbers.
2. Start Exam Mode and demonstrate the locked popup.
3. Block "funny cricket" and show the study-search suggestion.
4. Search a lecture and play only an allowed result.
5. Open a music link directly and demonstrate the fail-closed block.
6. Open an approved Short through `/watch?v=ID` and show swipe controls blocked.
7. Show an exam-nearby strictness message and the final report/review.
8. Show LangSmith traces and printed BEFORE/AFTER metrics when keys are configured.
