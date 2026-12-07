"""Email/password accounts and revocable sessions for the existing Kaments API."""

import base64
import hashlib
import hmac
import logging
import os
import secrets
import time
import uuid
from datetime import datetime, timedelta, timezone
from email.utils import parseaddr
from pathlib import Path

import requests
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from pydantic import BaseModel, EmailStr, Field
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
from starlette.concurrency import run_in_threadpool

auth_router = APIRouter(prefix="/api/auth")
SESSION_AGE = timedelta(days=7)
EMAIL_CODE_MINUTES = 10
EMAIL_CODE_ATTEMPTS = 5
KAMENTS_LOGO = Path(__file__).resolve().parent / "assets" / "kaments-email-logo.png"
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


class EmailCodeRequest(BaseModel):
    email: EmailStr = Field(max_length=254)


class ResetCodeVerification(BaseModel):
    challenge: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")
    code: str = Field(pattern=r"^[0-9]{6}$")


class PasswordReset(BaseModel):
    token: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")
    password: str = Field(min_length=10, max_length=128)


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
    await db.auth_password_resets.create_index("expires_at", expireAfterSeconds=0)
    await db.auth_password_resets.create_index("reset_token", unique=True, sparse=True)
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
    if not account or session.get("password_version") != account.get("password_version"):
        raise HTTPException(401, "Invalid or expired session")
    return {"user_id": account["user_id"], "session_id": token_id, "email": account["_id"],
            "display_name": account["display_name"], "initial_admin": account.get("initial_admin", False)}


async def new_session(db, user_id, response, password_version=None):
    token = secrets.token_urlsafe(32)
    await db.auth_sessions.insert_one({
        "_id": digest(token), "user_id": user_id, "expires_at": utcnow() + SESSION_AGE,
        "password_version": password_version,
    })
    response.headers["Cache-Control"] = "no-store"
    return {"token": token}


def client_key(request):
    return request.client.host if request.client else "unknown"


def email_code_digest(challenge, code):
    return hmac.new(challenge.encode(), code.encode(), hashlib.sha256).hexdigest()


def deliver_email_code(api_key, sender, email, code, *, reset=False):
    title = "Reset your password" if reset else "Verify your email"
    instruction = (
        "Enter this code to reset your Kaments password."
        if reset else "Enter this code to finish creating your Kaments account."
    )
    purpose = "password reset" if reset else "verification"
    logo_markup = '<strong style="color:#111111;font-size:24px;">Kaments</strong>'
    logo_attachment = {}
    try:
        logo_content = KAMENTS_LOGO.read_bytes()
    except OSError:
        logger.warning("Verification email logo unavailable at %s; using text wordmark", KAMENTS_LOGO)
    else:
        logo_markup = (
            '<img src="cid:kaments-logo" alt="Kaments" width="142" height="50" '
            'style="display:block;color:#111111;font-size:24px;font-weight:bold;">'
        )
        logo_attachment = {"attachments": [{
            "filename": KAMENTS_LOGO.name,
            "content": base64.b64encode(logo_content).decode("ascii"),
            "content_id": "kaments-logo",
        }]}

    html = f"""
    <!doctype html>
    <html lang="en">
    <body style="margin:0;background:#F4F1E8;color:#111111;font-family:Arial,sans-serif;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
        <tr><td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0"
            style="max-width:480px;background:#FFFDF9;border:2px solid #111111;border-radius:16px;">
            <tr><td align="center"
              style="padding:20px;background:#CCFF00;border-bottom:2px solid #111111;border-radius:14px 14px 0 0;">
              {logo_markup}
            </td></tr>
            <tr><td align="center" style="padding:28px 20px;">
              <h1 style="margin:0 0 12px;font-size:24px;line-height:1.2;">{title}</h1>
              <p style="margin:0 0 20px;font-size:16px;line-height:1.5;">{instruction}</p>
              <table role="presentation" cellspacing="0" cellpadding="0">
                <tr><td align="center" style="padding:12px 20px;background:#F4FFD1;border:2px solid #111111;border-radius:10px;">
                  <strong style="font-family:monospace;font-size:32px;font-weight:700;letter-spacing:4px;">{code}</strong>
                </td></tr>
              </table>
              <p style="margin:18px 0 8px;font-size:14px;">This code expires in {EMAIL_CODE_MINUTES} minutes.</p>
              <p style="margin:0;color:#57544F;font-size:13px;line-height:1.5;">If you did not request this code, you can ignore this email.</p>
            </td></tr>
          </table>
        </td></tr>
      </table>
    </body>
    </html>
    """
    message = {
        "subject": f"Your Kaments {purpose} code",
        "html": html,
        "text": (
            f"Your Kaments {purpose} code is {code}. "
            f"It expires in {EMAIL_CODE_MINUTES} minutes. "
            "If you did not request this code, you can ignore this email."
        ),
        **logo_attachment,
    }
    result = requests.post(
        "https://api.resend.com/emails",
        headers={"Authorization": f"Bearer {api_key}"},
        json={**message, "from": sender, "to": [email]},
        timeout=10,
        allow_redirects=False,
    )
    if 200 <= result.status_code < 300:
        return
    mailtrap_key = os.getenv("MAILTRAP_API_KEY", "").strip()
    if result.status_code == 429 and mailtrap_key:
        logger.info("Resend returned a sending limit. Routing account email through Mailtrap.")
        send_mailtrap_email(mailtrap_key, sender, email, message)
        return
    logger.warning("Resend rejected an account email with status %s", result.status_code)
    raise HTTPException(503, "Could not send the verification code. Please try again later.")


def send_mailtrap_email(api_key, default_sender, email, message):
    name, address = parseaddr(os.getenv("MAILTRAP_FROM_EMAIL", "").strip() or default_sender)
    sender = {"email": address}
    if name:
        sender["name"] = name
    payload = {**message, "from": sender, "to": [{"email": email}]}
    if "attachments" in message:
        payload["attachments"] = [
            {**attachment, "type": "image/png", "disposition": "inline"}
            for attachment in message["attachments"]
        ]
    result = requests.post(
        "https://send.api.mailtrap.io/api/send",
        headers={"Authorization": f"Bearer {api_key}"},
        json=payload,
        timeout=10,
        allow_redirects=False,
    )
    if not 200 <= result.status_code < 300:
        logger.warning("Mailtrap rejected an account email with status %s", result.status_code)
        raise HTTPException(503, "Could not send the verification code. Please try again later.")


@auth_router.post("/sign-up/code")
async def request_signup_code(body: EmailCodeRequest, request: Request, response: Response):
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
        "code_digest": email_code_digest(challenge, code),
        "attempts_left": EMAIL_CODE_ATTEMPTS,
        "expires_at": utcnow() + timedelta(minutes=EMAIL_CODE_MINUTES),
    })
    try:
        await run_in_threadpool(deliver_email_code, api_key, sender, email, code)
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
    if not pending or not hmac.compare_digest(pending["code_digest"], email_code_digest(credentials.challenge, credentials.code)):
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
    return await new_session(db, account["user_id"], response, account.get("password_version"))


async def send_password_reset_code(db, challenge_id, api_key, sender, email, code):
    try:
        await run_in_threadpool(deliver_email_code, api_key, sender, email, code, reset=True)
    except (requests.RequestException, HTTPException):
        logger.warning("Could not send a password reset code")
        await db.auth_password_resets.delete_one({"_id": challenge_id})


@auth_router.post("/password-reset/code")
async def request_password_reset(body: EmailCodeRequest, request: Request, response: Response, tasks: BackgroundTasks):
    api_key = os.getenv("RESEND_API_KEY", "").strip()
    sender = os.getenv("RESEND_FROM_EMAIL", "").strip()
    if not api_key or not sender:
        raise HTTPException(503, "Password reset is currently unavailable.")

    db = request.app.state.auth_db
    email = body.email.casefold()
    await rate_limit(db, f"reset-send-address:{client_key(request)}", 15)
    await rate_limit(db, f"reset-send-email:{email}", 3)
    challenge = secrets.token_urlsafe(32)
    account = await db.auth_accounts.find_one({"_id": email}, {"user_id": 1, "password_version": 1})
    if account:
        challenge_id = digest(challenge)
        code = f"{secrets.randbelow(1_000_000):06d}"
        await db.auth_password_resets.insert_one({
            "_id": challenge_id,
            "email": email,
            "user_id": account["user_id"],
            "password_version": account.get("password_version"),
            "code_digest": email_code_digest(challenge, code),
            "attempts_left": EMAIL_CODE_ATTEMPTS,
            "expires_at": utcnow() + timedelta(minutes=EMAIL_CODE_MINUTES),
        })
        tasks.add_task(send_password_reset_code, db, challenge_id, api_key, sender, email, code)

    response.headers["Cache-Control"] = "no-store"
    return {"challenge": challenge}


@auth_router.post("/password-reset/verify")
async def verify_password_reset(body: ResetCodeVerification, request: Request, response: Response):
    db = request.app.state.auth_db
    await rate_limit(db, f"reset-verify:{client_key(request)}", 30)
    eligible = {
        "_id": digest(body.challenge), "expires_at": {"$gt": utcnow()},
        "reset_token": {"$exists": False},
    }
    pending = await db.auth_password_resets.find_one_and_update(
        {**eligible, "attempts_left": {"$gt": 0}}, {"$inc": {"attempts_left": -1}},
    )
    invalid = "The reset code is incorrect, expired, or out of attempts. Request a new code if needed."
    if not pending or not hmac.compare_digest(pending["code_digest"], email_code_digest(body.challenge, body.code)):
        raise HTTPException(400, invalid)
    token = secrets.token_urlsafe(32)
    changed = await db.auth_password_resets.update_one(
        eligible,
        {"$set": {"reset_token": digest(token), "expires_at": utcnow() + timedelta(minutes=EMAIL_CODE_MINUTES)},
         "$unset": {"code_digest": ""}},
    )
    if not changed.modified_count:
        raise HTTPException(400, invalid)
    response.headers["Cache-Control"] = "no-store"
    return {"token": token}


@auth_router.post("/password-reset", status_code=204)
async def reset_password(body: PasswordReset, request: Request):
    db = request.app.state.auth_db
    await rate_limit(db, f"reset-password:{client_key(request)}", 15)
    grant = {"reset_token": digest(body.token), "expires_at": {"$gt": utcnow()}}
    reset = await db.auth_password_resets.find_one(grant)
    invalid = "This password reset is no longer valid. Request a new code."
    if not reset:
        raise HTTPException(400, invalid)
    hashed = await run_in_threadpool(password_hash, body.password)
    changed = await db.auth_accounts.update_one(
        {"_id": reset["email"], "user_id": reset["user_id"], "password_version": reset["password_version"]},
        {"$set": {"password": hashed, "password_version": uuid.uuid4().hex}},
    )
    if not changed.modified_count:
        raise HTTPException(400, invalid)
    return Response(status_code=204, headers={"Cache-Control": "no-store"})


@auth_router.get("/session")
async def session(response: Response, user=Depends(require_user)):
    response.headers["Cache-Control"] = "no-store"
    return {"user_id": user["user_id"]}


@auth_router.post("/sign-out", status_code=204)
async def sign_out(request: Request, user=Depends(require_user)):
    await request.app.state.auth_db.auth_sessions.delete_one({"_id": user["session_id"]})
    return Response(status_code=204)
