"""All API endpoints under /api."""
import uuid
import statistics
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form

from app import config
from app.db import db
from app.auth import (hash_password, verify_password, create_token, current_user)
from app.models import (SignUpIn, SignInIn, CreateConversationIn, TextMessageIn, ConsentIn, ReportIssueIn)
from app.orchestrator import process_turn, run_tts
from app.providers import get_speech
from app.storage import store, signed_url

router = APIRouter(prefix="/api")


def _now():
    return datetime.now(timezone.utc).isoformat()


# ----------------- Auth & profile -----------------
@router.post("/auth/signup")
async def signup(data: SignUpIn):
    email = data.email.strip().lower()
    if await db.users.find_one({"email": email}):
        raise HTTPException(409, "Email is already registered")
    uid = str(uuid.uuid4())
    await db.users.insert_one({"id": uid, "email": email,
                               "password_hash": hash_password(data.password), "created_at": _now()})
    return {"access_token": create_token(uid), "token_type": "bearer",
            "user": {"id": uid, "email": email}}


@router.post("/auth/signin")
@router.post("/auth/session")
async def signin(data: SignInIn):
    email = data.email.strip().lower()
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(data.password, user["password_hash"]):
        raise HTTPException(401, "Incorrect email or password")
    return {"access_token": create_token(user["id"]), "token_type": "bearer",
            "user": {"id": user["id"], "email": user["email"]}}


@router.get("/me")
async def me(user: dict = Depends(current_user)):
    return user


# ----------------- Voices & config -----------------
@router.get("/voices")
async def list_voices(user: dict = Depends(current_user)):
    voices = await db.voices.find({"active": True}, {"_id": 0}).sort("order", 1).to_list(20)
    return {"voices": voices}


@router.get("/app-config")
async def app_config(user: dict = Depends(current_user)):
    return {"languages": [{"code": "hi-IN", "name": "Hindi", "native": "हिंदी"},
                          {"code": "gu-IN", "name": "Gujarati", "native": "ગુજરાતી"}],
            "consent_policy_version": config.CONSENT_POLICY_VERSION,
            "llm_configured": bool(config.EMERGENT_LLM_KEY),
            "speech_configured": bool(config.SARVAM_API_KEY)}


PREVIEW_LINES = {
    "hi-IN": "नमस्ते, मैं यहाँ आपके साथ हूँ। जब भी आप तैयार हों, हम बात कर सकते हैं।",
    "gu-IN": "નમસ્તે, હું અહીં તમારી સાથે છું. તમે તૈયાર હો ત્યારે આપણે વાત કરી શકીએ.",
}


@router.get("/voices/{voice_id}/preview")
async def voice_preview(voice_id: str, language: str = "hi-IN", user: dict = Depends(current_user)):
    if language not in PREVIEW_LINES:
        raise HTTPException(400, "Unsupported language")
    voice = await db.voices.find_one({"id": voice_id, "active": True}, {"_id": 0})
    if not voice:
        raise HTTPException(404, "Voice not found")
    key = f"previews/{voice_id}/{language}.mp3"
    if not store.exists(key):
        if not config.SARVAM_API_KEY:
            raise HTTPException(503, "Voice previews unavailable (speech not configured)")
        speech = get_speech()
        try:
            res = await speech.tts(PREVIEW_LINES[language], language, voice["speaker"])
        except Exception as e:
            raise HTTPException(502, f"Preview generation failed: {e}")
        store.put(key, res.audio)
    return {"audio_asset_url": signed_url(key), "voice_id": voice_id, "language": language}


# ----------------- Conversations -----------------
@router.post("/conversations")
async def create_conversation(data: CreateConversationIn, user: dict = Depends(current_user)):
    voice = await db.voices.find_one({"id": data.voice_id, "active": True}, {"_id": 0})
    if not voice:
        raise HTTPException(404, "Voice not found")
    cid = str(uuid.uuid4())
    doc = {"id": cid, "user_id": user["id"], "language": data.language, "voice_id": data.voice_id,
           "voice_name": voice["name"], "title": data.title or f"Conversation with {voice['name']}",
           "status": "active", "last_message": None, "created_at": _now(), "updated_at": _now()}
    await db.conversations.insert_one(doc)
    doc.pop("_id", None)
    return doc


@router.get("/conversations")
async def list_conversations(user: dict = Depends(current_user)):
    convs = await db.conversations.find(
        {"user_id": user["id"], "status": {"$ne": "deleted"}}, {"_id": 0}
    ).sort("updated_at", -1).to_list(200)
    return {"conversations": convs}


@router.get("/conversations/{cid}")
async def get_conversation(cid: str, user: dict = Depends(current_user)):
    conv = await db.conversations.find_one({"id": cid, "user_id": user["id"]}, {"_id": 0})
    if not conv or conv.get("status") == "deleted":
        raise HTTPException(404, "Conversation not found")
    msgs = await db.messages.find({"conversation_id": cid}, {"_id": 0}).sort("created_at", 1).to_list(500)
    for m in msgs:
        if m.get("audio_key") and m.get("role") == "assistant":
            m["audio_asset_url"] = signed_url(m["audio_key"])
    return {"conversation": conv, "messages": msgs}


@router.delete("/conversations/{cid}")
async def delete_conversation(cid: str, user: dict = Depends(current_user)):
    conv = await db.conversations.find_one({"id": cid, "user_id": user["id"]})
    if not conv:
        raise HTTPException(404, "Conversation not found")
    assets = await db.audio_assets.find({"conversation_id": cid}, {"_id": 0}).to_list(1000)
    for a in assets:
        try:
            store.delete(a["storage_key"])
        except Exception:
            pass
    await db.audio_assets.delete_many({"conversation_id": cid})
    await db.conversations.update_one({"id": cid}, {"$set": {"status": "deleted", "updated_at": _now()}})
    return {"deleted": True, "id": cid}


# ----------------- Messaging -----------------
@router.post("/conversations/{cid}/message-text")
async def message_text(cid: str, data: TextMessageIn, user: dict = Depends(current_user)):
    conv = await db.conversations.find_one({"id": cid, "user_id": user["id"]}, {"_id": 0})
    if not conv or conv.get("status") == "deleted":
        raise HTTPException(404, "Conversation not found")
    return await process_turn(user, conv, "text", user_text=data.user_text)


@router.post("/conversations/{cid}/message-audio")
async def message_audio(cid: str, file: UploadFile = File(...),
                        client_timestamp: str = Form(None), user: dict = Depends(current_user)):
    conv = await db.conversations.find_one({"id": cid, "user_id": user["id"]}, {"_id": 0})
    if not conv or conv.get("status") == "deleted":
        raise HTTPException(404, "Conversation not found")
    audio = await file.read()
    if not audio:
        raise HTTPException(400, "Empty audio")
    if len(audio) > 15 * 1024 * 1024:
        raise HTTPException(413, "Audio too large")
    return await process_turn(user, conv, "audio", audio_bytes=audio,
                              audio_filename=file.filename, audio_ct=file.content_type)


@router.get("/messages/{mid}/audio")
async def message_audio_url(mid: str, user: dict = Depends(current_user)):
    msg = await db.messages.find_one({"id": mid, "user_id": user["id"]}, {"_id": 0})
    if not msg or not msg.get("audio_key"):
        raise HTTPException(404, "Audio not available")
    return {"url": signed_url(msg["audio_key"]), "content_type": "audio/mpeg"}


@router.post("/messages/{mid}/retry-voice")
async def retry_voice(mid: str, user: dict = Depends(current_user)):
    msg = await db.messages.find_one({"id": mid, "user_id": user["id"], "role": "assistant"}, {"_id": 0})
    if not msg:
        raise HTTPException(404, "Message not found")
    conv = await db.conversations.find_one({"id": msg["conversation_id"]}, {"_id": 0})
    try:
        url, ms = await run_tts(conv, msg, msg.get("request_id", str(uuid.uuid4())), user["id"])
    except Exception as e:
        raise HTTPException(502, f"Voice generation failed: {e}")
    return {"audio_asset_url": url, "timing": {"tts_ms": ms}, "message_id": mid}


# ----------------- Consent & safety -----------------
@router.post("/messages/{mid}/bookmark")
async def toggle_bookmark(mid: str, user: dict = Depends(current_user)):
    msg = await db.messages.find_one({"id": mid, "user_id": user["id"], "role": "assistant"}, {"_id": 0})
    if not msg:
        raise HTTPException(404, "Message not found")
    saved = not bool(msg.get("bookmarked"))
    await db.messages.update_one({"id": mid}, {"$set": {"bookmarked": saved,
                                 "bookmarked_at": _now() if saved else None}})
    return {"message_id": mid, "bookmarked": saved}


@router.get("/bookmarks")
async def list_bookmarks(user: dict = Depends(current_user)):
    msgs = await db.messages.find(
        {"user_id": user["id"], "role": "assistant", "bookmarked": True}, {"_id": 0}
    ).sort("bookmarked_at", -1).to_list(200)
    conv_ids = list({m["conversation_id"] for m in msgs})
    convs = {c["id"]: c async for c in db.conversations.find({"id": {"$in": conv_ids}}, {"_id": 0})}
    out = []
    for m in msgs:
        conv = convs.get(m["conversation_id"], {})
        if conv.get("status") == "deleted":
            continue
        out.append({
            "message_id": m["id"], "text": m.get("text"), "language": m.get("language"),
            "conversation_id": m["conversation_id"], "conversation_title": conv.get("title"),
            "bookmarked_at": m.get("bookmarked_at"),
            "audio_asset_url": signed_url(m["audio_key"]) if m.get("audio_key") else None,
        })
    return {"bookmarks": out}


@router.post("/consents")
async def create_consent(data: ConsentIn, user: dict = Depends(current_user)):
    doc = {"id": str(uuid.uuid4()), "user_id": user["id"], "policy_version": data.policy_version,
           "accepted": data.accepted, "created_at": _now()}
    await db.consents.insert_one(doc)
    doc.pop("_id", None)
    return doc


@router.get("/consents/current")
async def current_consent(user: dict = Depends(current_user)):
    c = await db.consents.find_one({"user_id": user["id"]}, {"_id": 0}, sort=[("created_at", -1)])
    return {"consent": c, "required_version": config.CONSENT_POLICY_VERSION}


@router.post("/report-issue")
async def report_issue(data: ReportIssueIn, user: dict = Depends(current_user)):
    doc = {"id": str(uuid.uuid4()), "user_id": user["id"], "message": data.message,
           "conversation_id": data.conversation_id, "created_at": _now()}
    await db.reports.insert_one(doc)
    return {"reported": True, "id": doc["id"]}


@router.delete("/me/data")
async def delete_all_data(user: dict = Depends(current_user)):
    """Delete all conversations, messages and audio for the user."""
    assets = await db.audio_assets.find({"user_id": user["id"]}, {"_id": 0}).to_list(5000)
    for a in assets:
        try:
            store.delete(a["storage_key"])
        except Exception:
            pass
    await db.audio_assets.delete_many({"user_id": user["id"]})
    await db.messages.delete_many({"user_id": user["id"]})
    await db.conversations.update_many({"user_id": user["id"]}, {"$set": {"status": "deleted"}})
    return {"deleted": True}


# ----------------- Internal metrics -----------------
def _pctile(values, p):
    if not values:
        return 0
    values = sorted(values)
    k = int(round((p / 100.0) * (len(values) - 1)))
    return values[k]


@router.get("/internal/metrics-summary")
async def metrics_summary(user: dict = Depends(current_user)):
    calls = await db.provider_calls.find({"user_id": user["id"]}, {"_id": 0}).to_list(5000)
    ops = {}
    for op in ["stt", "llm", "tts"]:
        durs = [c["duration_ms"] for c in calls if c["operation"] == op and c["error_type"] is None]
        ops[op] = {"count": len(durs), "p50_ms": _pctile(durs, 50), "p95_ms": _pctile(durs, 95)}
    total = len(calls)
    failures = len([c for c in calls if c["error_type"]])
    retries = sum(c.get("retry_count", 0) for c in calls)
    total_cost = sum(c.get("estimated_cost", 0) for c in calls)
    conv_count = await db.conversations.count_documents({"user_id": user["id"], "status": {"$ne": "deleted"}})
    return {"latency": ops, "total_calls": total,
            "failure_rate": round(failures / total, 3) if total else 0,
            "retry_rate": round(retries / total, 3) if total else 0,
            "total_estimated_cost_usd": round(total_cost, 4),
            "cost_per_conversation_usd": round(total_cost / conv_count, 4) if conv_count else 0,
            "conversations": conv_count}


@router.get("/internal/provider-calls")
async def provider_calls(limit: int = 100, user: dict = Depends(current_user)):
    calls = await db.provider_calls.find({"user_id": user["id"]}, {"_id": 0}).sort(
        "created_at", -1).to_list(min(limit, 500))
    return {"provider_calls": calls}
