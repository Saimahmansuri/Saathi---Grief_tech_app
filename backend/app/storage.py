"""Object storage abstraction. Local adapter (default) is S3-swappable.

Audio bytes live on the object store (filesystem here); MongoDB only keeps
references. Playback uses short-lived signed URLs served by /api/media/{token}.
"""
import os
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Protocol

import jwt
from fastapi import APIRouter, HTTPException
from starlette.responses import FileResponse

from app import config


class ObjectStore(Protocol):
    def put(self, key: str, data: bytes) -> None: ...
    def path(self, key: str) -> str: ...
    def delete(self, key: str) -> None: ...
    def exists(self, key: str) -> bool: ...


class LocalObjectStore:
    """Filesystem-backed store. Swap with an S3 adapter by matching this shape."""

    def __init__(self, root: str):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)

    def _full(self, key: str) -> Path:
        p = (self.root / key).resolve()
        if not str(p).startswith(str(self.root.resolve())):
            raise HTTPException(400, "Invalid object key")
        return p

    def put(self, key: str, data: bytes) -> None:
        p = self._full(key)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)

    def path(self, key: str) -> str:
        return str(self._full(key))

    def exists(self, key: str) -> bool:
        return self._full(key).exists()

    def delete(self, key: str) -> None:
        p = self._full(key)
        if p.exists():
            p.unlink()


store: ObjectStore = LocalObjectStore(config.STORAGE_DIR)


def signed_url(key: str, ttl: int = None) -> str:
    """Return a relative signed playback URL. Frontend prepends the backend base URL."""
    ttl = ttl or config.MEDIA_URL_TTL
    exp = datetime.now(timezone.utc) + timedelta(seconds=ttl)
    token = jwt.encode({"key": key, "exp": exp}, config.JWT_SECRET, algorithm=config.JWT_ALG)
    return f"/api/media/{token}"


# --- signed media serving router ---
media_router = APIRouter(prefix="/api")

_CONTENT_TYPES = {".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4",
                  ".webm": "audio/webm", ".ogg": "audio/ogg", ".aac": "audio/aac"}


@media_router.get("/media/{token}")
async def get_media(token: str):
    try:
        payload = jwt.decode(token, config.JWT_SECRET, algorithms=[config.JWT_ALG])
        key = payload["key"]
    except Exception:
        raise HTTPException(403, "Invalid or expired media link")
    if not store.exists(key):
        raise HTTPException(404, "Media not found")
    ext = os.path.splitext(key)[1].lower()
    return FileResponse(store.path(key), media_type=_CONTENT_TYPES.get(ext, "application/octet-stream"))
