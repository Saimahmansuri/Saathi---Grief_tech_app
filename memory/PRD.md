# Saathi — Grief-Tech Voice Companion (Phase 1 MVP)

## Original problem statement
Portfolio Phase-1 MVP: a memorial-style grief-support & memory-preservation voice chatbot.
Preset voices only, Hindi + Gujarati, voice input + typed fallback, persisted conversations/
transcripts/audio references, provider-call logging + latency + cost + failure handling.
Framed as a memorial companion, NOT identity resurrection. No cloning / uploaded memories /
video avatars / personality ingestion in Phase 1.

## Platform adaptation (source docs specified Flutter/Postgres/Supabase)
Built on the supported stack while preserving PRD architecture:
- Frontend: Expo React Native (expo-router)
- Backend: FastAPI (async) — matches PRD
- DB: MongoDB (metadata, transcripts, provider_calls) instead of Postgres
- Storage: ObjectStore abstraction + LocalObjectStore filesystem adapter (S3-swappable)
- Auth: JWT email/password (bcrypt) instead of Supabase
- LLM: Claude Sonnet 4.6 via Emergent universal key (LLMProvider abstraction)
- STT/TTS: Sarvam AI (SpeechProvider abstraction), Hindi/Gujarati

## User personas
- Primary: a person seeking a gentle, voice-based companion for remembrance and reflection.

## Core requirements (static)
- Sign in → Home → New Conversation setup (language + preset voice) → Conversation (speak/type)
- STT → LLM → TTS orchestration; audio in object storage, references in DB
- If TTS fails, still deliver assistant text + "Retry voice"
- Consent, deletion, and internal metrics
- Swappable provider abstractions; provider_calls logging with latency + estimated cost

## Implemented (2026-06 — v1)- Backend: JWT auth, 4 seeded preset voices, conversations CRUD, text + audio turn endpoints,
  retry-voice, consent flow, delete-all-data, signed media route, internal metrics
  (p50/p95 latency, failure/retry rate, cost/conversation). provider_calls logged per STT/LLM/TTS.
- Providers: ClaudeProvider (Emergent), SarvamProvider (STT/TTS). Graceful degradation when
  Sarvam key absent (LLM text still delivered, tts_failed flag + retry).
- Frontend screens: splash, sign-in/up, home (list + empty state + FAB), setup (language + 4
  voices), conversation (staged status, transcript thread, audio playback, retry-voice), settings
  (consent toggle, metrics panel, delete data, sign out). Calm memorial sand/sage theme.
- Tests: 13 pytest passing. Full frontend flow verified by testing agent.

## Added (2026-06 — v2)
- Voice enabled: Sarvam key set; STT + TTS live for Hindi & Gujarati (verified).
- Voice previews on setup screen (GET /voices/{id}/preview, cached per voice+language).
- Gentle Prompts: localized starter chips on empty conversation (hi-IN/gu-IN) that send on tap.
- Save A Moment: bookmark assistant replies (POST /messages/{id}/bookmark, GET /bookmarks) +
  a Saved Moments screen (app/saved.tsx) reachable from the Home header.

## Known / pending
- SARVAM_API_KEY is empty → voice (STT/TTS) not active yet. Add it in backend/.env to enable.
- Cosmetic: RN-web `shadow*` deprecation warning (web only).

## Backlog (future phases — OUT of Phase 1 scope)
- P1: voice previews on setup screen (needs Sarvam key)
- P2: real-person voice cloning, uploaded memories, video avatars, personality ingestion
- P2: real S3 adapter swap-in; India-region storage; signed-URL hardening; rate limits
