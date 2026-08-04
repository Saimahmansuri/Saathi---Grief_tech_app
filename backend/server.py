from pathlib import Path
import logging

from dotenv import load_dotenv
load_dotenv(Path(__file__).parent / ".env")

from fastapi import FastAPI
from starlette.middleware.cors import CORSMiddleware

from app.db import db, client
from app.routers import router as api_router
from app.storage import media_router
from app.seed import seed_voices

logging.basicConfig(level=logging.INFO,
                    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger("griefapp")

app = FastAPI(title="Grief-Tech Voice Companion API")

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)
app.include_router(media_router)


@app.get("/api/")
async def root():
    return {"status": "ok", "service": "grief-tech-voice-companion"}


@app.on_event("startup")
async def on_startup():
    await db.users.create_index("email", unique=True)
    await db.conversations.create_index("user_id")
    await db.messages.create_index("conversation_id")
    await db.provider_calls.create_index("user_id")
    await seed_voices(db)
    logger.info("Startup complete: voices seeded, indexes ensured.")


@app.on_event("shutdown")
async def on_shutdown():
    client.close()
