# LockIn Progress

## Stage 0 - Setup
- Status: Complete
- Automated tests: `pytest server/tests -q` - 2 passed
- Manual checks: Server starts and token behavior checked locally; remaining Windows/browser checks in MANUAL_TESTS.md

## Stage 1 - Sessions and lock
- Status: Complete
- Automated tests: `pytest -q` - 8 passed; `node --test extension/tests/lib.test.js` - 2 passed
- Manual checks: Browser lock, restart, and mode behavior listed in MANUAL_TESTS.md

## Stage 2 - Video judge
- Status: Complete
- Automated tests: `pytest -q` - 14 passed; `node --test extension/tests/lib.test.js` - 2 passed
- Manual checks: Video, song, study-with-me, and multilingual lecture checks listed in MANUAL_TESTS.md

## Stage 3 - Search check
- Status: Complete
- Automated tests: `pytest -q` - 17 passed; `node --test extension/tests/lib.test.js` - 2 passed
- Manual checks: Funny cricket search block listed in MANUAL_TESTS.md

## Stage 4 - Result filter
- Status: Complete
- Automated tests: `pytest -q` - 20 passed; `node --test extension/tests/lib.test.js` - 3 passed
- Manual checks: Approved-only result visibility and late-item filtering listed in MANUAL_TESTS.md

## Stage 5 - Approved Shorts
- Status: Complete
- Automated tests: `pytest -q` - 23 passed; `node --test extension/tests/lib.test.js` - 3 passed
- Manual checks: Approved Short redirect and swipe blocking listed in MANUAL_TESTS.md

## Stage 6 - Strictness and drift
- Status: Complete
- Automated tests: `pytest -q` - 26 passed; `node --test extension/tests/lib.test.js` - 3 passed
- Manual checks: Exam proximity and distinct blocked-attempt drift listed in MANUAL_TESTS.md

## Stage 7 - Breaks
- Status: Complete
- Automated tests: `pytest -q` - 27 passed; `node --test extension/tests/lib.test.js` - 3 passed
- Manual checks: 1-minute break countdown and recheck listed in MANUAL_TESTS.md

## Stage 8 - Records
- Status: Complete
- Automated tests: `pytest -q` - 30 passed; `node --test extension/tests/lib.test.js` - 3 passed
- Manual checks: Measure mode, report, and mistake review listed in MANUAL_TESTS.md

## Stage 9 - Evals and finish
- Status: Complete
- Automated tests: `pytest -q` - 32 passed; `node --test extension/tests/lib.test.js` - 3 passed
- Evals: 60-row starter dataset; local BEFORE/AFTER table ran without keys
- Manual checks: Full demo script listed in MANUAL_TESTS.md

## Overall
- Status: Complete
- Remaining work: manual browser, live YouTube, real AI-key, and real-use validation

