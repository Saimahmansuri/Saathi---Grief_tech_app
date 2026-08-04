"""Central configuration loaded from environment."""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

# --- Auth ---
JWT_SECRET = os.environ.get("JWT_SECRET", "dev-insecure-secret-change-me")
JWT_ALG = "HS256"
TOKEN_DAYS = int(os.environ.get("ACCESS_TOKEN_DAYS", "30"))

# --- LLM ---
EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY", "")
LLM_PROVIDER = os.environ.get("LLM_PROVIDER", "claude")  # swappable
LLM_MODEL = os.environ.get("LLM_MODEL", "claude-sonnet-4-6")

# --- Speech (Sarvam) ---
SARVAM_API_KEY = os.environ.get("SARVAM_API_KEY", "")
SPEECH_PROVIDER = os.environ.get("SPEECH_PROVIDER", "sarvam")  # swappable
TTS_MODEL = os.environ.get("TTS_MODEL", "bulbul:v3")
STT_MODEL = os.environ.get("STT_MODEL", "saaras:v3")

# --- Object storage (local adapter, S3-swappable) ---
STORAGE_PROVIDER = os.environ.get("STORAGE_PROVIDER", "local")
STORAGE_DIR = os.environ.get("STORAGE_DIR", str(BASE_DIR / "storage_data"))
MEDIA_URL_TTL = int(os.environ.get("MEDIA_URL_TTL", "600"))  # seconds

# --- Cost estimation constants (approximate, USD) ---
INR_TO_USD = 1 / 83.0
SARVAM_TTS_PER_CHAR_USD = (30 / 10000) * INR_TO_USD   # bulbul v3: ₹30 / 10K chars
SARVAM_STT_PER_SEC_USD = (30 / 3600) * INR_TO_USD     # ₹30 / hour
LLM_INPUT_PER_1K_USD = 0.003
LLM_OUTPUT_PER_1K_USD = 0.015

# Language display names for prompting
LANGUAGE_NAMES = {"hi-IN": "Hindi", "gu-IN": "Gujarati"}
CONSENT_POLICY_VERSION = "2025-06-01-v1"
