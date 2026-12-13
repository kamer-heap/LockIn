# Agent rules

## Do
- Work on ONE stage only. Finish and test it before reading code for the next one.
- At the start of each stage, re-read that stage and the sections it names.
- Before using a library function, check the installed version or its official docs. APIs in this file were correct when written, but verify them.
- Install latest stable packages, then pin them in `requirements.txt` with exact versions.
- Write a test with every piece of logic. Tests must use a fake AI judge and need no keys or internet.
- Keep files small and names clear. Add short comments that explain WHY.
- After each stage: run ALL tests (old ones too), update `PROGRESS.md`, make a git commit named `stage N: ...`.
- Write every check that needs a real browser or real YouTube into `MANUAL_TESTS.md`.
- Fail closed: if unsure, if an error happens, or if the server is down, the content stays blocked.

## Do not
- Do not build two stages or two features in parallel.
- Do not add frameworks, build tools, TypeScript, React, Docker, a cloud database or any feature not in this file.
- Do not build: Instagram blocking, RAG, MCP, chat coach, multi-agent, deep agents, streaming, human approval steps.
- Do not invent YouTube selectors and claim they work. You cannot see the live site. Mark them for manual testing.
- Do not add any "allow this video" or "skip" button.
- Do not print, log or commit keys or tokens. `.env` and `*.db` are in `.gitignore`.
- Do not use `innerHTML` with any text from YouTube or from the AI. Use `textContent`.
- Do not delete or weaken a test to make it pass.

## When to stop and ask
Only if: a needed program is missing and cannot be installed; an action would delete user files; or this file contradicts itself in a way you cannot solve safely. A missing API key is NOT a reason to stop: build with the fake judge and continue.

