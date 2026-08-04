# Saathi — Grief-Tech Voice Companion (Phase 1 MVP)

A calm, memorial-style voice companion. Users sign in, start a conversation in **Hindi** or
**Gujarati**, pick one of **4 preset voices**, then **speak or type**. The backend orchestrates
**STT → LLM → TTS**, persists transcripts + audio references, and records per-call latency and
cost. Framed as a memorial-style companion — **not** identity resurrection.

> Platform note: the PRD specified Flutter / PostgreSQL / Supabase. This environment builds
> **Expo (React Native)** apps with **FastAPI + MongoDB**. The architecture from the PRD is
> preserved faithfully (thin client, orchestrated backend, swappable provider abstractions,
> object storage for audio, consent/deletion, internal metrics). The FastAPI backend matches the PRD.

## Stack
| Layer | Choice |
|---|---|
| Mobile | Expo React Native (expo-router) |
| API | FastAPI (async) |
| DB | MongoDB (metadata, transcripts, provider_calls) |
| Storage | Object store abstraction — local filesystem adapter (S3-swappable) |
| Auth | JWT email/password (bcrypt) |
| LLM | Claude Sonnet 4.6 via Emergent universal key (behind `LLMProvider`) |
| STT/TTS | Sarvam AI (Hindi/Gujarati, behind `SpeechProvider`) |

## Architecture
Thin client → FastAPI → provider abstractions → vendors. Audio bytes live on the object store;
MongoDB stores only references. Playback uses short-lived signed URLs (`/api/media/{token}`).
If **TTS fails, assistant text is still delivered** and a "Retry voice" action is offered.

```
/app/backend
  server.py            # app, CORS, startup seed + indexes, routers
  app/
    config.py          # env-driven config + cost constants
    db.py              # motor client
    auth.py            # JWT + bcrypt + current_user dependency
    models.py          # request schemas
    storage.py         # ObjectStore protocol + LocalObjectStore + signed media route
    providers.py       # LLMProvider/ClaudeProvider + SpeechProvider/SarvamProvider (swappable)
    orchestrator.py    # STT→LLM→TTS turn, provider_calls logging, timing, cost
    routers.py         # all /api endpoints
    seed.py            # 4 preset voices
  tests/test_api.py    # basic API tests
/app/frontend
  app/                 # expo-router screens: index(splash), sign-in, home, setup,
                       #   conversation/[id], settings, saved
  src/                 # theme, api client, auth context
```

## Data model (MongoDB collections)
`users`, `voices`, `conversations`, `messages`, `audio_assets`, `provider_calls`,
`consents`, `reports`. Every doc uses a UUID `id`; raw `_id` is never returned.

## API (all under `/api`)
- Auth: `POST /auth/signup`, `POST /auth/signin` (alias `/auth/session`), `GET /me`
- Config: `GET /voices`, `GET /voices/{id}/preview?language=`, `GET /app-config`
- Conversations: `POST /conversations`, `GET /conversations`, `GET /conversations/{id}`, `DELETE /conversations/{id}`
- Messaging: `POST /conversations/{id}/message-text`, `POST /conversations/{id}/message-audio` (multipart),
  `GET /messages/{id}/audio`, `POST /messages/{id}/retry-voice`
- Bookmarks: `POST /messages/{id}/bookmark`, `GET /bookmarks`
- Consent/safety: `POST /consents`, `GET /consents/current`, `POST /report-issue`, `DELETE /me/data`
- Internal metrics: `GET /internal/metrics-summary`, `GET /internal/provider-calls`
- Media: `GET /media/{token}` (signed playback)

## Setup
### Backend
1. `cd /app/backend && pip install -r requirements.txt`
2. Copy env: see `/app/.env.example`. Set `JWT_SECRET` (`openssl rand -hex 32`),
   `EMERGENT_LLM_KEY`, and **`SARVAM_API_KEY`** (from https://dashboard.sarvam.ai → API Keys)
   to enable Hindi/Gujarati voice. Without it, LLM works and TTS/STT degrade gracefully.
3. Runs via supervisor on `:8001`. Manual: `uvicorn server:app --host 0.0.0.0 --port 8001`.

### Frontend
1. `cd /app/frontend && yarn`
2. Runs via supervisor on `:3000`. `EXPO_PUBLIC_BACKEND_URL` is preset by the platform.

## Tests
```
cd /app/backend && python -m pytest tests/ -q
```

## Observability & cost
Every STT/LLM/TTS call writes a `provider_calls` doc with request_id, latency, status,
input/output chars, audio seconds, estimated cost and error_type. `GET /internal/metrics-summary`
returns p50/p95 latency per stage, failure/retry rates, and estimated cost per conversation
(also surfaced in the Settings screen).

## Swapping providers
Implement the `LLMProvider` / `SpeechProvider` / `ObjectStore` shapes in `providers.py` /
`storage.py` and point the factory functions at your class. To move audio to real S3, replace
`LocalObjectStore` with an S3 adapter matching the same methods.

## Phase 1 scope guardrails
No real-person voice cloning, uploaded memories, video avatars, or personality ingestion.
Setup is intentionally limited to language + preset voice.
