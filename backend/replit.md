# Income Engine Backend

A FastAPI backend that orchestrates AI email marketing agents, connects to PocketBase for data storage, and exposes a REST API for file processing and campaign management.

## Stack
- **Language:** Python 3.11
- **Framework:** FastAPI
- **Server:** Uvicorn on port 8080
- **Database:** PocketBase at `http://107.173.41.13:8090`
- **Agents:** 9 AI agent scripts in `/agents/`

## How to Run

```
uvicorn main:app --host 0.0.0.0 --port 8080
```

The workflow "Start application" is configured to run this automatically.

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/upload` | Upload a CSV of leads |
| POST | `/api/process/{file_id}` | Run AI agents on uploaded file |
| GET | `/api/status/{job_id}` | Check job progress |
| GET | `/api/results/{job_id}` | Fetch processed results |
| GET | `/api/download/{job_id}` | Download results as CSV |
| POST | `/api/settings` | Save tenant settings |

## Key Agents (`/agents/`)
- `icebreaker_fixed.py` — Generates personalized icebreakers per lead
- `virtual_team_v4.py` — Multi-agent virtual team orchestrator
- `customer_avatar_agent.py` — Builds customer avatar profiles
- `simple_relevance.py` — Lead relevance scoring
- `send_engine.py` — Email send orchestration

## User Preferences
- Do not change any API endpoint names.
