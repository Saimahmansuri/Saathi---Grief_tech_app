"""Seed preset voice catalog (4 voices, Hindi + Gujarati)."""
PRESET_VOICES = [
    {"id": "voice-priya", "name": "Priya", "speaker": "priya", "gender": "female",
     "description": "Warm, gentle and reassuring", "languages": ["hi-IN", "gu-IN"],
     "provider": "sarvam", "active": True, "accent": "#8FA68E", "order": 1},
    {"id": "voice-amit", "name": "Amit", "speaker": "amit", "gender": "male",
     "description": "Calm, steady and grounding", "languages": ["hi-IN", "gu-IN"],
     "provider": "sarvam", "active": True, "accent": "#B08968", "order": 2},
    {"id": "voice-neha", "name": "Neha", "speaker": "neha", "gender": "female",
     "description": "Soft, soothing and tender", "languages": ["hi-IN", "gu-IN"],
     "provider": "sarvam", "active": True, "accent": "#9C7CA5", "order": 3},
    {"id": "voice-dev", "name": "Dev", "speaker": "dev", "gender": "male",
     "description": "Kind, thoughtful and warm", "languages": ["hi-IN", "gu-IN"],
     "provider": "sarvam", "active": True, "accent": "#6B8F9C", "order": 4},
]


async def seed_voices(db):
    for v in PRESET_VOICES:
        await db.voices.update_one({"id": v["id"]}, {"$set": v}, upsert=True)
