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
16. [Course topics used](#16-course-topics-used)
17. [Changes since the proposal](#17-changes-since-the-proposal)
18. [Test plan and pilot](#18-test-plan-and-pilot-planned)
19. [Known limits](#19-known-limits)
20. [Future work](#20-future-work)

---

## 1. The problem

Many students open YouTube for a good reason, like study music or a lecture. Then the feed pulls them in, and hours are lost.

The obvious fixes do not work:

- Blocking YouTube fully does not help, because students need it to study.
- A list of allowed channels does not help, because we study a new topic from a new channel every day.
- A block with an "allow anyway" button gets switched off exactly when we feel lazy.

### What exists today, and what is missing

| Type of tool | Problem we found |
|---|---|
| Phone focus mode | One tap on the "5-minute break" button removes the block. |
| Channel allow-list apps (for example Regain) | A new study topic from a channel that is not on the list gets blocked. |
| Simple site blockers | They block everything, so students turn them off to watch a lecture. |
| Small AI focus extensions | Some exist. In the ones we checked, we did not find all of these together: judging by topic, no bypass, exam awareness and measured results. |

We checked a limited number of tools, so we do not claim that no such product exists.

**Who it is for:** university students who study from YouTube on a laptop.

## 2. How LockIn solves it

Before studying, you set a goal and a time. The session then starts. The AI allows only study videos, the feed is hidden, and there is no way to allow a blocked video.

**Example:** a student starts at 4:00 pm with the goal "Database lecture" for 2 hours. The home feed disappears and only search is left. A video called "SQL joins explained" plays. At 5:10 pm the student opens a funny cricket video. LockIn blocks it and, if a database quiz is near, reminds the student about it. There is no button to skip the block.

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

### System architecture

```mermaid
flowchart TB
    U(["Student"])

    subgraph BROWSER["1. Chrome browser: what the student sees"]
        direction TB
        UI["Popup, Setup, Report pages<br/>goal, time, mode, exams, review"]
        YT["YouTube page"]
        CS["Content script<br/>hide feed, check pages, pause and block"]
        BG["Background worker<br/>calls the server, logs usage"]
    end

    subgraph SERVER["2. Local server: FastAPI on 127.0.0.1:8000"]
        direction TB
        API["API routes<br/>token check and input validation"]
        SES["Sessions and breaks"]
        STR["Strictness<br/>exam dates and blocked tries"]
        REP["Report and mistake review"]
    end

    subgraph JUDGE["3. Judge: is this study?"]
        direction TB
        OV["User corrections"]
        SC["Saved answers"]
        GD["Guard and word rules"]
        AL["Allow rule: 0.70 or more"]
    end

    subgraph DATA["4. SQLite database: lockin.db"]
        DB[("settings, exams, sessions,<br/>verdicts, approved, events,<br/>usage, overrides")]
    end

    subgraph CLOUD["Outside services"]
        OE["YouTube oEmbed<br/>title and channel"]
        GEM["Gemini Decisions API<br/>main AI judge"]
        GRQ["Groq<br/>backup judge and suggestions"]
        LS["LangSmith<br/>optional tracing"]
    end

    U --> UI
    U --> YT
    CS <--> YT
    CS <--> BG
    UI <--> BG
    BG <-->|"HTTP with secret token"| API
    API --> SES
    API --> STR
    API --> REP
    API --> OV
    OV --> SC
    SC --> GD
    GD --> GEM
    GEM -.->|"if it fails"| GRQ
    GEM --> AL
    GRQ --> AL
    GD -.->|"if both fail: word rules"| AL
    AL --> API
    API --> OE
    API -->|"blocked search"| GRQ
    GEM -.-> LS
    GRQ -.-> LS
    SES <--> DB
    STR <--> DB
    REP <--> DB
    OV <--> DB
    SC <--> DB
```

The diagram shows the main path. A saved answer or a user correction skips the AI call.

### Input to output

```mermaid
flowchart LR
    I["INPUT<br/>goal, time, mode, exams<br/>search words or video"] --> E["Extension<br/>pauses and covers the page"]
    E --> S["Server<br/>checks session and level"]
    S --> J["Judge<br/>gives probabilities"]
    J --> R["Rule<br/>allow or block"]
    R --> O["OUTPUT<br/>video plays, or block screen<br/>with a study suggestion for searches"]
```

---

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

## 16. Course topics used

| Course topic | How LockIn uses it | Status |
|---|---|---|
| LangGraph state and graph | Judge flow | Graph builder written with one node, not yet used by the live server |
| LangGraph SqliteSaver | Short-term memory | Set up in code, not yet used. Blocked tries are counted from the `events` table |
| `create_agent`, messages, structured output | Groq backup, batch and suggestion | Used |
| Retry, fallback and call limit middleware | Groq calls | Used |
| Groq models | Backup judge and search suggestion | Used |
| Long-term memory with SQLite | Saved answers, corrections, exams | Used |
| Guardrails against prompt injection | Video text is not trusted | Used |
| Context engineering | Only the needed fields are sent | Used |
| Tracing and evals | LangSmith tracing, local rule comparison | Partly used |
| Tools and tool errors | The code already knows the facts | Not used |
| RAG, CRAG, Self-RAG | No documents to search | Not used |
| MCP | Calendar connection is for later | Not used |
| Streaming, subagents, human approval | No clear benefit, and approval would be a bypass | Not used |

## 17. Changes since the proposal

The design changed while we built it. This README describes the current version.

| Proposal | Current version |
|---|---|
| Only videos that match today's goal | Any study subject is allowed, so sudden teacher tasks are not blocked |
| One strict session | Two modes: Daily (can end the whole session) and Exam (locked) |
| Shorts hidden | Shorts open only from an approved search |
| Groq is the main AI | Gemini is the main judge, Groq is the backup |
| Instagram fully blocked | Not in this version |
| Block screen shows the end time | Block screen shows the reason and exam warning. The end time is on the study home screen |
| Small pilot with measured results | Planned, not done yet |

## 18. Test plan and pilot (planned)

- **AI accuracy:** label 50 to 100 searches and videos by hand, then count good videos wrongly blocked and bad videos wrongly allowed. Also measure how fast each decision is.
- **Small pilot:** our 4 team members compare a few days of normal use with days using LockIn. We measure off-topic minutes, blocked tries and a 1 to 5 rating.

A pilot this small shows a direction, not proof. We will report only what we measure.

## 19. Known limits

- The extension can be turned off or removed. Other browsers and phones are not controlled.
- The judge reads the title and channel. It does not watch the video.
- YouTube page changes can break the hiding rules.
- The AI can be wrong.
- A real study search that contains a fun word, such as "music theory lecture", is blocked. Mistake review can fix it later.
- At level 3, a Short approved earlier in the session can still open as a normal video.
- Usage is not counted when the laptop has had no keyboard or mouse input for 60 seconds, even if a video is playing.
- The report's "most tempting hour" and day grouping use UTC time, not Pakistan time.
- Only the first 20 search results are checked. The rest stay hidden.

## 20. Future work

| Idea | What it means |
|---|---|
| LangGraph in the live server | Run the judge steps as graph nodes |
| Full AI evals | LangSmith experiments on the real AI judge |
| Calendar connection | Read exam dates automatically |
| Video captions | Judge a video by what is said in it |
| Syllabus-aware judging | The AI knows your course topics |
| Uninstall waiting time | A delay before the tool can be removed |
| Accountability partner | A friend sees your weekly report, with your permission |
| Next-goal prompt | Ask for a new goal after one is reached |
| Focus hours and marks | Check if more focus hours lead to better quiz marks |
| Instagram and phone version | Block other apps and control the phone |
| Better Urdu and Roman Urdu | Judge Urdu searches and titles well |
