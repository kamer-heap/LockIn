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
