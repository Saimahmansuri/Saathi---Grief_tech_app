"""Turn orchestration: STT -> LLM -> TTS with per-call logging, timing & cost."""
import time
import uuid
from datetime import datetime, timezone

from app import config
from app.db import db
from app.providers import (get_llm, get_speech, ProviderError, SYSTEM_PROMPT_TEMPLATE)
from app.storage import store, signed_url


def _now_iso():
    return datetime.now(timezone.utc).isoformat()


async def log_provider_call(request_id, conversation_id, message_id, user_id, provider,
                            operation, language, voice_id, started, ended, status_code,
                            provider_request_id=None, input_chars=0, output_chars=0,
                            audio_seconds=0.0, estimated_cost=0.0, error_type=None, retry_count=0):
    duration_ms = int((ended - started) * 1000)
    await db.provider_calls.insert_one({
        "id": str(uuid.uuid4()), "request_id": request_id, "conversation_id": conversation_id,
        "message_id": message_id, "user_id": user_id, "provider": provider, "operation": operation,
        "language": language, "voice_id": voice_id, "started_at": _now_iso(), "ended_at": _now_iso(),
        "duration_ms": duration_ms, "status_code": status_code, "provider_request_id": provider_request_id,
        "input_chars": input_chars, "output_chars": output_chars, "audio_seconds": audio_seconds,
        "retry_count": retry_count, "estimated_cost": round(estimated_cost, 6), "error_type": error_type,
        "created_at": _now_iso(),
    })
    return duration_ms


async def _store_audio(key, data):
    store.put(key, data)


async def run_tts(conversation, assistant_msg, request_id, user_id):
    """Generate + store assistant TTS audio. Returns (audio_url, timing_ms) or raises ProviderError."""
    speech = get_speech()
    language = conversation["language"]
    voice = await db.voices.find_one({"id": conversation["voice_id"]}, {"_id": 0})
    speaker = (voice or {}).get("speaker", "amit")
    started = time.perf_counter()
    try:
        res = await speech.tts(assistant_msg["text"], language, speaker)
    except ProviderError as e:
        await log_provider_call(request_id, conversation["id"], assistant_msg["id"], user_id,
                                config.SPEECH_PROVIDER, "tts", language, conversation["voice_id"],
                                started, time.perf_counter(), e.status_code, error_type=e.error_type)
        raise
    ended = time.perf_counter()
    key = f"tts_outputs/{conversation['id']}/{assistant_msg['id']}{res.ext}"
    await _store_audio(key, res.audio)
    await db.audio_assets.insert_one({
        "id": str(uuid.uuid4()), "message_id": assistant_msg["id"], "conversation_id": conversation["id"],
        "user_id": user_id, "kind": "tts", "storage_key": key, "content_type": res.content_type,
        "bytes": len(res.audio), "created_at": _now_iso(),
    })
    cost = res.input_chars * config.SARVAM_TTS_PER_CHAR_USD
    ms = await log_provider_call(request_id, conversation["id"], assistant_msg["id"], user_id,
                                 config.SPEECH_PROVIDER, "tts", language, conversation["voice_id"],
                                 started, ended, 200, provider_request_id=res.provider_request_id,
                                 input_chars=res.input_chars, estimated_cost=cost)
    await db.messages.update_one({"id": assistant_msg["id"]}, {"$set": {"audio_key": key, "tts_failed": False}})
    return signed_url(key), ms


async def process_turn(user, conversation, input_type, user_text=None,
                       audio_bytes=None, audio_filename=None, audio_ct=None):
    request_id = str(uuid.uuid4())
    uid = user["id"]
    conv_id = conversation["id"]
    language = conversation["language"]
    voice_id = conversation["voice_id"]
    timing = {}
    fallback = {"stt_failed": False, "llm_failed": False, "tts_failed": False}

    # 1) user message record
    user_msg_id = str(uuid.uuid4())
    user_msg = {"id": user_msg_id, "conversation_id": conv_id, "user_id": uid, "role": "user",
                "input_type": input_type, "text": user_text or "", "transcript": user_text or "",
                "language": language, "request_id": request_id, "audio_key": None,
                "created_at": _now_iso()}

    # 2) audio input -> store raw + STT
    if input_type == "audio":
        raw_key = f"user_uploads/{uid}/{conv_id}/{user_msg_id}.wav"
        await _store_audio(raw_key, audio_bytes)
        user_msg["audio_key"] = raw_key
        await db.audio_assets.insert_one({
            "id": str(uuid.uuid4()), "message_id": user_msg_id, "conversation_id": conv_id,
            "user_id": uid, "kind": "user", "storage_key": raw_key,
            "content_type": audio_ct or "audio/wav", "bytes": len(audio_bytes), "created_at": _now_iso()})
        speech = get_speech()
        started = time.perf_counter()
        try:
            stt = await speech.stt(audio_bytes, audio_filename, audio_ct, language)
            ended = time.perf_counter()
            timing["stt_ms"] = await log_provider_call(
                request_id, conv_id, user_msg_id, uid, config.SPEECH_PROVIDER, "stt", language, voice_id,
                started, ended, 200, provider_request_id=stt.provider_request_id,
                output_chars=len(stt.transcript), audio_seconds=stt.audio_seconds,
                estimated_cost=stt.audio_seconds * config.SARVAM_STT_PER_SEC_USD)
            user_text = stt.transcript.strip()
            user_msg["transcript"] = user_text
        except ProviderError as e:
            await log_provider_call(request_id, conv_id, user_msg_id, uid, config.SPEECH_PROVIDER, "stt",
                                    language, voice_id, started, time.perf_counter(), e.status_code,
                                    error_type=e.error_type)
            fallback["stt_failed"] = True
            await db.messages.insert_one(user_msg)
            return {"request_id": request_id, "error": e.error_type,
                    "message": "Could not transcribe audio. Please retry or type instead.",
                    "fallback": fallback, "user_transcript": ""}

    await db.messages.insert_one(user_msg)

    # 3) LLM
    history = await db.messages.find(
        {"conversation_id": conv_id, "id": {"$ne": user_msg_id}}, {"_id": 0}
    ).sort("created_at", 1).to_list(50)
    llm = get_llm()
    sys_prompt = SYSTEM_PROMPT_TEMPLATE.format(language=config.LANGUAGE_NAMES.get(language, "Hindi"))
    started = time.perf_counter()
    try:
        result = await llm.generate(sys_prompt, history, user_text)
        ended = time.perf_counter()
        cost = (result.input_chars / 4 / 1000 * config.LLM_INPUT_PER_1K_USD
                + result.output_chars / 4 / 1000 * config.LLM_OUTPUT_PER_1K_USD)
        timing["llm_ms"] = await log_provider_call(
            request_id, conv_id, user_msg_id, uid, config.LLM_PROVIDER, "llm", language, voice_id,
            started, ended, 200, provider_request_id=result.provider_request_id,
            input_chars=result.input_chars, output_chars=result.output_chars, estimated_cost=cost)
        assistant_text = result.text
    except ProviderError as e:
        await log_provider_call(request_id, conv_id, user_msg_id, uid, config.LLM_PROVIDER, "llm",
                                language, voice_id, started, time.perf_counter(), e.status_code,
                                error_type=e.error_type)
        fallback["llm_failed"] = True
        return {"request_id": request_id, "error": e.error_type, "user_transcript": user_msg["transcript"],
                "message": "The companion could not respond right now. Please retry.", "fallback": fallback}

    assistant_id = str(uuid.uuid4())
    assistant_msg = {"id": assistant_id, "conversation_id": conv_id, "user_id": uid, "role": "assistant",
                     "input_type": "text", "text": assistant_text, "transcript": assistant_text,
                     "language": language, "request_id": request_id, "audio_key": None,
                     "tts_failed": False, "created_at": _now_iso()}
    await db.messages.insert_one(assistant_msg)

    # 4) TTS (graceful degradation)
    audio_url = None
    try:
        audio_url, timing["tts_ms"] = await run_tts(conversation, assistant_msg, request_id, uid)
    except ProviderError:
        fallback["tts_failed"] = True
        await db.messages.update_one({"id": assistant_id}, {"$set": {"tts_failed": True}})

    timing["total_ms"] = sum(v for k, v in timing.items() if k.endswith("_ms"))
    await db.conversations.update_one({"id": conv_id}, {"$set": {"updated_at": _now_iso(),
                                      "last_message": assistant_text[:120]}})

    return {
        "request_id": request_id, "message_id": assistant_id,
        "user_transcript": user_msg["transcript"], "assistant_text": assistant_text,
        "audio_asset_url": audio_url, "voice_id": voice_id, "language": language,
        "timing": timing, "fallback": fallback,
    }
