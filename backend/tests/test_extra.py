"""Extra tests: graceful audio/TTS failures, media auth, delete-all, provider metrics."""
import io
import uuid
import requests

BASE = "http://localhost:8001/api"


def _signup():
    email = f"user_{uuid.uuid4().hex[:8]}@test.com"
    r = requests.post(f"{BASE}/auth/signup", json={"email": email, "password": "secret123"})
    assert r.status_code == 200, r.text
    return r.json()["access_token"], email


def _auth():
    tok, email = _signup()
    return {"Authorization": f"Bearer {tok}"}, email


def test_bad_signin_401():
    r = requests.post(f"{BASE}/auth/signin", json={"email": "nobody@x.com", "password": "wrongpass"})
    assert r.status_code == 401


def test_app_config_shape():
    h, _ = _auth()
    r = requests.get(f"{BASE}/app-config", headers=h)
    assert r.status_code == 200
    d = r.json()
    assert d["llm_configured"] is True
    # Sarvam intentionally not configured for this run
    assert d["speech_configured"] is False
    codes = [l["code"] for l in d["languages"]]
    assert "hi-IN" in codes and "gu-IN" in codes


def test_media_invalid_token_403():
    r = requests.get(f"{BASE}/media/definitely-not-a-real-token", allow_redirects=False)
    assert r.status_code == 403


# ----------- Gujarati text turn -----------
def test_text_turn_gujarati_and_metrics():
    h, _ = _auth()
    voices = requests.get(f"{BASE}/voices", headers=h).json()["voices"]
    assert len(voices) == 4
    vid = voices[0]["id"]
    r = requests.post(f"{BASE}/conversations", json={"language": "gu-IN", "voice_id": vid}, headers=h)
    assert r.status_code == 200, r.text
    cid = r.json()["id"]

    r = requests.post(f"{BASE}/conversations/{cid}/message-text",
                      json={"user_text": "કેમ છો"}, headers=h)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body.get("assistant_text"), "LLM must return assistant_text even w/o Sarvam"
    # tts should have failed gracefully (Sarvam key missing) → fallback set
    fb = body.get("fallback") or {}
    assert fb.get("tts_failed") is True, f"expected tts_failed:true, got {fb}"
    assistant_mid = body.get("message_id")
    assert assistant_mid

    # Retry-voice should return handled failure (502) not 500
    r2 = requests.post(f"{BASE}/messages/{assistant_mid}/retry-voice", headers=h)
    assert r2.status_code == 502, f"retry-voice must be handled 502, got {r2.status_code}: {r2.text}"

    # Metrics + provider calls populated (llm entry exists)
    m = requests.get(f"{BASE}/internal/metrics-summary", headers=h).json()
    assert m["latency"]["llm"]["count"] >= 1
    p = requests.get(f"{BASE}/internal/provider-calls", headers=h).json()
    ops = {c["operation"] for c in p["provider_calls"]}
    assert "llm" in ops


# ----------- Audio message graceful failure -----------
def test_audio_message_graceful_no_500():
    h, _ = _auth()
    r = requests.post(f"{BASE}/conversations", json={"language": "hi-IN", "voice_id": "voice-priya"}, headers=h)
    cid = r.json()["id"]
    fake_wav = b"RIFF" + b"\x00" * 200
    files = {"file": ("clip.wav", io.BytesIO(fake_wav), "audio/wav")}
    r = requests.post(f"{BASE}/conversations/{cid}/message-audio", files=files, headers=h)
    # Must NOT be a 500. Graceful handling can be 200 (with stt_failed) or 4xx
    assert r.status_code != 500, r.text
    if r.status_code == 200:
        body = r.json()
        fb = body.get("fallback") or {}
        # either stt failed or the whole turn returned a graceful error object
        assert fb.get("stt_failed") is True or body.get("error") or body.get("assistant_text")


# ----------- Delete all data -----------
def test_delete_all_data():
    h, _ = _auth()
    r = requests.post(f"{BASE}/conversations", json={"language": "hi-IN", "voice_id": "voice-priya"}, headers=h)
    assert r.status_code == 200
    r = requests.delete(f"{BASE}/me/data", headers=h)
    assert r.status_code == 200
    r = requests.get(f"{BASE}/conversations", headers=h)
    assert r.json()["conversations"] == []
