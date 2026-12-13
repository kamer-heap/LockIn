# Manual Tests

## Stage 0
- [ ] Server starts on Windows with `server\run.bat`.
- [ ] The server listens on `127.0.0.1:8000`.
- [ ] `/health` without the token is rejected.

## Stage 1
- [ ] YouTube suggestions and the home feed are hidden during a session.
- [ ] Reloading Chrome or waking the laptop keeps the session locked until its saved end time.
- [ ] Trending, Explore, Subscriptions, History, channel, playlist, hashtag, and embed pages are covered.
- [ ] Exam Mode shows no End button.
- [ ] Daily Mode countdown, reason prompt, and confirm end the whole session.

## Stage 2
- [ ] A lecture video can play and remains unlocked after refresh.
- [ ] A music or song link is blocked and the page stays covered and muted.
- [ ] A study-with-me video is allowed.
- [ ] A representative Urdu or Roman Urdu lecture is allowed or blocked consistently with the judge and manual label.

## Stage 3
- [ ] Searching for "funny cricket" shows the LockIn block screen with one study suggestion.

## Stage 4
- [ ] Only study results remain visible after an approved search.
- [ ] Scrolling or loading later results adds no unapproved items.

## Stage 5
- [ ] An approved Short opens on `/watch?v=ID`.
- [ ] An unapproved Short and direct `/shorts/ID` page stay blocked.
- [ ] Wheel, touch, and arrow navigation cannot swipe to another Short.

## Stage 6
- [ ] Setting an exam tomorrow raises the popup/block level.
- [ ] Repeating the same blocked item does not raise drift; three distinct blocked items raise strictness.

## Stage 7
- [ ] A 1 minute study / 1 minute break plan shows the break countdown and unlocks YouTube during break.
- [ ] When the break ends, the current YouTube page is covered and checked again.

## Stage 8
- [ ] Measure mode records YouTube use and blocks nothing while no session is active.
- [ ] The report shows Before/After data or says Not enough data rather than guessing.
- [ ] A blocked item can be marked This was wrong only after the session ends.

## Stage 9
- [ ] The full 5-minute demo script completes with the local server and Chrome extension loaded.
- [ ] LangSmith traces and BEFORE/AFTER results are visible when tracing and a key are configured.

## Real YouTube regressions
- [ ] From Shorts, Subscriptions, and You pages, Back to search shows only LockIn's search box; a typed query is checked before results display.
- [ ] An approved study video continues playing after the verdict arrives and is not paused again by the enforcement timer.
- [ ] Searching "funny memes compilation" is blocked even if the AI or an old cached verdict says study.

