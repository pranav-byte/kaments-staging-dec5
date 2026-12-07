"""Email/password accounts and revocable sessions for the existing Kaments API."""

import hashlib
import hmac
import logging
import os
import secrets
import time
import uuid
from datetime import datetime, timedelta, timezone

import requests
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, EmailStr, Field
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
from starlette.concurrency import run_in_threadpool

auth_router = APIRouter(prefix="/api/auth")
SESSION_AGE = timedelta(days=7)
SIGNUP_CODE_MINUTES = 10
SIGNUP_CODE_ATTEMPTS = 5
logger = logging.getLogger(__name__)


class Credentials(BaseModel):
    email: EmailStr = Field(max_length=254)
    password: str = Field(min_length=1, max_length=128)


class Registration(Credentials):
    password: str = Field(min_length=10, max_length=128)
    first_name: str = Field(default="", max_length=80)
    last_name: str = Field(default="", max_length=80)
    challenge: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")
    code: str = Field(pattern=r"^[0-9]{6}$")


class SignupCodeRequest(BaseModel):
    email: EmailStr = Field(max_length=254)


def utcnow():
    return datetime.now(timezone.utc)


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def password_hash(password, salt=None):
    salt = salt or secrets.token_bytes(16)
    key = hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=64 * 1024 * 1024)
    return f"{salt.hex()}:{key.hex()}"


def password_matches(password, stored):
    salt, _ = stored.split(":", 1)
    return hmac.compare_digest(password_hash(password, bytes.fromhex(salt)), stored)


DUMMY_HASH = password_hash(secrets.token_urlsafe(32))


def admin_emails():
    return {value.strip().casefold() for value in os.getenv("ADMIN_EMAIL", "").split(",") if value.strip()}


async def init_auth(app, db):
    app.state.auth_db = db
    await db.auth_accounts.create_index("user_id", unique=True)
    await db.auth_sessions.create_index("expires_at", expireAfterSeconds=0)
    await db.auth_attempts.create_index("expires_at", expireAfterSeconds=0)
    await db.auth_signup_codes.create_index("expires_at", expireAfterSeconds=0)
    password = os.getenv("ADMIN_INITIAL_PASSWORD")
    emails = admin_emails()
    if not password:
        return
    if len(emails) != 1 or not 10 <= len(password) <= 128:
        raise RuntimeError("Admin setup requires one ADMIN_EMAIL and a 10–128 character ADMIN_INITIAL_PASSWORD.")
    email = next(iter(emails))
    if not await db.auth_accounts.find_one({"_id": email}):
        hashed = await run_in_threadpool(password_hash, password)
        await db.auth_accounts.update_one({"_id": email}, {"$setOnInsert": {
            "user_id": uuid.uuid4().hex, "password": hashed, "initial_admin": True, "display_name": "",
        }}, upsert=True)


async def rate_limit(db, key, limit):
    interval = 900
    bucket = f"{digest(key)}:{int(time.time()) // interval}"
    attempt = await db.auth_attempts.find_one_and_update(
        {"_id": bucket}, {"$inc": {"count": 1}, "$setOnInsert": {"expires_at": utcnow() + timedelta(minutes=30)}},
        upsert=True, return_document=ReturnDocument.AFTER,
    )
    if attempt["count"] > limit:
        raise HTTPException(429, "Too many attempts. Please try again later.")


async def require_user(request: Request):
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token or len(token) > 128:
        raise HTTPException(401, "Not signed in")
    db = request.app.state.auth_db
    token_id = digest(token)
    session = await db.auth_sessions.find_one({"_id": token_id, "expires_at": {"$gt": utcnow()}})
    if not session:
        raise HTTPException(401, "Invalid or expired session")
    account = await db.auth_accounts.find_one({"user_id": session["user_id"]}, {"password": 0})
    if not account:
        raise HTTPException(401, "Invalid or expired session")
    return {"user_id": account["user_id"], "session_id": token_id, "email": account["_id"],
            "display_name": account["display_name"], "initial_admin": account.get("initial_admin", False)}


async def new_session(db, user_id, response):
    token = secrets.token_urlsafe(32)
    await db.auth_sessions.insert_one({"_id": digest(token), "user_id": user_id, "expires_at": utcnow() + SESSION_AGE})
    response.headers["Cache-Control"] = "no-store"
    return {"token": token}


def client_key(request):
    return request.client.host if request.client else "unknown"


def signup_code_digest(challenge, code):
    return hmac.new(challenge.encode(), code.encode(), hashlib.sha256).hexdigest()


def deliver_signup_code(api_key, sender, email, code):
    result = requests.post(
        "https://api.resend.com/emails",
        headers={"Authorization": f"Bearer {api_key}"},
        json={
            "from": sender,
            "to": [email],
            "subject": "Your Kaments verification code",
            "text": (
                f"Your Kaments verification code is {code}. "
                f"It expires in {SIGNUP_CODE_MINUTES} minutes. "
                "If you did not request this code, you can ignore this email."
            ),
        },
        timeout=10,
        allow_redirects=False,
    )
    if not 200 <= result.status_code < 300:
        logger.warning("Resend rejected a signup email with status %s", result.status_code)
        raise HTTPException(503, "Could not send the verification code. Please try again later.")


@auth_router.post("/sign-up/code")
async def request_signup_code(body: SignupCodeRequest, request: Request, response: Response):
    api_key = os.getenv("RESEND_API_KEY", "").strip()
    sender = os.getenv("RESEND_FROM_EMAIL", "").strip()
    if not api_key or not sender:
        raise HTTPException(503, "Email verification is currently unavailable.")

    db = request.app.state.auth_db
    email = body.email.casefold()
    await rate_limit(db, f"signup-send-address:{client_key(request)}", 15)
    if email in admin_emails():
        raise HTTPException(403, "This email is reserved. Sign in with your administrator password.")
    if await db.auth_accounts.find_one({"_id": email}, {"_id": 1}):
        raise HTTPException(409, "An account already exists for this email address.")
    await rate_limit(db, f"signup-send-email:{email}", 3)

    challenge = secrets.token_urlsafe(32)
    challenge_id = digest(challenge)
    code = f"{secrets.randbelow(1_000_000):06d}"
    await db.auth_signup_codes.insert_one({
        "_id": challenge_id,
        "email": email,
        "code_digest": signup_code_digest(challenge, code),
        "attempts_left": SIGNUP_CODE_ATTEMPTS,
        "expires_at": utcnow() + timedelta(minutes=SIGNUP_CODE_MINUTES),
    })
    try:
        await run_in_threadpool(deliver_signup_code, api_key, sender, email, code)
    except (requests.RequestException, HTTPException):
        await db.auth_signup_codes.delete_one({"_id": challenge_id})
        raise HTTPException(503, "Could not send the verification code. Please try again later.") from None

    response.headers["Cache-Control"] = "no-store"
    return {"challenge": challenge}


@auth_router.post("/sign-up", status_code=201)
async def sign_up(credentials: Registration, request: Request, response: Response):
    db = request.app.state.auth_db
    await rate_limit(db, f"signup:{client_key(request)}", 15)
    email = credentials.email.casefold()
    if email in admin_emails():
        raise HTTPException(403, "This email is reserved. Sign in with your administrator password.")
    challenge_id = digest(credentials.challenge)
    pending = await db.auth_signup_codes.find_one_and_update(
        {"_id": challenge_id, "email": email, "expires_at": {"$gt": utcnow()}, "attempts_left": {"$gt": 0}},
        {"$inc": {"attempts_left": -1}},
    )
    if not pending or not hmac.compare_digest(pending["code_digest"], signup_code_digest(credentials.challenge, credentials.code)):
        raise HTTPException(400, "The verification code is incorrect, expired, or out of attempts. Request a new code if needed.")
    account = {
        "_id": email,
        "user_id": uuid.uuid4().hex,
        "password": await run_in_threadpool(password_hash, credentials.password),
        "display_name": " ".join(part.strip() for part in (credentials.first_name, credentials.last_name) if part.strip()),
        "initial_admin": False,
        "email_verified_at": utcnow(),
    }
    try:
        await db.auth_accounts.insert_one(account)
    except DuplicateKeyError:
        raise HTTPException(409, "An account already exists for this email address.") from None
    await db.auth_signup_codes.delete_one({"_id": challenge_id})
    return await new_session(db, account["user_id"], response)


@auth_router.post("/sign-in")
async def sign_in(credentials: Credentials, request: Request, response: Response):
    db = request.app.state.auth_db
    email = credentials.email.casefold()
    await rate_limit(db, f"signin-address:{client_key(request)}", 75)
    await rate_limit(db, f"signin-email:{email}", 12)
    account = await db.auth_accounts.find_one({"_id": email})
    valid = await run_in_threadpool(password_matches, credentials.password, account["password"] if account else DUMMY_HASH)
    if not account or not valid:
        raise HTTPException(401, "Email address or password is incorrect.")
    return await new_session(db, account["user_id"], response)


@auth_router.get("/session")
async def session(response: Response, user=Depends(require_user)):
    response.headers["Cache-Control"] = "no-store"
    return {"user_id": user["user_id"]}


@auth_router.post("/sign-out", status_code=204)
async def sign_out(request: Request, user=Depends(require_user)):
    await request.app.state.auth_db.auth_sessions.delete_one({"_id": user["session_id"]})
    return Response(status_code=204)
