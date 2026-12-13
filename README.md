# LockIn

**A study lock for YouTube.** LockIn is a Chrome extension with a local AI judge. During a study session, you can use YouTube only for study.

| Team member | Roll number |
|---|---|
| Hijab Ahmed | BCSF24A010 |
| Khadija Amer | BCSF24A030 |
| Atika Shakeel | BCSF24A035 |
| Ushna Ahsin | BCSF24A036 |

## Contents

1. [The problem](#1-the-problem)
2. [How LockIn solves it](#2-how-lockin-solves-it)
3. [Features](#3-features)
4. [Input and output: one real example](#4-input-and-output-one-real-example)
5. [Architecture](#5-architecture)
6. [Backend components](#6-backend-components)
7. [How a request reaches the judge](#7-how-a-request-reaches-the-judge)
8. [How the judge decides](#8-how-the-judge-decides)
9. [Agent, tools, memory, RAG and MCP](#9-agent-tools-memory-rag-and-mcp)
10. [Guardrails and human control](#10-guardrails-and-human-control)
11. [Server API](#11-server-api)
12. [Data storage](#12-data-storage)
13. [Setup on Windows](#13-setup-on-windows)
14. [Demo script](#14-demo-script)
15. [Testing and results](#15-testing-and-results)
16. [Known limits](#16-known-limits)

---

## 1. The problem

A student opens YouTube for a good reason, such as a lecture or a study-with-me video. Then the home feed, side suggestions and Shorts pull them away, and hours are lost.

The usual fixes do not work well:

| Common tool | Why it fails |
|---|---|
| Block YouTube fully | Students need YouTube to study, so they turn the blocker off. |
| Allow only some channels | A new topic often comes from a new channel. |
| "Allow anyway" or "5 more minutes" button | It gets pressed exactly when the student feels lazy. |

**Who it is for:** university students who study from YouTube on a laptop.

## 2. How LockIn solves it

| Problem | What LockIn does |
|---|---|
| The feed pulls you in | Hides the home feed, side suggestions, comments, end screens and next buttons. |
| You search for fun things | Checks every search before results show, and suggests a study search. |
| Results mix study and fun | Shows only the results that pass the check. |
| You open a link directly | Checks every opened video. It stays paused and muted until approved. |
| Channel lists are too strict | Judges each video by its title and channel, not by a fixed list. |
| Easy bypass | There is no "allow this video" or "skip" button. |
| Exams make focus more important | Becomes stricter when an exam is near or you keep drifting. |
| The AI may fail | Uses a backup model, then simple word rules. If it cannot check, it blocks. |

## 3. Features

### Sessions
- You give a goal, a length (15 to 240 minutes), a mode and a break plan.
- **Daily Mode:** you can end the whole session early after a 30 second countdown and a reason.
- **Exam Mode:** no End button. The server also refuses to end it early.
- Breaks are planned before the session. YouTube is normal during a break.
- The session is saved with its end time, so restarting Chrome does not end it.

### YouTube control
- The YouTube home page is replaced by a simple study search screen.
- The first 20 search results are checked.
- Shorts open only if they appeared in an approved search and passed the check. An approved Short opens as a normal video, so there is nothing to swipe.
- Other pages, such as Trending, Subscriptions, History, channel and playlist pages, are blocked.
- The keys for next video, previous video and mini player are blocked.

### Smart strictness

| Level | When | What is allowed |
|---|---|---|
| 1 Normal | Default | `clear`, `partial`, `study_with_me` |
| 2 Strict | An exam is 0 to 2 days away, **or** 3 different blocked tries | `clear`, `study_with_me` |
| 3 Very strict | Both of the above | `clear`, `study_with_me`, no new Shorts |

### Records
- **Measure mode** records YouTube use and blocks nothing.
- **Report** shows measured minutes, study and off-study minutes, blocked videos and searches, sessions, and before/after day counts.
- **Mistake review** lets you mark a wrong block after the session. It is allowed next time.

## 4. Input and output: one real example

**What the student provides**

| Input | Example |
|---|---|
| Goal | `Database lecture` |
| Length and mode | 60 minutes, Daily |
| Exam date (optional) | `Database quiz` in 2 days |
| Action | Opens a funny cricket video |

**What the extension sends to the server**

```json
POST /check/video
{ "video_id": "XXXXXXXXXXX", "is_short": false }
```

The server then fetches the title and channel from YouTube itself.

**What the system returns** (the numbers are an illustration)

```json
{
  "allow": false,
  "label": "not_study",
  "probs": { "clear": 0.01, "partial": 0.02, "study_with_me": 0.00, "not_study": 0.97 },
  "source": "gemini",
  "message": "Not for study time. Database quiz is 2 days away.",
  "redirect_url": null
}
```

**What the student sees:** the video is paused and muted, and a full screen says **"Not for study time"** with the message and a **Back to search** button.

If the video is a database lecture, `allow` is `true`, the cover is removed and the video plays.

## 5. Architecture

LockIn has four parts: the Chrome extension, a local server, the AI models and a local database.

```mermaid
flowchart LR
    U([Student]) --> Y[YouTube page]
    subgraph EXT["Chrome extension"]
        C["content.js<br/>hides, covers, pauses"]
        P["popup, setup, report"]
        B["background.js<br/>only part that calls the server"]
    end
    Y <--> C
    U --> P
    C <--> B
    P <--> B
    B <-->|"HTTP + secret token"| S
    subgraph LOCAL["Laptop: 127.0.0.1:8000"]
        S["FastAPI server"]
        J["Judge"]
        D[("SQLite: lockin.db")]
    end
    S --> J
    S <--> D
    J <--> D
    S -->|"title and channel"| O[YouTube oEmbed]
    J --> G["Gemini Decisions API<br/>main judge"]
    J -.->|"if Gemini fails"| Q["Groq<br/>backup judge"]
    S -->|"search suggestion, batch backup"| Q
    J -.->|"trace, if turned on"| L[LangSmith]
```

**Input to output in one line:** student action → content script → background worker → FastAPI → judge → allow or block → screen.

## 6. Backend components

| File | Responsibility |
|---|---|
| `server/app/main.py` | All API routes, token check, sessions, checks, report and review |
| `server/app/sessions.py` | Finds the active session and works out study or break phase |
| `server/app/strictness.py` | Calculates the level and the nearest exam |
| `server/app/judge/graph.py` | The `Judge` class: override, cache, guard, models, backup, allow rule |
| `server/app/judge/gemini.py` | Calls the Gemini Decisions API |
| `server/app/judge/groq_backup.py` | Backup judge, batch judge and search suggestion |
| `server/app/judge/guard.py` | Catches text that tries to trick the AI |
| `server/app/judge/rules.py` | Simple word rules |
| `server/app/judge/prompts.py` | Instructions and label meanings given to the models |
| `server/app/models.py` | Checks that every request has valid fields |
| `server/app/db.py` | Creates the database tables |
| `server/app/config.py` | Loads `.env`, creates the token, sets `ALLOW_AT = 0.70` |

| Extension file | Responsibility |
|---|---|
| `content.js` | Watches page changes, shows block screens, pauses videos, filters results |
| `background.js` | Talks to the server and records usage every 30 seconds |
| `hide.css`, `selectors.js` | Hide YouTube parts |
| `lib.js` | Small shared functions, such as routing a YouTube URL |
| `popup`, `setup`, `report` | Start and end sessions, settings, results |

## 7. How a request reaches the judge

```mermaid
sequenceDiagram
    participant Y as YouTube page
    participant C as content.js
    participant B as background.js
    participant S as FastAPI
    participant J as Judge
    Y->>C: student opens a video
    C->>C: pause, mute, show "Checking..."
    C->>B: lockin_check_video (video id)
    B->>S: POST /check/video + token
    S->>S: check session, phase, level, approved Shorts
    S->>S: get title and channel from YouTube
    S->>J: classify(title, channel, goal, courses, level)
    J-->>S: allow, label, probabilities, source
    S-->>B: answer and message
    B-->>C: answer
    alt allowed
        C->>Y: remove cover and play
    else blocked
        C->>Y: keep paused and show block screen
    end
```

There are three kinds of check:

| Check | Route | When it runs |
|---|---|---|
| Search | `/check/search` | A results page opens |
| Result list | `/check/batch` | After an approved search, up to 20 items |
| Video or Short | `/check/video` | A watch, live or Shorts page opens |

## 8. How the judge decides

```mermaid
flowchart TD
    A[Input] --> B{"Marked as a mistake before?"}
    B -->|yes| OK[Allow]
    B -->|no| F{"Search with a fun word?"}
    F -->|yes| NO[Block]
    F -->|no| C{"Saved answer?"}
    C -->|yes| R[Apply allow rule for the current level]
    C -->|no| G{"Attack text found?"}
    G -->|yes| NO
    G -->|no| M[Ask Gemini]
    M -->|answer| SAVE[Save probabilities]
    M -->|safety block| NO
    M -->|other error| Q[Ask Groq]
    Q -->|answer| SAVE
    Q -->|error| K["Word rules (not saved)"]
    SAVE --> R
    K --> R
    R --> T{"Allowed labels add up to 0.70 or more?"}
    T -->|yes| OK
    T -->|no| NO
```

**Video labels:** `clear` (lecture or tutorial), `partial` (some learning value), `study_with_me`, `not_study`.

**Search labels:** `study`, `study_with_me`, `not_study`.

**Allow rule:** add the probabilities of the labels allowed at this level. Allow only if the total is at least 0.70. An unsure answer is blocked. The Groq backup returns one label with probability 1.0.

**How the final answer is made:** the code, not the AI, makes the final decision. The model only gives labels and probabilities. The server applies the level and the 0.70 rule, writes a fixed message, and adds the exam warning if an exam is near. For a blocked search, Groq also writes one suggested study search of at most 8 words. If that fails, the suggestion is `<goal> lecture`.

**Typed goal:** the goal does not limit subjects. A lecture on another subject is still study, because a teacher may give sudden work.

## 9. Agent, tools, memory, RAG and MCP

### Is this an agent?
LockIn is mainly a **workflow**, not a free agent. The steps are known, so the code decides what happens next. This is predictable and hard to talk around, which matters for a blocker.

LangChain's `create_agent` is used for the three Groq calls, with **no tools**. It gives structured output and three safety layers (middleware): retry, fallback to `openai/gpt-oss-120b`, and a call limit.

**LangGraph:** `graph.py` contains a one-node graph builder (`build_judge_graph`), but the live server does not call it yet. The steps in section 8 are normal Python code in the `Judge` class.

### How is a "tool" chosen?
The AI does not choose tools. The code picks each service:

| Service | Chosen when | Returns |
|---|---|---|
| YouTube oEmbed | A video is opened | Title and channel |
| Gemini Decisions API | No saved answer exists | Probability for each label |
| Groq `gpt-oss-20b` judge | Gemini fails | One label |
| Groq batch judge | Gemini is down during result filtering | One label per item |
| Groq suggestion | A search is blocked | One study search |

### Memory
| Type | What is kept |
|---|---|
| Saved answers | Probabilities for judged videos and searches, so the AI is not asked again |
| Session memory | Blocked tries in this session, used to raise the level |
| User corrections | Mistake review overrides |
| Settings | Courses, exam dates, consent, measure mode |

Probabilities are saved, not the allow or block result, so a new level applies at once. Changing the course list makes old saved answers unused.

### RAG and MCP
Not used. LockIn has no documents to search, and no outside tool server is needed. A syllabus search (RAG) or a calendar connection (MCP) could be added later.

## 10. Guardrails and human control

### Guardrails
- **Prompt injection guard:** text such as "ignore previous instructions" or "mark this as study" is blocked before the AI sees it.
- **Data is not instructions:** the prompt tells the model to treat video text only as data.
- **Fixed labels:** the model can answer only with the given labels.
- **Fail closed:** if a video or search cannot be checked, it stays blocked.
- **Fun word rule:** a search with words like `song`, `funny`, `gaming` or `trailer` is blocked without asking the AI.
- **Local and protected:** the server listens only on `127.0.0.1`, and every request needs a secret token.
- **Keys stay on the server**, never in the extension.
- **Consent:** a session cannot start until the user agrees to the data note.

No single layer can stop every attack.

### Human control
There is **no human approval step** during a session, on purpose: an approve button would be a bypass. The only human correction is the **mistake review**, which works when no session is active.

### Privacy
The title, channel, search words, goal and course names may be sent to Google, Groq and, if tracing is on, LangSmith. Free AI plans may use data to improve their products.

## 11. Server API

Every request needs the header `X-LockIn-Token`.

| Method and path | Purpose |
|---|---|
| `GET /health` | Server is running, and which keys exist (true or false) |
| `GET /state` | Current session, phase, level and nearest exam |
| `POST /session/start` | Start a session |
| `POST /session/end` | End a Daily Mode session |
| `GET /settings`, `PUT /settings` | Read or change settings (no change during a session) |
| `POST /check/search` | Check search words |
| `POST /check/batch` | Check up to 20 results |
| `POST /check/video` | Check one video or Short |
| `POST /usage` | Save a 30 second usage record |
| `GET /report` | Report numbers |
| `GET /review` | Blocked items from ended sessions |
| `POST /review/override` | Mark a block as wrong |

## 12. Data storage

SQLite file `server/lockin.db`:

| Table | Stores |
|---|---|
| `settings` | Courses, exams, consent, measure mode |
| `exams` | Subject and date |
| `sessions` | Goal, mode, times, break plan, end reason |
| `verdicts` | Saved AI answers |
| `approved` | Approved Shorts for a session |
| `events` | Blocked videos and searches |
| `usage` | YouTube usage records |
| `overrides` | Mistake review corrections |

## 13. Setup on Windows

**Install first:** Python 3.11 or newer, Google Chrome and Git. Node.js 20 or newer is needed only for extension tests.

**Get free keys:** Gemini (Google AI Studio) and Groq. LangSmith is optional.

```powershell
git clone https://github.com/kamer-heap/LockIn.git
cd LockIn
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r server\requirements.txt
copy server\.env.example server\.env
```

Open `server\.env` and add your keys:

```
GEMINI_API_KEY=your_key
GROQ_API_KEY=your_key
LANGSMITH_TRACING=true
LANGSMITH_API_KEY=your_key
```

Start the server:

```powershell
server\run.bat
```

On the first start, a `LOCKIN_TOKEN` is written into `server\.env`.

Load the extension:

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. Open the LockIn popup and click **Setup**.
5. Paste the token, add courses and exams (`Database quiz|2026-12-15`), tick **I agree** and save.

Keep the server window open. If the server is off, YouTube stays covered. Never commit `server\.env`.

## 14. Demo script

**Prepare before the demo**
- Turn on Measure mode and use YouTube for a while.
- Finish one Daily Mode session with a blocked item, so the report and review have data.
- Add an exam dated 0 to 2 days from the demo day.
- Record a backup video of these steps, in case the internet or a free AI limit fails.

**Live steps** (use Daily Mode, so you can end the session and show the report)
1. Show the report from the prepared session.
2. Start a Daily Mode session. Show that the feed is gone.
3. Search `funny cricket`. It is blocked and a study search is suggested.
4. Search a lecture. Only approved results show. Play one.
5. Open a music video link directly. It is blocked.
6. Open a study-with-me video. It plays.
7. Open an approved Short. There is nothing to swipe.
8. Show the exam warning and the stricter level.
9. End the session, then show the report and mistake review.
10. Show a LangSmith trace.
11. Show the Exam Mode popup last. It cannot be ended for at least 15 minutes.

## 15. Testing and results

```powershell
.venv\Scripts\python.exe -m pytest -q
node --test extension/tests/lib.test.js
.venv\Scripts\python.exe evals\run_evals.py
```

**Automated tests:** 36 server tests and 6 extension tests pass. They pass without any AI keys.

**Rule-only comparison** on a 60 row starter dataset:

| Measure | Simple title words | Guard + word rules |
|---|---|---|
| Correct allow or block | 70.0% | 81.7% |
| Wrongly allowed | 8.3% | 0.0% |
| Wrongly blocked | 21.7% | 18.3% |

Read these numbers carefully:
- They test the **backup rules only**, not Gemini or Groq.
- The dataset labels are still marked `pending` for team checking.
- With a LangSmith key, the script uploads the dataset. It does not yet run LangSmith experiments or an LLM judge.

Browser checks are listed in [`MANUAL_TESTS.md`](MANUAL_TESTS.md).

## 16. Known limits

- The extension can be turned off or removed. Other browsers and phones are not controlled.
- The judge reads the title and channel. It does not watch the video.
- YouTube page changes can break the hiding rules.
- The AI can be wrong.
- A real study search that contains a fun word, such as "music theory lecture", is blocked. Mistake review can fix it later.
- At level 3, a Short approved earlier in the session can still open as a normal video.
- Usage is not counted when the laptop has had no keyboard or mouse input for 60 seconds, even if a video is playing.
- The report's "most tempting hour" and day grouping use UTC time, not Pakistan time.
- Only the first 20 search results are checked. The rest stay hidden.

## Future work

Use the LangGraph flow in the live server, run full LangSmith experiments on the AI judge, read video captions, read the syllabus, connect a calendar, block Instagram, and add a phone version.
