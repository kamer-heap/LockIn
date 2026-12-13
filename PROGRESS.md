# LockIn Progress

## Stage 0 - Setup
- Status: Complete
- Automated tests: `pytest server/tests -q` - 2 passed
- Manual checks: Server starts and token behavior checked locally; remaining Windows/browser checks in MANUAL_TESTS.md

## Stage 1 - Sessions and lock
- Status: Complete
- Automated tests: `pytest -q` - 8 passed; `node --test extension/tests/lib.test.js` - 2 passed
- Manual checks: Browser lock, restart, and mode behavior listed in MANUAL_TESTS.md

