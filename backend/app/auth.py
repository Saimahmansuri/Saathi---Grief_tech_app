"""JWT email/password authentication (self-contained)."""
from datetime import datetime, timezone, timedelta

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from app import config
from app.db import db

_bearer = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8")[:72], bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8")[:72], hashed.encode("utf-8"))
    except Exception:
        return False


def create_token(user_id: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {"sub": user_id, "iat": now, "exp": now + timedelta(days=config.TOKEN_DAYS)}
    return jwt.encode(payload, config.JWT_SECRET, algorithm=config.JWT_ALG)


async def current_user(cred: HTTPAuthorizationCredentials = Depends(_bearer)) -> dict:
    err = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired token",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if cred is None or not cred.credentials:
        raise err
    try:
        payload = jwt.decode(
            cred.credentials, config.JWT_SECRET, algorithms=[config.JWT_ALG],
            options={"require": ["sub", "exp", "iat"]},
        )
        user_id = payload["sub"]
    except Exception:
        raise err
    user = await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0})
    if not user:
        raise err
    return user
