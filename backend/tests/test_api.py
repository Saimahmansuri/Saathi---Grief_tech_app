"""Basic API tests against the running backend (supervisor on :8001)."""
import uuid
import requests

BASE = "http://localhost:8001/api"


def _signup():
    email = f"user_{uuid.uuid4().hex[:8]}@test.com"
    r = requests.post(f"{BASE}/auth/signup", json={"email": email, "password": "secret123"})
    assert r.status_code == 200, r.text
    return r.json()["access_token"], email


def test_signup_and_me():
    token, email = _signup()
    r = requests.get(f"{BASE}/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200
    assert r.json()["email"] == email


def test_me_requires_auth():
    assert requests.get(f"{BASE}/me").status_code in (401, 403)


def test_duplicate_signup_conflicts():
    token, email = _signup()
    r = requests.post(f"{BASE}/auth/signup", json={"email": email, "password": "secret123"})
    assert r.status_code == 409


def test_voices_seeded():
    token, _ = _signup()
    r = requests.get(f"{BASE}/voices", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200
    assert len(r.json()["voices"]) == 4


def test_conversation_lifecycle_and_text_turn():
    token, _ = _signup()
    h = {"Authorization": f"Bearer {token}"}
    r = requests.post(f"{BASE}/conversations", json={"language": "hi-IN", "voice_id": "voice-priya"}, headers=h)
    assert r.status_code == 200, r.text
    cid = r.json()["id"]

    r = requests.post(f"{BASE}/conversations/{cid}/message-text",
                      json={"user_text": "Namaste"}, headers=h)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body.get("assistant_text")  # LLM produced a reply
    assert "fallback" in body and "timing" in body

    r = requests.get(f"{BASE}/conversations/{cid}", headers=h)
    assert len(r.json()["messages"]) >= 2

    r = requests.delete(f"{BASE}/conversations/{cid}", headers=h)
    assert r.status_code == 200 and r.json()["deleted"]


def test_consent_flow():
    token, _ = _signup()
    h = {"Authorization": f"Bearer {token}"}
    r = requests.post(f"{BASE}/consents", json={"policy_version": "2025-06-01-v1", "accepted": True}, headers=h)
    assert r.status_code == 200
    r = requests.get(f"{BASE}/consents/current", headers=h)
    assert r.json()["consent"]["accepted"] is True


def test_metrics_summary():
    token, _ = _signup()
    h = {"Authorization": f"Bearer {token}"}
    r = requests.get(f"{BASE}/internal/metrics-summary", headers=h)
    assert r.status_code == 200
    assert "latency" in r.json()
