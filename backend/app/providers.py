"""Swappable provider abstractions for LLM and Speech (STT/TTS).

Each provider raises ProviderError on failure so the orchestrator can degrade
gracefully (e.g. still deliver transcript text if TTS fails).
"""
import base64
from dataclasses import dataclass, field
from typing import Optional, Protocol

import httpx

from app import config


class ProviderError(Exception):
    def __init__(self, error_type: str, message: str, status_code: int = 502):
        super().__init__(message)
        self.error_type = error_type
        self.message = message
        self.status_code = status_code


@dataclass
class LLMResult:
    text: str
    input_chars: int = 0
    output_chars: int = 0
    provider_request_id: Optional[str] = None


@dataclass
class STTResult:
    transcript: str
    language_code: str
    provider_request_id: Optional[str] = None
    audio_seconds: float = 0.0


@dataclass
class TTSResult:
    audio: bytes
    ext: str
    content_type: str
    input_chars: int = 0
    provider_request_id: Optional[str] = None


# ----------------------- LLM -----------------------
class LLMProvider(Protocol):
    async def generate(self, system_prompt: str, history: list, user_text: str) -> LLMResult: ...


SYSTEM_PROMPT_TEMPLATE = (
    "You are a gentle, warm memorial companion in a grief-support app. "
    "You are NOT the deceased person and must never claim to be a specific real individual. "
    "You are a compassionate presence that helps the user remember, reflect and feel comforted. "
    "Speak softly and briefly (2-4 short sentences). Be caring, validating and never clinical. "
    "Respond ONLY in {language} using its native script. "
    "If the user is in distress, gently encourage reaching out to trusted people; do not give medical advice."
)


class ClaudeProvider:
    """Claude via Emergent universal key (emergentintegrations)."""

    def __init__(self, api_key: str, model: str):
        self.api_key = api_key
        self.model = model

    async def generate(self, system_prompt: str, history: list, user_text: str) -> LLMResult:
        if not self.api_key:
            raise ProviderError("llm_not_configured", "LLM key not configured")
        try:
            from emergentintegrations.llm.chat import LlmChat, UserMessage
        except Exception as e:
            raise ProviderError("llm_import_error", f"emergentintegrations unavailable: {e}")

        # Build a compact prompt containing recent history + the new turn.
        lines = []
        for m in history[-8:]:
            role = "User" if m.get("role") == "user" else "Companion"
            txt = (m.get("transcript") or m.get("text") or "").strip()
            if txt:
                lines.append(f"{role}: {txt}")
        context = "\n".join(lines)
        prompt = (f"Recent conversation:\n{context}\n\nUser: {user_text}\n\nRespond as the Companion."
                  if context else user_text)
        try:
            chat = LlmChat(api_key=self.api_key, session_id="grief-turn",
                           system_message=system_prompt).with_model("anthropic", self.model)
            resp = await chat.send_message(UserMessage(text=prompt))
        except Exception as e:
            raise ProviderError("llm_error", str(e))
        text = resp if isinstance(resp, str) else str(resp)
        return LLMResult(text=text.strip(), input_chars=len(prompt), output_chars=len(text))


# ----------------------- Speech (Sarvam) -----------------------
class SpeechProvider(Protocol):
    async def stt(self, audio: bytes, filename: str, content_type: str, language_code: str) -> STTResult: ...
    async def tts(self, text: str, language_code: str, speaker: str) -> TTSResult: ...


class SarvamProvider:
    BASE = "https://api.sarvam.ai"

    def __init__(self, api_key: str):
        self.api_key = api_key
        self.headers = {"api-subscription-key": api_key}

    async def stt(self, audio, filename, content_type, language_code) -> STTResult:
        if not self.api_key:
            raise ProviderError("stt_not_configured", "Sarvam API key not configured")
        files = {"file": (filename or "speech.wav", audio, content_type or "audio/wav")}
        data = {"model": config.STT_MODEL, "language_code": language_code, "mode": "transcribe"}
        try:
            async with httpx.AsyncClient(timeout=45.0) as c:
                r = await c.post(f"{self.BASE}/speech-to-text", headers=self.headers, files=files, data=data)
        except Exception as e:
            raise ProviderError("stt_network", str(e))
        if r.is_error:
            raise ProviderError("stt_error", f"{r.status_code}: {r.text[:200]}", r.status_code)
        body = r.json()
        # rough duration estimate for cost when provider omits it
        secs = round(len(audio) / 16000.0, 2)
        return STTResult(transcript=body.get("transcript", ""),
                         language_code=body.get("language_code", language_code),
                         provider_request_id=body.get("request_id"), audio_seconds=secs)

    async def tts(self, text, language_code, speaker) -> TTSResult:
        if not self.api_key:
            raise ProviderError("tts_not_configured", "Sarvam API key not configured")
        payload = {"text": text[:2500], "language_code": language_code, "speaker": speaker,
                   "model": config.TTS_MODEL, "output_audio_codec": "mp3", "speech_sample_rate": "24000"}
        try:
            async with httpx.AsyncClient(timeout=45.0) as c:
                r = await c.post(f"{self.BASE}/text-to-speech", headers=self.headers, json=payload)
        except Exception as e:
            raise ProviderError("tts_network", str(e))
        if r.is_error:
            raise ProviderError("tts_error", f"{r.status_code}: {r.text[:200]}", r.status_code)
        body = r.json()
        audios = body.get("audios") or []
        if not audios:
            raise ProviderError("tts_empty", "No audio returned")
        audio = base64.b64decode(audios[0])
        return TTSResult(audio=audio, ext=".mp3", content_type="audio/mpeg",
                         input_chars=len(text), provider_request_id=body.get("request_id"))


# ----------------------- factories -----------------------
def get_llm() -> LLMProvider:
    return ClaudeProvider(config.EMERGENT_LLM_KEY, config.LLM_MODEL)


def get_speech() -> SpeechProvider:
    return SarvamProvider(config.SARVAM_API_KEY)
