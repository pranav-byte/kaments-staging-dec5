import asyncio
import logging
import math
import os
import random
import re
import uuid
from contextlib import suppress
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import List, Literal, Optional

import requests
from dotenv import load_dotenv
from botocore.exceptions import ClientError
from fastapi.responses import FileResponse, StreamingResponse
from fastapi import (APIRouter, Depends, FastAPI, File, Form, HTTPException, Query, Request,
                     UploadFile)
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, field_validator
from pymongo import ASCENDING, DESCENDING, IndexModel, ReturnDocument
from pymongo.errors import DuplicateKeyError, PyMongoError
from starlette.background import BackgroundTask
from starlette.concurrency import run_in_threadpool
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

try:  # launched as `backend.server` (the default)
    from backend.comment_media import COMMENT_MEDIA_TYPES, MAX_COMMENT_MEDIA_BYTES, validate_comment_media
    from backend.direct_messages import init_messaging, messaging_router
    from backend.local_auth import auth_router, init_auth, require_user
    from backend.post_similarity import EMBEDDING_VERSION, check_similarity
    from backend.storage import get_object, init_storage, put_object
except ModuleNotFoundError:  # launched from inside backend/ as `server`
    from comment_media import COMMENT_MEDIA_TYPES, MAX_COMMENT_MEDIA_BYTES, validate_comment_media
    from direct_messages import init_messaging, messaging_router
    from local_auth import auth_router, init_auth, require_user
    from post_similarity import EMBEDDING_VERSION, check_similarity
    from storage import get_object, init_storage, put_object

mongo_url = os.environ.get("MONGO_URL", "").strip()
db_name = os.environ.get("DB_NAME", "").strip()
if not mongo_url or not db_name:
    raise RuntimeError("Set MONGO_URL and DB_NAME before starting the backend.")

try:
    client = AsyncIOMotorClient(mongo_url, serverSelectionTimeoutMS=10000)
    db = client[db_name]
except (PyMongoError, ValueError):
    raise RuntimeError("Invalid MongoDB configuration. Check MONGO_URL and DB_NAME.") from None
APP_NAME = os.environ.get("APP_NAME", "kaments")
logger = logging.getLogger(__name__)

INDEXES: dict[str, list[IndexModel]] = {
    "users": [IndexModel([("user_id", ASCENDING)], name="user_id", unique=True),
              IndexModel([("username", ASCENDING)], name="username", unique=True),
              IndexModel([("aura", DESCENDING)], name="aura")],
    "communities": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                    IndexModel([("name", ASCENDING)], name="name", unique=True)],
    "memberships": [IndexModel([("user_id", ASCENDING), ("community_id", ASCENDING)], name="uc", unique=True),
                    IndexModel([("community_id", ASCENDING)], name="cid")],
    "posts": [IndexModel([("id", ASCENDING)], name="id", unique=True),
              IndexModel([("media.url", ASCENDING)], name="media_url"),
              IndexModel([("community_id", ASCENDING), ("created_at", DESCENDING)], name="c_created"),
              IndexModel([("author_id", ASCENDING), ("created_at", DESCENDING)], name="a_created"),
              IndexModel([("post_appeal.status", ASCENDING), ("post_appeal.submitted_at", ASCENDING)], name="appeal_queue"),
              IndexModel([("hot", DESCENDING)], name="hot"), IndexModel([("score", DESCENDING)], name="score")],
    "comments": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                 IndexModel([("media.url", ASCENDING)], name="media_url", sparse=True),
                 IndexModel([("post_id", ASCENDING)], name="post"),
                 IndexModel([("author_id", ASCENDING), ("created_at", DESCENDING)], name="a_created")],
    "votes": [IndexModel([("user_id", ASCENDING), ("target_id", ASCENDING)], name="ut", unique=True)],
    "community_requests": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                           IndexModel([("status", ASCENDING)], name="status")],
    "reports": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                IndexModel([("community_id", ASCENDING), ("status", ASCENDING)], name="cs"),
                IndexModel([("status", ASCENDING), ("target_type", ASCENDING),
                            ("created_at", DESCENDING), ("id", ASCENDING)], name="post_report_queue")],
    "notifications": [IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="uc")],
    "bans": [IndexModel([("community_id", ASCENDING), ("user_id", ASCENDING)], name="cu", unique=True)],
    "files": [IndexModel([("path", ASCENDING)], name="path", unique=True)],
    "mod_logs": [IndexModel([("community_id", ASCENDING), ("created_at", DESCENDING)], name="cc")],
    "poll_votes": [IndexModel([("post_id", ASCENDING), ("user_id", ASCENDING)], name="pu", unique=True)],
    "saved_posts": [IndexModel([("user_id", ASCENDING), ("post_id", ASCENDING)], name="up", unique=True),
                    IndexModel([("user_id", ASCENDING), ("saved_at", DESCENDING)], name="us")],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)

app = FastAPI()
api = APIRouter(prefix="/api")

# ---------- helpers ----------
def now():
    return datetime.now(timezone.utc)

def iso(dt=None):
    return (dt or now()).isoformat()

def new_id():
    return str(uuid.uuid4())

def norm(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (text or "").lower())

AURA_UPVOTE = {"post": 2, "comment": 0.30}
AURA_DOWNVOTE = -0.10
LEGACY_AURA_WEIGHT = {"post": 2, "comment": 1}
MAX_MODS = 3
ICONS = ["code", "monitor", "sparkles", "keyboard", "headphones", "building", "message", "map-pin", "hash",
         "camera", "music", "gamepad", "book", "leaf", "rocket", "coffee", "globe", "mountain",
         "newspaper", "trophy", "graduation-cap", "briefcase"]
COLORS = ["#CCFF00", "#FFD84D", "#FF7A59", "#7FC8FF", "#C9A7FF", "#8FE3B0", "#FFB347", "#FF8FB1"]

def hot_rank(score: int, created: str) -> float:
    ts = datetime.fromisoformat(created).timestamp()
    order = math.log10(max(abs(score), 1))
    sign = 1 if score > 0 else -1 if score < 0 else 0
    return round(sign * order + (ts - 1134028003) / 45000, 7)

async def notify(user_id: str, text: str, link: str = "", kind: str = "info"):
    if not user_id or user_id == "system":
        return
    await db.notifications.insert_one({"id": new_id(), "user_id": user_id, "type": kind, "text": text,
                                       "link": link, "read": False, "created_at": iso()})

MENTION_RE = re.compile(r"(?<![\w@/])@([a-zA-Z][a-zA-Z0-9_-]{2,19})")

def mention_names(text: str) -> set:
    return {m.lower().rstrip("-") for m in MENTION_RE.findall(text or "")}

async def notify_mentions(text, member, link, where, skip=None, exclude_names=None):
    names = mention_names(text) - (exclude_names or set()) - {member["username"]}
    if not names:
        return
    skip = skip or set()
    async for u in db.users.find({"username": {"$in": list(names)[:10]}}, {"_id": 0, "user_id": 1}):
        if u["user_id"] not in skip and u["user_id"] != member["user_id"]:
            await notify(u["user_id"], f"u/{member['username']} mentioned you in {where}", link, "mention")


# ---------- auth / roles ----------
ROLES = ["admin", "member"]
DEFAULT_ROLE = "member"
RETIRED_ROLES = {}
RANK = {r: len(ROLES) - i for i, r in enumerate(ROLES)}
ENV = os.environ.get("APP_ENV", "preview")
IN_ENV = {"env": {"$in": [ENV, None]}}

def effective_role(role) -> str:
    role = RETIRED_ROLES.get(role, role)
    return role if role in ROLES else DEFAULT_ROLE

USERNAME_RE = re.compile(r"[a-z][a-z0-9-]{2,19}")
ADJECTIVES = ["swift", "bold", "lucky", "brave", "calm", "witty", "neon", "sunny", "quiet", "zesty", "cosmic", "mellow",
              "rapid", "clever", "fuzzy", "noble", "spicy", "chill", "vivid", "jolly"]
NOUNS = ["otter", "falcon", "panda", "tiger", "comet", "pixel", "mango", "koala", "raven", "lynx", "orca", "maple",
         "ember", "nova", "badger", "heron", "gecko", "bison", "lotus", "wolf"]

def valid_username(u: str) -> bool:
    return bool(USERNAME_RE.fullmatch(u)) and not u.endswith("-") and "--" not in u

async def random_username() -> str:
    while True:
        name = f"{random.choice(ADJECTIVES)}-{random.choice(NOUNS)}-{random.randint(10, 9999)}"
        if not await db.users.find_one({"username": name}):
            return name

async def current_member(user: dict = Depends(require_user)) -> dict:
    uid = user["user_id"]
    member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if member is None or not member.get("role") or not member.get("username"):
        role = "admin" if user["initial_admin"] else DEFAULT_ROLE
        email = user["email"]
        username = await random_username()
        await db.users.update_one({"user_id": uid, "role": {"$in": [None, ""]}}, {"$set": {"role": role}})
        member = await db.users.find_one_and_update(
            {"user_id": uid},
            {"$setOnInsert": {"user_id": uid, "role": role, "username": username, "username_set": False, "email": email,
                              "display_name": user["display_name"] or username,
                              "aura": 0, "post_aura": 0, "comment_aura": 0, "active_days": 1,
                              "last_active": now().date().isoformat(), "posts_public": True, "comments_public": True,
                              "bio": "", "avatar_color": random.choice(COLORS), "created_at": iso()}},
            upsert=True, projection={"_id": 0}, return_document=ReturnDocument.AFTER)
    updates = {}
    if member.get("env") != ENV:
        updates["env"] = ENV
    today = now().date().isoformat()
    if member.get("last_active") != today:
        updates["last_active"] = today
        await db.users.update_one({"user_id": uid}, {"$inc": {"active_days": 1}})
        member["active_days"] = member.get("active_days", 0) + 1
    if updates:
        await db.users.update_one({"user_id": uid}, {"$set": updates})
    return {**member, "env": ENV, "role": effective_role(member["role"])}

async def optional_member(request: Request) -> Optional[dict]:
    if not request.headers.get("authorization", "").lower().startswith("bearer "):
        return None
    try:
        return await current_member(await require_user(request))
    except HTTPException:
        return None

def require_role(*roles: str):
    async def check(member: dict = Depends(current_member)) -> dict:
        if member["role"] not in roles:
            raise HTTPException(status_code=403, detail="Not allowed")
        return member
    return check

PUBLIC_USER = {"_id": 0, "email": 0, "env": 0}

def public_user(u: dict) -> dict:
    return {k: u.get(k) for k in ["user_id", "username", "display_name", "aura", "post_aura", "comment_aura",
                                  "active_days", "bio", "avatar_color", "created_at", "posts_public",
                                  "comments_public"]} | {"role": effective_role(u.get("role"))}

# ---------- communities ----------
async def community_by_name(name: str) -> dict:
    c = await db.communities.find_one({"name": name.lower(), "archived": {"$ne": True}}, {"_id": 0})
    if not c:
        raise HTTPException(404, "Community not found")
    return c

async def topic_conflict(name: str, topic: str, exclude_request: str = None, exclude_community: str = None):
    n, t = norm(name), norm(topic)
    async for c in db.communities.find({"archived": {"$ne": True}}, {"_id": 0, "id": 1, "name": 1, "topic": 1}):
        if c["id"] == exclude_community:
            continue
        if norm(c["name"]) in (n, t) or norm(c.get("topic")) in (n, t):
            return f"k/{c['name']} already covers this topic"
    q = {"status": "pending"}
    async for r in db.community_requests.find(q, {"_id": 0}):
        if r["id"] == exclude_request:
            continue
        if norm(r["name"]) in (n, t) or norm(r["topic"]) in (n, t):
            return f"A request for k/{r['name']} on this topic is already pending"
    return None

async def create_community(name, title, description, topic, created_by="admin", icon=None, color=None, owner_id="system"):
    c = {"id": new_id(), "name": name.lower(), "title": title or name, "description": description,
         "topic": topic, "icon": icon or random.choice(ICONS), "color": color or random.choice(COLORS),
         "moderators": [], "member_count": 0, "created_by": created_by, "created_at": iso(),
         "owner_id": owner_id, "archived": False}
    await db.communities.insert_one(dict(c))
    if owner_id != "system":
        await db.memberships.update_one({"user_id": owner_id, "community_id": c["id"]}, {"$setOnInsert": {"joined_at": iso()}}, upsert=True)
        await db.communities.update_one({"id": c["id"]}, {"$set": {"member_count": 1}})
        c["member_count"] = 1
    return c

def is_owner(member: Optional[dict], community: dict) -> bool:
    return bool(member) and (member["role"] == "admin" or member["user_id"] == community.get("owner_id"))

def is_mod(member: Optional[dict], community: dict) -> bool:
    return is_owner(member, community) or (bool(member) and member["user_id"] in community.get("moderators", []))

def owner_mode_blocks_posting(member: Optional[dict], community: dict) -> bool:
    if not community.get("owner_mode"):
        return False
    return not member or (
        member["user_id"] != community.get("owner_id")
        and member["user_id"] not in community.get("moderators", [])
    )

def team_query(uid: str) -> dict:
    return {"$or": [{"moderators": uid}, {"owner_id": uid}], "archived": {"$ne": True}}

async def enrich_communities(items: list, member: Optional[dict]):
    joined = set()
    if member:
        joined = {m["community_id"] async for m in db.memberships.find({"user_id": member["user_id"]}, {"community_id": 1})}
    for c in items:
        c["joined"] = c["id"] in joined
        c["is_owner"] = bool(member and c.get("owner_id") == member["user_id"])
        c.setdefault("owner_mode", False)
        c.setdefault("allow_mature_posts", False)
        c["owner_mode_blocks_posting"] = owner_mode_blocks_posting(member, c)
    return items

class ModIn(BaseModel):
    username: str

class CommunityRequestIn(BaseModel):
    name: str = Field(min_length=3, max_length=21)
    topic: str = Field(min_length=2, max_length=60)
    description: str = Field(min_length=10, max_length=500)
    reason: str = Field(default="", max_length=500)

@api.post("/community-requests")
async def request_community(body: CommunityRequestIn, member: dict = Depends(current_member)):
    name = body.name.strip().lower()
    if not re.fullmatch(r"[a-z0-9_]{3,21}", name):
        raise HTTPException(400, "Name may only contain letters, numbers and underscores")
    if conflict := await topic_conflict(name, body.topic):
        raise HTTPException(409, conflict)
    r = {"id": new_id(), "name": name, "topic": body.topic.strip(), "description": body.description.strip(),
         "reason": body.reason.strip(), "requester_id": member["user_id"], "requester_username": member["username"],
         "status": "pending", "admin_note": "", "created_at": iso(), "reviewed_at": None}
    await db.community_requests.insert_one(dict(r))
    return r

@api.get("/community-requests/mine")
async def my_requests(member: dict = Depends(current_member)):
    return await db.community_requests.find({"requester_id": member["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)

@api.get("/communities")
async def list_communities(member: Optional[dict] = Depends(optional_member)):
    items = await db.communities.find({"archived": {"$ne": True}}, {"_id": 0}).sort("name", 1).to_list(500)
    return await enrich_communities(items, member)

@api.get("/communities/trending")
async def trending(member: Optional[dict] = Depends(optional_member), limit: int = Query(5, ge=1, le=10)):
    week = iso(now() - timedelta(days=7))
    joins = {r["_id"]: r["n"] async for r in db.memberships.aggregate([
        {"$match": {"joined_at": {"$gte": week}}},
        {"$group": {"_id": "$community_id", "n": {"$sum": 1}}}])}
    items = await db.communities.find({"archived": {"$ne": True}}, {"_id": 0}).to_list(500)
    for c in items:
        new = joins.get(c["id"], 0)
        before = max(c["member_count"] - new, 0)
        c["new_members"] = new
        c["growth_pct"] = round(new / before * 100) if before else (100 if new else 0)
    items.sort(key=lambda c: (c["new_members"], c["growth_pct"], c["member_count"], c["created_at"]), reverse=True)
    return await enrich_communities(items[:limit], member)

@api.get("/communities/{name}")
async def get_community(name: str, member: Optional[dict] = Depends(optional_member)):
    c = await community_by_name(name)
    mods = await db.users.find({"user_id": {"$in": c["moderators"]}}, PUBLIC_USER).to_list(3)
    c["moderator_users"] = [public_user(m) for m in mods]
    owner = await db.users.find_one({"user_id": c.get("owner_id", "system")}, PUBLIC_USER)
    c["owner_user"] = public_user(owner) if owner else None
    c["is_moderator"] = is_mod(member, c)
    c["is_owner"] = bool(member and member["user_id"] == c.get("owner_id"))
    c["can_manage_team"] = is_owner(member, c)
    c.setdefault("rules", [])
    c["banned"] = bool(member and await db.bans.find_one({"community_id": c["id"], "user_id": member["user_id"]}))
    c["post_count"] = await db.posts.count_documents({"community_id": c["id"], "removed": {"$ne": True}})
    return (await enrich_communities([c], member))[0]

@api.post("/communities/{name}/join")
async def join(name: str, member: dict = Depends(current_member)):
    c = await community_by_name(name)
    res = await db.communities.find_one({"id": c["id"]})
    r = await db.memberships.update_one({"user_id": member["user_id"], "community_id": c["id"]},
                                        {"$setOnInsert": {"joined_at": iso()}}, upsert=True)
    if r.upserted_id:
        await db.communities.update_one({"id": c["id"]}, {"$inc": {"member_count": 1}})
    return {"joined": True, "member_count": res["member_count"] + (1 if r.upserted_id else 0)}

@api.post("/communities/{name}/leave")
async def leave(name: str, member: dict = Depends(current_member)):
    c = await community_by_name(name)
    if member["user_id"] == c.get("owner_id"):
        raise HTTPException(400, "Owners can't leave their community. Ask an admin to transfer ownership first.")
    r = await db.memberships.delete_one({"user_id": member["user_id"], "community_id": c["id"]})
    if r.deleted_count:
        await db.communities.update_one({"id": c["id"]}, {"$inc": {"member_count": -1},
                                                         "$pull": {"moderators": member["user_id"]}})
    return {"joined": False}

# ---------- uploads ----------
IMAGE_TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp"}
VIDEO_TYPES = {"video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov"}
MAX_POST_VIDEO_BYTES = 500_000_000
MAX_POST_VIDEO_SECONDS = 600

@api.post("/uploads")
async def upload(file: UploadFile = File(...), duration: float = Form(0),
                 member: dict = Depends(current_member), for_comment: bool = Form(False)):
    ctype = file.content_type or ""
    if for_comment:
        if ctype not in COMMENT_MEDIA_TYPES:
            raise HTTPException(400, "Choose a PNG or WebP sticker, or a GIF")
        kind, ext, limit, size_label = "image", IMAGE_TYPES[ctype], MAX_COMMENT_MEDIA_BYTES, "5 MB"
    elif ctype in IMAGE_TYPES:
        kind, ext, limit, size_label = "image", IMAGE_TYPES[ctype], 10 * 1024 * 1024, "10 MB"
    elif ctype in VIDEO_TYPES:
        kind, ext, limit, size_label = "video", VIDEO_TYPES[ctype], MAX_POST_VIDEO_BYTES, "500 MB"
        if not 0 < duration <= MAX_POST_VIDEO_SECONDS:
            raise HTTPException(400, "Videos must be 10 minutes or shorter")
    else:
        raise HTTPException(400, "Only JPG, PNG, GIF, WEBP images or MP4, WEBM, MOV videos are allowed")
    if file.size > limit:
        raise HTTPException(413, f"File too large (max {size_label})")
    if for_comment:
        try:
            await run_in_threadpool(validate_comment_media, file.file, ctype)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
    path = f"{APP_NAME}/uploads/{member['user_id']}/{uuid.uuid4()}.{ext}"
    await run_in_threadpool(put_object, path, file.file, file.size, ctype)
    doc = {"id": new_id(), "path": path, "type": kind, "content_type": ctype, "size": file.size,
           "duration": duration, "owner_id": member["user_id"], "is_deleted": False, "created_at": iso()}
    if for_comment:
        doc["for_comment"] = True
    await db.files.insert_one(dict(doc))
    return {"id": doc["id"], "type": kind, "url": f"/api/media/{doc['path']}"}

@api.get("/media/{path:path}")
async def media(path: str, request: Request, member: Optional[dict] = Depends(optional_member)):
    rec = await db.files.find_one({"path": path, "is_deleted": False}, {"_id": 0})
    if not rec:
        raise HTTPException(404, "File not found")
    attachment = {"media.url": f"/api/media/{path}"}
    visible = {"removed": {"$ne": True}, "deleted": {"$ne": True}}
    if rec.get("for_comment"):
        post_ids = await db.comments.distinct("post_id", {**attachment, **visible})
        public = bool(post_ids and await db.posts.find_one(
            {"id": {"$in": post_ids}, **visible, "publication_review": {"$nin": ["pending", "rejected"]}},
            {"_id": 1},
        ))
    else:
        public = await db.posts.find_one({**attachment, **visible}, {"_id": 1})
    if not public:
        allowed = bool(member and member["user_id"] == rec["owner_id"])
        if member and not allowed and not rec.get("for_comment"):
            for community_id in await db.posts.distinct("community_id", {**attachment, "deleted": {"$ne": True}}):
                community = await db.communities.find_one({"id": community_id, "archived": {"$ne": True}})
                if community and is_mod(member, community):
                    allowed = True
                    break
        if not allowed:
            raise HTTPException(404, "File not found", headers={"Cache-Control": "private, no-store"})
    byte_range = request.headers.get("range", "")
    if not re.fullmatch(r"bytes=(?:[0-9]+-[0-9]*|-[0-9]+)", byte_range):
        byte_range = None
    try:
        obj = await run_in_threadpool(get_object, path, byte_range)
    except FileNotFoundError as exc:
        raise HTTPException(404, "File not found") from exc
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") != "InvalidRange":
            raise
        raise HTTPException(416, "Requested range not satisfiable",
                            headers={"Content-Range": f"bytes */{rec['size']}"}) from exc
    headers = {
        "Cache-Control": "public, no-cache" if public else "private, no-store",
        "Content-Length": str(obj["ContentLength"]),
        "Accept-Ranges": "bytes",
    }
    if content_range := obj.get("ContentRange"):
        headers["Content-Range"] = content_range
    body = obj["Body"]
    return StreamingResponse(body.iter_chunks(chunk_size=256 * 1024), status_code=206 if content_range else 200,
                             media_type=rec["content_type"], headers=headers, background=BackgroundTask(body.close))

# ---------- posts ----------
class PostIn(BaseModel):
    community: str
    title: str = Field(min_length=3, max_length=300)
    body: str = Field(default="", max_length=20000)
    url: str = Field(default="", max_length=2000)
    media_ids: List[str] = Field(default_factory=list, max_length=4)
    poll_options: List[str] = Field(default_factory=list, max_length=6)
    poll_days: int = Field(default=3, ge=1, le=7)
    accept_similar_posts: bool = False
    mature: bool = False

async def viewer_votes(member, ids):
    if not member or not ids:
        return {}
    return {v["target_id"]: v["value"] async for v in db.votes.find({"user_id": member["user_id"], "target_id": {"$in": ids}})}

async def decorate_posts(posts, member):
    votes = await viewer_votes(member, [p["id"] for p in posts])
    saved = set()
    if member and posts:
        saved = {s["post_id"] async for s in db.saved_posts.find({"user_id": member["user_id"], "post_id": {"$in": [p["id"] for p in posts]}})}
    comms = {c["id"]: c async for c in db.communities.find({"id": {"$in": list({p["community_id"] for p in posts})}},
                                                           {"_id": 0, "id": 1, "icon": 1, "color": 1, "owner_id": 1, "moderators": 1})}
    for p in posts:
        p["my_vote"] = votes.get(p["id"], 0)
        p["saved"] = p["id"] in saved
        c = comms.get(p["community_id"], {})
        p["community_icon"], p["community_color"] = c.get("icon"), c.get("color")
        p["is_mine"] = bool(member and member["user_id"] == p["author_id"])
        p["can_moderate"] = is_mod(member, c) if c else False
    await decorate_polls([p for p in posts if p.get("poll")], member)
    return posts

async def decorate_polls(posts, member):
    mine = {}
    if member and posts:
        mine = {v["post_id"]: v["option_id"] async for v in db.poll_votes.find(
            {"user_id": member["user_id"], "post_id": {"$in": [p["id"] for p in posts]}})}
    for p in posts:
        poll = p["poll"]
        poll["my_vote"] = mine.get(p["id"])
        poll["closed"] = poll["ends_at"] <= iso()
        poll["show_results"] = bool(poll["my_vote"] or poll["closed"])
        if not poll["show_results"]:
            poll["total"] = None
            for o in poll["options"]:
                o["votes"] = None

@api.post("/posts")
async def create_post(body: PostIn, member: dict = Depends(current_member)):
    c = await community_by_name(body.community)
    if owner_mode_blocks_posting(member, c):
        raise HTTPException(403, "Owner mode is on. Only the community owner and moderators can post.")
    if not await db.memberships.find_one({"user_id": member["user_id"], "community_id": c["id"]}):
        raise HTTPException(403, "Join the community to post")
    if await db.bans.find_one({"community_id": c["id"], "user_id": member["user_id"]}):
        raise HTTPException(403, "You are banned from this community")
    url = body.url.strip()
    if url and not re.match(r"^https?://", url):
        raise HTTPException(400, "Link must start with http:// or https://")
    since = iso(now() - timedelta(hours=48))
    key = norm(body.title)
    recent = {"community_id": c["id"], "created_at": {"$gte": since},
              "removed": {"$ne": True}, "deleted": {"$ne": True}}
    dup_q = {**recent, "$or": [{"title_key": key}] + ([{"url": url}] if url else [])}
    dup = await db.posts.find_one(dup_q, {"_id": 0, "id": 1, "created_at": 1})
    if dup:
        raise HTTPException(409, {"message": "A similar post was shared in this community within the last 48 hours",
                                  "post_id": dup["id"], "created_at": dup["created_at"]})
    files = []
    if body.media_ids:
        files = await db.files.find({"id": {"$in": body.media_ids}, "owner_id": member["user_id"], "for_comment": {"$ne": True},
                                     "is_deleted": False}, {"_id": 0}).to_list(4)
        if len(files) != len(set(body.media_ids)):
            raise HTTPException(400, "One or more attachments are unavailable")
    media = [{"url": f"/api/media/{f['path']}", "type": f["type"]} for f in files]
    poll = None
    opts = [o.strip() for o in body.poll_options if o.strip()]
    if body.poll_options:
        if len(opts) < 2:
            raise HTTPException(400, "A poll needs at least 2 options")
        if any(len(o) > 80 for o in opts) or len({o.lower() for o in opts}) != len(opts):
            raise HTTPException(400, "Poll options must be unique and up to 80 characters")
        poll = {"options": [{"id": new_id()[:8], "text": o, "votes": 0} for o in opts], "total": 0,
                "ends_at": iso(now() + timedelta(days=body.poll_days))}
    created = iso()
    p = {"id": new_id(), "poll": poll, "community_id": c["id"], "community_name": c["name"], "author_id": member["user_id"],
         "author_username": member["username"], "title": body.title.strip(), "title_key": key, "body": body.body.strip(),
         "url": url, "media": media, "score": 0, "upvotes": 0, "downvotes": 0,
         "comment_count": 0, "hot": hot_rank(0, created), "pinned": False, "removed": False, "deleted": False,
         "created_at": created, "mature": body.mature}
    api_key = os.environ.get("OPENAI_API_KEY", "").strip()
    if body.mature and not c.get("allow_mature_posts"):
        p.update(removed=True, publication_review="pending")

    stored_post = dict(p)
    if api_key and not p["removed"]:
        try:
            vector, matches = await check_similarity(db.posts, recent, p, api_key, body.accept_similar_posts)
        except (requests.RequestException, ValueError, TypeError, KeyError) as exc:
            logger.warning("Post similarity check unavailable (%s)", type(exc).__name__)
        else:
            if matches:
                raise HTTPException(409, {"message": "Recent posts may cover the same topic",
                                          "similar_posts": matches})
            stored_post["similarity_embedding"] = {"version": EMBEDDING_VERSION, "vector": vector}
    await db.posts.insert_one(stored_post)
    if p.get("publication_review") == "pending":
        admin_ids = await db.users.distinct("user_id", {**IN_ENV, "role": "admin"})
        reviewers = {c.get("owner_id"), *c.get("moderators", []), *admin_ids} - {None, "system"}
        for uid in reviewers:
            await notify(uid, f"A post in k/{c['name']} needs approval before publishing.", "/mod", "mod")
    else:
        await notify_mentions(f"{p['title']} {p['body']}", member, f"/k/{c['name']}/post/{p['id']}", f"a post in k/{c['name']}")
    p.pop("title_key")
    return p

POST_PROJ = {"_id": 0, "title_key": 0, "post_appeal": 0, "similarity_embedding": 0, "flair": 0}
ADMIN_RESTORED_CONDITIONS = [{"admin_restored": True}, {"post_appeal.status": "restored"}]

@api.get("/posts")
async def list_posts(scope: str = "all", sort: str = "hot", community: str = "", author: str = "",
                     limit: int = Query(20, ge=1, le=50), skip: int = Query(0, ge=0),
                     member: Optional[dict] = Depends(optional_member)):
    q = {"removed": {"$ne": True}, "deleted": {"$ne": True}}
    if community:
        q["community_id"] = (await community_by_name(community))["id"]
    elif scope == "home" and member:
        ids = [m["community_id"] async for m in db.memberships.find({"user_id": member["user_id"]})]
        if ids:
            q["community_id"] = {"$in": ids}
    order = {"new": [("created_at", -1)], "top": [("score", -1), ("created_at", -1)]}.get(sort, [("hot", -1)])
    if community:
        order = [("pinned", -1)] + order
    posts = await db.posts.find(q, POST_PROJ).sort(order).skip(skip).limit(limit).to_list(limit)
    return await decorate_posts(posts, member)

@api.get("/posts/{post_id}")
async def get_post(post_id: str, member: Optional[dict] = Depends(optional_member)):
    p = await db.posts.find_one({"id": post_id}, POST_PROJ)
    if not p:
        raise HTTPException(404, "Post not found")
    p = (await decorate_posts([p], member))[0]
    if p.get("publication_review") in ("pending", "rejected") and not (p["can_moderate"] or p["is_mine"]):
        raise HTTPException(404, "Post not found")
    if p["removed"] and not p["can_moderate"] and not p["is_mine"]:
        p.update(body="", url="", media=[], title="[removed by moderators]")
    return p

@api.delete("/posts/{post_id}")
async def delete_post(post_id: str, member: dict = Depends(current_member)):
    r = await db.posts.update_one({"id": post_id, "author_id": member["user_id"]},
                                  {"$set": {"deleted": True, "body": "", "url": "", "media": [], "title": "[deleted]"}})
    if not r.matched_count:
        raise HTTPException(404, "Not found")
    return {"ok": True}

class PostEditIn(BaseModel):
    body: str = Field(max_length=20000)

@api.patch("/posts/{post_id}")
async def edit_post(post_id: str, body: PostEditIn, member: dict = Depends(current_member)):
    p = await db.posts.find_one({"id": post_id, "author_id": member["user_id"]}, {"_id": 0})
    if not p or p.get("deleted"):
        raise HTTPException(404, "Not found")
    if p.get("removed"):
        raise HTTPException(403, "Removed posts can't be edited")
    text = body.body.strip()
    if text != p.get("body", ""):
        await db.posts.update_one({"id": post_id}, {"$set": {"body": text, "edited_at": iso()},
                                                   "$unset": {"similarity_embedding": ""}})
        await notify_mentions(text, member, f"/k/{p['community_name']}/post/{post_id}", f"a post in k/{p['community_name']}",
                              skip=set(), exclude_names=mention_names(f"{p['title']} {p.get('body', '')}"))
    return await get_post(post_id, member)

@api.post("/posts/{post_id}/save")
async def toggle_save(post_id: str, member: dict = Depends(current_member)):
    if not await db.posts.find_one({"id": post_id}, {"_id": 1}):
        raise HTTPException(404, "Post not found")
    q = {"user_id": member["user_id"], "post_id": post_id}
    if (await db.saved_posts.delete_one(q)).deleted_count:
        return {"saved": False}
    await db.saved_posts.update_one(q, {"$setOnInsert": {"saved_at": iso()}}, upsert=True)
    return {"saved": True}

@api.get("/saved")
async def saved_posts(member: dict = Depends(current_member)):
    ids = [s["post_id"] async for s in db.saved_posts.find({"user_id": member["user_id"]}).sort("saved_at", -1).limit(200)]
    found = {p["id"]: p for p in await db.posts.find({"id": {"$in": ids}, "deleted": {"$ne": True}, "removed": {"$ne": True}},
                                                     POST_PROJ).to_list(200)}
    return await decorate_posts([found[i] for i in ids if i in found], member)

class PollVoteIn(BaseModel):
    option_id: str

@api.post("/posts/{post_id}/poll/vote")
async def poll_vote(post_id: str, body: PollVoteIn, member: dict = Depends(current_member)):
    p = await db.posts.find_one({"id": post_id}, POST_PROJ)
    if not p or not p.get("poll") or p.get("removed") or p.get("deleted"):
        raise HTTPException(404, "Poll not found")
    if p["poll"]["ends_at"] <= iso():
        raise HTTPException(400, "This poll has closed")
    if not any(o["id"] == body.option_id for o in p["poll"]["options"]):
        raise HTTPException(400, "Invalid option")
    try:
        await db.poll_votes.insert_one({"post_id": post_id, "user_id": member["user_id"], "option_id": body.option_id, "at": iso()})
    except DuplicateKeyError:
        raise HTTPException(409, "You already voted in this poll")
    await db.posts.update_one({"id": post_id, "poll.options.id": body.option_id},
                              {"$inc": {"poll.options.$.votes": 1, "poll.total": 1}})
    p = await db.posts.find_one({"id": post_id}, POST_PROJ)
    return (await decorate_posts([p], member))[0]["poll"]

# ---------- comments ----------
class CustomSticker(BaseModel):
    text: str = Field(min_length=1, max_length=24)
    color: Literal["lime", "yellow", "mint", "peach", "pink", "lavender"]

    @field_validator("text", mode="before")
    @classmethod
    def clean_text(cls, value):
        return " ".join(value.split()) if isinstance(value, str) else value

class CommentIn(BaseModel):
    body: str = Field(default="", max_length=10000)
    parent_id: Optional[str] = None
    media_id: Optional[str] = None
    sticker: Optional[Literal["Thanks", "LOL", "Yup", "Nope", "Nice", "Wow"] | CustomSticker] = None

@api.get("/posts/{post_id}/comments")
async def list_comments(post_id: str, member: Optional[dict] = Depends(optional_member)):
    post = await db.posts.find_one({"id": post_id}, {"_id": 0, "community_id": 1})
    if not post:
        raise HTTPException(404, "Post not found")
    c = await db.communities.find_one({"id": post["community_id"]}, {"_id": 0}) or {}
    can_mod = is_mod(member, c)
    items = await db.comments.find({"post_id": post_id}, {"_id": 0}).sort("created_at", 1).to_list(2000)
    votes = await viewer_votes(member, [x["id"] for x in items])
    for x in items:
        x["my_vote"] = votes.get(x["id"], 0)
        x["is_mine"] = bool(member and member["user_id"] == x["author_id"])
        x["can_moderate"] = can_mod
        if x.get("removed") and not can_mod:
            x["body"] = "[removed by moderators]"
        if x.get("removed") or x.get("deleted"):
            x.pop("media", None)
            x.pop("sticker", None)
    return items

@api.post("/posts/{post_id}/comments")
async def add_comment(post_id: str, body: CommentIn, member: dict = Depends(current_member)):
    post = await db.posts.find_one({"id": post_id}, {"_id": 0})
    if not post or post.get("removed") or post.get("deleted"):
        raise HTTPException(404, "Post not found")
    if await db.bans.find_one({"community_id": post["community_id"], "user_id": member["user_id"]}):
        raise HTTPException(403, "You are banned from this community")
    comment_text = body.body.strip()
    if not comment_text and not body.media_id and not body.sticker:
        raise HTTPException(400, "Enter a comment or attach a sticker or GIF")
    if body.media_id and body.sticker:
        raise HTTPException(400, "Choose one sticker or attachment")
    media_file = None
    if body.media_id:
        media_file = await db.files.find_one({
            "id": body.media_id, "owner_id": member["user_id"], "is_deleted": False, "for_comment": True,
        })
        if not media_file:
            raise HTTPException(400, "Attachment is unavailable")
    depth, parent = 0, None
    if body.parent_id:
        parent = await db.comments.find_one({"id": body.parent_id, "post_id": post_id}, {"_id": 0})
        if not parent:
            raise HTTPException(404, "Parent comment not found")
        depth = parent["depth"] + 1
    x = {"id": new_id(), "post_id": post_id, "community_id": post["community_id"], "community_name": post["community_name"],
         "post_title": post["title"], "parent_id": body.parent_id, "depth": depth, "author_id": member["user_id"],
         "author_username": member["username"], "body": comment_text, "score": 0, "upvotes": 0, "downvotes": 0,
         "removed": False, "deleted": False, "created_at": iso()}
    if media_file:
        x["media"] = {"url": f"/api/media/{media_file['path']}",
                      "kind": "gif" if media_file["content_type"] == "image/gif" else "sticker"}
    if body.sticker:
        x["sticker"] = body.sticker.model_dump() if isinstance(body.sticker, CustomSticker) else body.sticker
    await db.comments.insert_one(dict(x))
    await db.posts.update_one({"id": post_id}, {"$inc": {"comment_count": 1}})
    link = f"/k/{post['community_name']}/post/{post_id}"
    target = parent["author_id"] if parent else post["author_id"]
    if target != member["user_id"]:
        what = "replied to your comment" if parent else "commented on your post"
        sticker_text = body.sticker.text if isinstance(body.sticker, CustomSticker) else body.sticker
        preview = f'\"{comment_text[:80]}\"' if comment_text else sticker_text or "a sticker or GIF"
        await notify(target, f"u/{member['username']} {what}: {preview}", link, "reply")
    await notify_mentions(x["body"], member, link, f"a comment in k/{post['community_name']}", skip={target})
    return x | {"my_vote": 0, "is_mine": True, "can_moderate": False}

@api.delete("/comments/{comment_id}")
async def delete_comment(comment_id: str, member: dict = Depends(current_member)):
    r = await db.comments.update_one({"id": comment_id, "author_id": member["user_id"]},
                                     {"$set": {"deleted": True, "body": "[deleted]"}})
    if not r.matched_count:
        raise HTTPException(404, "Not found")
    return {"ok": True}

# ---------- votes / aura ----------
class VoteIn(BaseModel):
    target_type: str
    target_id: str
    value: int = Field(ge=-1, le=1)

@api.post("/vote")
async def vote(body: VoteIn, member: dict = Depends(current_member)):
    coll = {"post": db.posts, "comment": db.comments}.get(body.target_type)
    if coll is None:
        raise HTTPException(400, "Invalid target")
    target = await coll.find_one({"id": body.target_id}, {"_id": 0})
    if not target or target.get("removed") or target.get("deleted"):
        raise HTTPException(404, "Not found")
    if target["author_id"] == member["user_id"]:
        raise HTTPException(400, "You can't vote on your own content")
    prev = await db.votes.find_one({"user_id": member["user_id"], "target_id": body.target_id})
    old = prev["value"] if prev else 0
    delta = body.value - old
    if delta == 0:
        return {"score": target["score"], "my_vote": old}
    previous_aura = prev.get("aura_effect", old * LEGACY_AURA_WEIGHT[body.target_type]) if prev else 0
    vote_aura = {1: AURA_UPVOTE[body.target_type], -1: AURA_DOWNVOTE, 0: 0}[body.value]
    if body.value == 0:
        await db.votes.delete_one({"user_id": member["user_id"], "target_id": body.target_id})
    else:
        await db.votes.update_one({"user_id": member["user_id"], "target_id": body.target_id},
                                  {"$set": {"value": body.value, "target_type": body.target_type,
                                            "aura_effect": vote_aura, "at": iso()}}, upsert=True)
    inc = {"score": delta, "upvotes": (body.value == 1) - (old == 1), "downvotes": (body.value == -1) - (old == -1)}
    updated = await coll.find_one_and_update({"id": body.target_id}, {"$inc": inc}, return_document=ReturnDocument.AFTER)
    if body.target_type == "post":
        await coll.update_one({"id": body.target_id}, {"$set": {"hot": hot_rank(updated["score"], updated["created_at"])}})
    aura_delta = round(vote_aura - previous_aura, 2)
    aura_fields = ("aura", "post_aura" if body.target_type == "post" else "comment_aura")
    await db.users.update_one({"user_id": target["author_id"]}, [
        {"$set": {field: {"$round": [{"$add": [{"$ifNull": [f"${field}", 0]}, aura_delta]}, 2]}
                  for field in aura_fields}}
    ])
    return {"score": updated["score"], "my_vote": body.value}

# ---------- reports ----------
class ReportIn(BaseModel):
    target_type: str
    target_id: str
    reason: str = Field(min_length=3, max_length=500)

@api.post("/reports")
async def report(body: ReportIn, member: dict = Depends(current_member)):
    coll = {"post": db.posts, "comment": db.comments}.get(body.target_type)
    if coll is None:
        raise HTTPException(400, "Invalid target")
    t = await coll.find_one({"id": body.target_id}, {"_id": 0})
    if not t:
        raise HTTPException(404, "Not found")
    await db.reports.insert_one({"id": new_id(), "target_type": body.target_type, "target_id": body.target_id,
                                 "community_id": t["community_id"], "reporter_id": member["user_id"],
                                 "reporter_username": member["username"], "reason": body.reason, "status": "open",
                                 "created_at": iso()})
    return {"ok": True}

# ---------- me / profiles ----------
@api.get("/me")
async def me(member: dict = Depends(current_member)):
    unread = await db.notifications.count_documents({"user_id": member["user_id"], "read": False})
    q = {"archived": {"$ne": True}} if member["role"] == "admin" else team_query(member["user_id"])
    moderating = await db.communities.find(q, {"_id": 0, "name": 1, "id": 1}).to_list(200)
    return public_user(member) | {"email": member.get("email"), "unread": unread, "moderating": moderating,
                                  "username_set": member.get("username_set", True),
                                  "dm_enabled": member.get("dm_enabled", True),
                                  "is_moderator": bool(await db.communities.count_documents(team_query(member["user_id"])))}

class MeIn(BaseModel):
    username: Optional[str] = None
    display_name: Optional[str] = Field(default=None, max_length=40)
    bio: Optional[str] = Field(default=None, max_length=300)
    posts_public: Optional[bool] = None
    comments_public: Optional[bool] = None
    dm_enabled: Optional[bool] = None

@api.patch("/me")
async def update_me(body: MeIn, member: dict = Depends(current_member)):
    upd = {k: v for k, v in body.model_dump().items() if v is not None}
    if "username" in upd:
        u = upd["username"].strip().lower()
        if u != member["username"]:
            if not valid_username(u):
                raise HTTPException(400, USERNAME_RULE)
            if await db.users.find_one({"username": u}):
                raise HTTPException(409, "Username is taken")
            uid = member["user_id"]
            try:
                await db.users.update_one({"user_id": uid}, {"$set": {"username": u, "username_set": True}})
            except DuplicateKeyError:
                raise HTTPException(409, "Username is taken")
            await db.posts.update_many({"author_id": uid}, {"$set": {"author_username": u}})
            await db.comments.update_many({"author_id": uid}, {"$set": {"author_username": u}})
            await db.bans.update_many({"user_id": uid}, {"$set": {"username": u}})
        upd["username"] = u
        upd["username_set"] = True
    if upd:
        await db.users.update_one({"user_id": member["user_id"]}, {"$set": upd})
    return await me(await current_member_by_id(member["user_id"]))

USERNAME_RULE = "Username must start with a letter, be 3-20 characters, and use only letters, numbers and hyphens (-)"

@api.get("/username/suggest")
async def suggest_username(member: dict = Depends(current_member)):
    return {"username": await random_username()}

@api.get("/username/check")
async def check_username(u: str, member: dict = Depends(current_member)):
    u = u.strip().lower()
    if u == member["username"]:
        return {"available": True, "valid": True}
    if not valid_username(u):
        return {"available": False, "valid": False, "message": USERNAME_RULE}
    taken = bool(await db.users.find_one({"username": u}, {"_id": 1}))
    return {"available": not taken, "valid": True, "message": "Username is taken" if taken else ""}

async def current_member_by_id(uid):
    m = await db.users.find_one({"user_id": uid}, {"_id": 0})
    return {**m, "role": effective_role(m.get("role"))}

async def profile_target(username: str):
    u = await db.users.find_one({"username": username.lower()}, {"_id": 0})
    if not u:
        raise HTTPException(404, "User not found")
    return u

@api.get("/u/{username}")
async def profile(username: str, member: Optional[dict] = Depends(optional_member)):
    u = await profile_target(username)
    mods = await db.communities.find({"moderators": u["user_id"], "archived": {"$ne": True}}, {"_id": 0, "name": 1}).to_list(10)
    owns = await db.communities.find({"owner_id": u["user_id"], "archived": {"$ne": True}}, {"_id": 0, "name": 1}).to_list(20)
    return public_user(u) | {"is_me": bool(member and member["user_id"] == u["user_id"]),
                             "moderates": [m["name"] for m in mods], "owns": [o["name"] for o in owns],
                             "post_count": await db.posts.count_documents({"author_id": u["user_id"], "deleted": {"$ne": True}, "removed": {"$ne": True}}),
                             "comment_count": await db.comments.count_documents({"author_id": u["user_id"], "deleted": {"$ne": True}, "removed": {"$ne": True}})}

def can_see(u, member, flag):
    return u.get(flag, True) or (member and (member["user_id"] == u["user_id"] or member["role"] == "admin"))

@api.get("/u/{username}/posts")
async def profile_posts(username: str, member: Optional[dict] = Depends(optional_member)):
    u = await profile_target(username)
    if not can_see(u, member, "posts_public"):
        raise HTTPException(403, "This user keeps their post history private")
    posts = await db.posts.find({"author_id": u["user_id"], "deleted": {"$ne": True}, "removed": {"$ne": True}},
                                POST_PROJ).sort("created_at", -1).to_list(100)
    return await decorate_posts(posts, member)

@api.get("/u/{username}/comments")
async def profile_comments(username: str, member: Optional[dict] = Depends(optional_member)):
    u = await profile_target(username)
    if not can_see(u, member, "comments_public"):
        raise HTTPException(403, "This user keeps their comment history private")
    return await db.comments.find({"author_id": u["user_id"], "deleted": {"$ne": True}, "removed": {"$ne": True}},
                                  {"_id": 0}).sort("created_at", -1).to_list(100)

@api.get("/users/suggest")
async def user_suggest(q: str = Query("", max_length=20)):
    q = q.strip().lower()
    if not q:
        return []
    users = await db.users.find({"username": {"$regex": "^" + re.escape(q)}, "user_id": {"$ne": "system"}},
                                PUBLIC_USER).sort("aura", -1).limit(6).to_list(6)
    return [{"username": u["username"], "avatar_color": u.get("avatar_color"), "aura": u.get("aura", 0)} for u in users]

@api.get("/leaderboard")
async def leaderboard(community: str = ""):
    q = {"user_id": {"$ne": "system"}}
    if community:
        cid = (await community_by_name(community))["id"]
        q["user_id"] = {"$in": [m["user_id"] async for m in db.memberships.find({"community_id": cid}, {"user_id": 1})]}
    users = await db.users.find(q, PUBLIC_USER).sort("aura", -1).limit(10).to_list(10)
    return [public_user(u) for u in users]

# ---------- notifications / search ----------
@api.get("/notifications")
async def notifications(member: dict = Depends(current_member)):
    return await db.notifications.find({"user_id": member["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)

@api.post("/notifications/read-all")
async def read_all(member: dict = Depends(current_member)):
    await db.notifications.update_many({"user_id": member["user_id"]}, {"$set": {"read": True}})
    return {"ok": True}

@api.get("/search")
async def search(q: str = Query(min_length=1, max_length=100), member: Optional[dict] = Depends(optional_member)):
    rx = {"$regex": re.escape(q.strip()), "$options": "i"}
    posts = await db.posts.find({"$or": [{"title": rx}, {"body": rx}], "removed": {"$ne": True}, "deleted": {"$ne": True}},
                                POST_PROJ).sort("score", -1).limit(25).to_list(25)
    comms = await db.communities.find({"$or": [{"name": rx}, {"title": rx}, {"topic": rx}, {"description": rx}],
                                       "archived": {"$ne": True}}, {"_id": 0}).limit(10).to_list(10)
    users = await db.users.find({"username": rx, "user_id": {"$ne": "system"}}, PUBLIC_USER).limit(10).to_list(10)
    return {"posts": await decorate_posts(posts, member), "communities": await enrich_communities(comms, member),
            "users": [public_user(u) for u in users]}

# ---------- community team (owner + moderators) ----------
async def set_moderator(c: dict, username: str, actor: dict):
    u = await db.users.find_one({"username": username.strip().lower().removeprefix("u/")}, {"_id": 0})
    if not u or u["user_id"] == "system":
        raise HTTPException(404, "User not found")
    if u["user_id"] == c.get("owner_id"):
        raise HTTPException(400, "The owner already has full moderator powers")
    if u["user_id"] in c["moderators"]:
        return {"ok": True}
    if len(c["moderators"]) >= MAX_MODS:
        raise HTTPException(400, "A community can have at most 3 moderators")
    if await db.bans.find_one({"community_id": c["id"], "user_id": u["user_id"]}):
        raise HTTPException(400, "This user is banned from the community")
    res = await db.communities.update_one({"id": c["id"], f"moderators.{MAX_MODS - 1}": {"$exists": False}},
                                          {"$addToSet": {"moderators": u["user_id"]}})
    if not res.modified_count:
        raise HTTPException(400, "A community can have at most 3 moderators")
    r = await db.memberships.update_one({"user_id": u["user_id"], "community_id": c["id"]}, {"$setOnInsert": {"joined_at": iso()}}, upsert=True)
    if r.upserted_id:
        await db.communities.update_one({"id": c["id"]}, {"$inc": {"member_count": 1}})
    await mod_log(c, actor, "add moderator", f"u/{u['username']}")
    await notify(u["user_id"], f"u/{actor['username']} made you a moderator of k/{c['name']}.", "/mod", "mod")
    return {"ok": True}

async def unset_moderator(c: dict, user_id: str, actor: dict):
    if user_id not in c["moderators"]:
        return {"ok": True}
    u = await db.users.find_one({"user_id": user_id}, {"_id": 0, "username": 1}) or {"username": "?"}
    await db.communities.update_one({"id": c["id"]}, {"$pull": {"moderators": user_id}})
    await mod_log(c, actor, "remove moderator", f"u/{u['username']}")
    await notify(user_id, f"You are no longer a moderator of k/{c['name']}.", f"/k/{c['name']}", "mod")
    return {"ok": True}

async def owned_community(name: str, member: dict) -> dict:
    c = await community_by_name(name)
    if not is_owner(member, c):
        raise HTTPException(403, "Only the community owner can do this")
    return c

class RuleIn(BaseModel):
    title: str = Field(min_length=2, max_length=100)
    description: str = Field(default="", max_length=500)

class RulesIn(BaseModel):
    rules: List[RuleIn] = Field(max_length=15)

@api.get("/communities/{name}/rules")
async def get_rules(name: str):
    return (await community_by_name(name)).get("rules", [])

@api.put("/communities/{name}/rules")
async def put_rules(name: str, body: RulesIn, member: dict = Depends(current_member)):
    c = await owned_community(name, member)
    rules = [{"title": r.title.strip(), "description": r.description.strip()} for r in body.rules]
    if any(len(r["title"]) < 2 for r in rules):
        raise HTTPException(400, "Each rule needs a title of at least 2 characters")
    await db.communities.update_one({"id": c["id"]}, {"$set": {"rules": rules}})
    await mod_log(c, member, "update rules", f"{len(rules)} rules")
    return rules

class AppearanceIn(BaseModel):
    color: Optional[str] = None
    icon: Optional[str] = None

class OwnerModeIn(BaseModel):
    enabled: bool

class CommunityDescriptionIn(BaseModel):
    description: str = Field(max_length=500)

@api.put("/communities/{name}/description")
async def put_community_description(name: str, body: CommunityDescriptionIn, member: dict = Depends(current_member)):
    c = await community_by_name(name)
    description = body.description.strip()
    if len(description) < 10:
        raise HTTPException(400, "Description must be at least 10 characters")
    result = await db.communities.update_one(
        {"id": c["id"], "owner_id": member["user_id"], "archived": {"$ne": True}},
        {"$set": {"description": description}},
    )
    if not result.matched_count:
        raise HTTPException(403, "Only the community owner can edit the description")
    return {"description": description}

@api.put("/communities/{name}/mature-posts")
async def put_mature_posts(name: str, body: OwnerModeIn, member: dict = Depends(current_member)):
    c = await community_by_name(name)
    result = await db.communities.update_one(
        {"id": c["id"], "owner_id": member["user_id"], "archived": {"$ne": True}},
        {"$set": {"allow_mature_posts": body.enabled}},
    )
    if not result.matched_count:
        raise HTTPException(403, "Only the community owner can change the mature posts setting")
    return {"allow_mature_posts": body.enabled}

@api.put("/communities/{name}/owner-mode")
async def put_owner_mode(name: str, body: OwnerModeIn, member: dict = Depends(current_member)):
    c = await community_by_name(name)
    result = await db.communities.update_one(
        {"id": c["id"], "owner_id": member["user_id"], "archived": {"$ne": True}},
        {"$set": {"owner_mode": body.enabled}},
    )
    if not result.matched_count:
        raise HTTPException(403, "Only the community owner can change owner mode")
    return {"owner_mode": body.enabled}

@api.put("/communities/{name}/appearance")
async def put_appearance(name: str, body: AppearanceIn, member: dict = Depends(current_member)):
    c = await owned_community(name, member)
    if body.color is not None and body.color not in COLORS:
        raise HTTPException(400, "Pick one of the available colours")
    if body.icon is not None and body.icon not in ICONS:
        raise HTTPException(400, "Pick one of the available icons")
    changes = body.model_dump(exclude_none=True)
    if not changes:
        raise HTTPException(400, "Choose a colour or icon")
    await db.communities.update_one({"id": c["id"]}, {"$set": changes})
    await mod_log(c, member, "change appearance", ", ".join(changes.values()))
    return changes

@api.post("/communities/{name}/moderators")
async def owner_add_mod(name: str, body: ModIn, member: dict = Depends(current_member)):
    return await set_moderator(await owned_community(name, member), body.username, member)

@api.delete("/communities/{name}/moderators/{user_id}")
async def owner_remove_mod(name: str, user_id: str, member: dict = Depends(current_member)):
    return await unset_moderator(await owned_community(name, member), user_id, member)

# ---------- moderator dashboard ----------
async def mod_community(cid: str, member: dict) -> dict:
    c = await db.communities.find_one({"id": cid}, {"_id": 0})
    if not c or not is_mod(member, c):
        raise HTTPException(403, "Moderators only")
    return c

async def mod_log(c, member, action, detail):
    await db.mod_logs.insert_one({"id": new_id(), "community_id": c["id"], "actor": member["username"],
                                  "action": action, "detail": detail, "created_at": iso()})

@api.get("/mod/communities")
async def mod_communities(member: dict = Depends(current_member)):
    q = {"archived": {"$ne": True}} if member["role"] == "admin" else team_query(member["user_id"])
    items = await db.communities.find(q, {"_id": 0}).sort("name", 1).to_list(500)
    for c in items:
        c["open_reports"] = await db.reports.count_documents({"community_id": c["id"], "status": "open"})
    return items

async def populate_report_targets(reports, member):
    for r in reports:
        is_post = r["target_type"] == "post"
        coll = db.posts if is_post else db.comments
        t = await coll.find_one(
            {"id": r["target_id"], "community_id": r["community_id"], "deleted": {"$ne": True}},
            {"_id": 0, "title": 1, "body": 1, "author_username": 1, "removed": 1, "post_id": 1, "id": 1,
             "community_name": 1, "admin_restored": 1, "post_appeal.status": 1},
        )
        protected = False
        if is_post and t:
            appeal = t.pop("post_appeal", None) or {}
            protected = t.get("admin_restored") is True or appeal.get("status") == "restored"
        r["requires_admin_removal"] = protected
        r["can_remove"] = bool(t and not t.get("removed") and (not protected or member["role"] == "admin"))
        r["target"] = t


@api.get("/mod/{cid}/overview")
async def mod_overview(cid: str, member: dict = Depends(current_member)):
    c = await mod_community(cid, member)
    reports = await db.reports.find({"community_id": cid, "status": "open"}, {"_id": 0}).sort("created_at", -1).to_list(200)
    await populate_report_targets(reports, member)
    active = {"community_id": cid, "deleted": {"$ne": True}}
    pending_posts = await db.posts.find({**active, "publication_review": "pending"}, POST_PROJ).sort("created_at", 1).to_list(100)
    posts = await db.posts.find({**active, "publication_review": {"$nin": ["pending", "rejected"]}}, POST_PROJ).sort("created_at", -1).to_list(100)
    comments = await db.comments.find({"community_id": cid, "deleted": {"$ne": True}}, {"_id": 0}).sort("created_at", -1).to_list(100)
    bans = await db.bans.find({"community_id": cid}, {"_id": 0}).to_list(500)
    logs = await db.mod_logs.find({"community_id": cid}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return {"community": c, "reports": reports, "posts": posts, "pending_posts": pending_posts,
            "comments": comments, "bans": bans, "logs": logs}

class PublicationReviewIn(BaseModel):
    decision: Literal["approve", "approve_mature", "reject"]

async def publication_duplicate(cid, draft):
    matches = [{"title_key": draft["title_key"]}]
    if draft.get("url"):
        matches.append({"url": draft["url"]})
    return await db.posts.find_one(
        {"community_id": cid, "created_at": {"$gte": iso(now() - timedelta(hours=48))},
         "removed": {"$ne": True}, "deleted": {"$ne": True}, "$or": matches},
        {"_id": 1},
    )


@api.post("/mod/{cid}/pending-posts/{post_id}")
async def review_pending_post(cid: str, post_id: str, body: PublicationReviewIn, member: dict = Depends(current_member)):
    c = await mod_community(cid, member)
    pending = {"id": post_id, "community_id": cid, "publication_review": "pending", "deleted": {"$ne": True}}
    approved = body.decision != "reject"
    changes = {"publication_review": "approved" if approved else "rejected", "removed": not approved}
    if approved:
        draft = await db.posts.find_one(pending, {"title_key": 1, "url": 1})
        if not draft:
            raise HTTPException(409, "This post is no longer awaiting approval.")
        if await publication_duplicate(cid, draft):
            raise HTTPException(409, "A post with this title or link was already published in the last 48 hours.")
        published_at = iso()
        changes.update(mature=body.decision == "approve_mature", created_at=published_at, hot=hot_rank(0, published_at))
    post = await db.posts.find_one_and_update(pending, {"$set": changes})
    if not post:
        raise HTTPException(409, "This post is no longer awaiting approval.")
    decision = changes["publication_review"]
    await mod_log(c, member, f"{decision} pending post", post_id)
    await notify(post["author_id"], f"Your submission in k/{c['name']} was {decision}.",
                 f"/k/{c['name']}/post/{post_id}", "mod")
    return {"status": decision}

class ReasonIn(BaseModel):
    reason: str = Field(default="", max_length=300)

async def _mod_target(kind, tid, member):
    coll = db.posts if kind == "post" else db.comments
    t = await coll.find_one({"id": tid}, {"_id": 0})
    if not t:
        raise HTTPException(404, "Not found")
    return coll, t, await mod_community(t["community_id"], member)

@api.post("/mod/content/{kind}/{tid}/{action}")
async def mod_action(kind: str, tid: str, action: str, body: ReasonIn, member: dict = Depends(current_member)):
    if kind not in ("post", "comment") or action not in ("remove", "restore", "pin", "unpin"):
        raise HTTPException(400, "Invalid action")
    if kind == "comment" and action in ("pin", "unpin"):
        raise HTTPException(400, "Invalid action")
    coll, t, c = await _mod_target(kind, tid, member)
    reason = body.reason.strip()
    upd = {"remove": {"removed": True, "removed_at": iso(), "removed_reason": reason, "removed_by": member["username"]},
           "restore": {"removed": False, "removed_at": None, "removed_reason": ""},
           "pin": {"pinned": True}, "unpin": {"pinned": False}}[action]
    query = {"id": tid}
    update = {"$set": upd}
    if kind == "post" and action == "remove":
        if not reason:
            raise HTTPException(422, "Enter a reason for removing this post.")
        query.update({"removed": {"$ne": True}, "deleted": {"$ne": True}})
        if member["role"] != "admin":
            query["$nor"] = ADMIN_RESTORED_CONDITIONS
        elif (t.get("post_appeal") or {}).get("status") == "restored":
            upd["admin_restored"] = True
        update["$unset"] = {"post_appeal": ""}
    if kind == "post" and action == "restore":
        query.update({"removed": True, "deleted": {"$ne": True}, "publication_review": {"$nin": ["pending", "rejected"]}})
        if member["role"] != "admin":
            query["post_appeal.status"] = {"$ne": "upheld"}
    changed = await coll.update_one(query, update)
    if not changed.matched_count:
        if kind == "post" and action == "remove" and member["role"] != "admin":
            protected = await coll.find_one(
                {"id": tid, "$or": ADMIN_RESTORED_CONDITIONS},
                {"_id": 1},
            )
            if protected:
                raise HTTPException(403, "The Kaments team restored this post on appeal. Only a site admin can remove it.")
        raise HTTPException(409, "The post cannot be changed in its current moderation state.")
    await db.reports.update_many({"target_id": tid, "status": "open"}, {"$set": {"status": "resolved"}})
    label = t.get("title") or t.get("body", "")[:60]
    await mod_log(c, member, f"{action} {kind}", f"\"{label}\" by u/{t['author_username']} {body.reason}".strip())
    if action == "remove":
        await notify(t["author_id"], f"Your {kind} in k/{c['name']} was removed by moderators. {body.reason}".strip(),
                     f"/k/{c['name']}/post/{t['id']}" if kind == "post" else f"/k/{c['name']}", "mod")
    return {"ok": True}

@api.post("/mod/reports/{rid}/dismiss")
async def dismiss_report(rid: str, member: dict = Depends(current_member)):
    r = await db.reports.find_one({"id": rid}, {"_id": 0})
    if not r:
        raise HTTPException(404, "Not found")
    c = await mod_community(r["community_id"], member)
    changed = await db.reports.update_one({"id": rid, "status": "open"}, {"$set": {"status": "dismissed"}})
    if changed.modified_count:
        await mod_log(c, member, "dismiss report", r["reason"])
    return {"ok": True}

class BanIn(BaseModel):
    username: str
    reason: str = Field(default="", max_length=300)

@api.post("/mod/{cid}/bans")
async def ban_user(cid: str, body: BanIn, member: dict = Depends(current_member)):
    c = await mod_community(cid, member)
    u = await db.users.find_one({"username": body.username.strip().lower().removeprefix("u/")}, {"_id": 0})
    if not u:
        raise HTTPException(404, "User not found")
    if u["user_id"] in c["moderators"] or u["user_id"] == c.get("owner_id") or effective_role(u.get("role")) == "admin":
        raise HTTPException(400, "The owner, moderators and admins can't be banned")
    await db.bans.update_one({"community_id": cid, "user_id": u["user_id"]},
                             {"$set": {"username": u["username"], "reason": body.reason, "by": member["username"], "at": iso()}},
                             upsert=True)
    await mod_log(c, member, "ban user", f"u/{u['username']} {body.reason}")
    await notify(u["user_id"], f"You were banned from k/{c['name']}. {body.reason}".strip(), f"/k/{c['name']}", "mod")
    return {"ok": True}

@api.delete("/mod/{cid}/bans/{user_id}")
async def unban_user(cid: str, user_id: str, member: dict = Depends(current_member)):
    c = await mod_community(cid, member)
    b = await db.bans.find_one_and_delete({"community_id": cid, "user_id": user_id})
    if b:
        await mod_log(c, member, "unban user", f"u/{b['username']}")
    return {"ok": True}

# ---------- admin ----------
admin_only = require_role("admin")

class AppealIn(BaseModel):
    reason: str = Field(min_length=1, max_length=2000)


class AppealReviewIn(BaseModel):
    decision: Literal["restore", "uphold"]
    note: str = Field(default="", max_length=1000)


def appeal_status(post):
    appeal = post.get("post_appeal")
    if appeal and appeal["status"] == "pending" and not post.get("removed"):
        return {**appeal, "status": "closed"}
    return appeal


@api.get("/me/removed-posts")
async def list_removed_posts(member: dict = Depends(current_member)):
    return await db.posts.find(
        {"author_id": member["user_id"], "removed": True, "deleted": {"$ne": True},
         "publication_review": {"$nin": ["pending", "rejected"]}},
        {"_id": 0, "id": 1, "title": 1, "community_name": 1, "removed_reason": 1, "removed_at": 1,
         "post_appeal.status": 1},
    ).sort("removed_at", DESCENDING).limit(100).to_list(100)


@api.get("/posts/{post_id}/appeal")
async def read_appeal(post_id: str, member: dict = Depends(current_member)):
    post = await db.posts.find_one(
        {"id": post_id, "author_id": member["user_id"], "deleted": {"$ne": True}},
        {"_id": 0, "removed": 1, "removed_reason": 1, "post_appeal": 1, "publication_review": 1},
    )
    if not post:
        raise HTTPException(404, "Post not found")
    return {"can_appeal": bool(post.get("removed") and not post.get("post_appeal")
                               and post.get("publication_review") not in ("pending", "rejected")),
            "removal_reason": post.get("removed_reason", ""), "appeal": appeal_status(post)}


@api.post("/posts/{post_id}/appeal", status_code=201)
async def create_appeal(post_id: str, body: AppealIn, member: dict = Depends(current_member)):
    reason = body.reason.strip()
    if not reason:
        raise HTTPException(422, "Explain why the post should be restored.")
    post = await db.posts.find_one({"id": post_id, "author_id": member["user_id"], "deleted": {"$ne": True}})
    if not post:
        raise HTTPException(404, "Post not found")
    appeal = {"id": new_id(), "status": "pending", "reason": reason, "submitted_at": iso(),
              "removal_reason": post.get("removed_reason", ""), "removed_by": post.get("removed_by", "")}
    # Guard the removal version so an appeal cannot attach after a concurrent restore/re-removal.
    updated = await db.posts.update_one(
        {"id": post_id, "author_id": member["user_id"], "removed": True,
         "removed_at": post.get("removed_at"), "deleted": {"$ne": True}, "post_appeal": {"$exists": False},
         "publication_review": {"$nin": ["pending", "rejected"]}},
        {"$set": {"post_appeal": appeal}},
    )
    if not updated.matched_count:
        raise HTTPException(409, "This post is no longer eligible for a new appeal.")
    return appeal


@api.get("/admin/post-appeals")
async def admin_post_appeals(
    status: Literal["pending", "reviewed"] = "pending", skip: int = Query(0, ge=0),
    admin: dict = Depends(admin_only),
):
    projection = {"_id": 0, "id": 1, "title": 1, "body": 1, "community_name": 1,
                  "author_username": 1, "post_appeal": 1}
    if status == "pending":
        selector = {"removed": True, "post_appeal.status": "pending"}
        order = [("post_appeal.submitted_at", ASCENDING), ("id", ASCENDING)]
    else:
        selector = {"post_appeal.status": {"$in": ["restored", "upheld"]}}
        order = [("post_appeal.reviewed_at", DESCENDING), ("id", ASCENDING)]
    posts = await db.posts.find({**selector, "deleted": {"$ne": True}}, projection).sort(order).skip(skip).limit(51).to_list(51)
    return {"posts": posts[:50], "next_skip": skip + 50 if len(posts) > 50 else None}


@api.post("/admin/post-appeals/{post_id}/{appeal_id}")
async def review_post_appeal(post_id: str, appeal_id: str, body: AppealReviewIn, admin: dict = Depends(admin_only)):
    decision = "restored" if body.decision == "restore" else "upheld"
    note = body.note.strip()
    fields = {"post_appeal.status": decision, "post_appeal.reviewed_by": admin["username"],
              "post_appeal.reviewed_at": iso(), "post_appeal.note": note}
    if decision == "restored":
        fields.update(removed=False, removed_at=None, removed_reason="", removed_by="", admin_restored=True)
    post = await db.posts.find_one_and_update(
        {"id": post_id, "removed": True, "deleted": {"$ne": True},
         "post_appeal.id": appeal_id, "post_appeal.status": "pending"},
        {"$set": fields}, return_document=ReturnDocument.AFTER,
    )
    if not post:
        raise HTTPException(409, "This appeal is no longer awaiting review.")
    community = {"id": post["community_id"]}
    await mod_log(community, admin, f"appeal {decision}", post["title"])
    outcome = "Your post was restored." if decision == "restored" else "The removal of your post was upheld."
    await notify(post["author_id"], f"{outcome} {note}".strip(),
                 f"/k/{post['community_name']}/post/{post_id}", "mod")
    return {"status": decision}


@api.get("/admin/stats")
async def admin_stats(admin: dict = Depends(admin_only)):
    return {"users": await db.users.count_documents({**IN_ENV, "user_id": {"$ne": "system"}}),
            "communities": await db.communities.count_documents({"archived": {"$ne": True}}),
            "posts": await db.posts.count_documents({"deleted": {"$ne": True}, "removed": {"$ne": True}}),
            "comments": await db.comments.count_documents({"deleted": {"$ne": True}, "removed": {"$ne": True}}),
            "pending_requests": await db.community_requests.count_documents({"status": "pending"}),
            "open_reports": await db.reports.count_documents({"status": "open"}),
}

@api.get("/admin/post-reports")
async def admin_post_reports(skip: int = Query(0, ge=0), admin: dict = Depends(admin_only)):
    reports = await db.reports.find(
        {"status": "open", "target_type": "post"}, {"_id": 0},
    ).sort([("created_at", DESCENDING), ("id", ASCENDING)]).skip(skip).limit(51).to_list(51)
    page = reports[:50]
    await populate_report_targets(page, admin)
    return {"reports": page, "next_skip": skip + 50 if len(reports) > 50 else None}

@api.get("/admin/requests")
async def admin_requests(status: str = "pending", admin: dict = Depends(admin_only)):
    q = {} if status == "all" else {"status": status}
    return await db.community_requests.find(q, {"_id": 0}).sort("created_at", -1).to_list(500)

class ReviewIn(BaseModel):
    admin_note: str = Field(default="", max_length=500)

@api.post("/admin/requests/{rid}/{decision}")
async def review_request(rid: str, decision: str, body: ReviewIn, admin: dict = Depends(admin_only)):
    if decision not in ("approve", "reject"):
        raise HTTPException(400, "Invalid decision")
    r = await db.community_requests.find_one({"id": rid, "status": "pending"}, {"_id": 0})
    if not r:
        raise HTTPException(404, "Pending request not found")
    if decision == "approve":
        if conflict := await topic_conflict(r["name"], r["topic"], exclude_request=rid):
            raise HTTPException(409, conflict)
        await create_community(r["name"], r["name"], r["description"], r["topic"], created_by="admin", owner_id=r["requester_id"])
    status = "approved" if decision == "approve" else "rejected"
    await db.community_requests.update_one({"id": rid}, {"$set": {"status": status, "admin_note": body.admin_note,
                                                                 "reviewed_at": iso(), "reviewed_by": admin["username"]}})
    msg = f"Your request for k/{r['name']} was {status}." + (" You are its owner and can pick up to 3 moderators." if status == "approved" else "") + (f" Note: {body.admin_note}" if body.admin_note else "")
    await notify(r["requester_id"], msg, f"/k/{r['name']}" if status == "approved" else "/request-community", "request")
    return {"ok": True, "status": status}

class CommunityIn(BaseModel):
    name: str = Field(min_length=3, max_length=21)
    title: str = Field(default="", max_length=60)
    topic: str = Field(min_length=2, max_length=60)
    description: str = Field(min_length=10, max_length=500)
    icon: Optional[str] = None
    color: Optional[str] = None

@api.post("/admin/communities")
async def admin_create_community(body: CommunityIn, admin: dict = Depends(admin_only)):
    name = body.name.strip().lower()
    if not re.fullmatch(r"[a-z0-9_]{3,21}", name):
        raise HTTPException(400, "Name may only contain letters, numbers and underscores")
    if conflict := await topic_conflict(name, body.topic):
        raise HTTPException(409, conflict)
    c = await create_community(name, body.title or name, body.description, body.topic, "admin",
                               body.icon if body.icon in ICONS else None, body.color if body.color in COLORS else None)
    return c

class CommunityPatch(BaseModel):
    title: Optional[str] = Field(default=None, max_length=60)
    topic: Optional[str] = Field(default=None, max_length=60)
    description: Optional[str] = Field(default=None, max_length=500)
    icon: Optional[str] = None
    color: Optional[str] = None

@api.patch("/admin/communities/{cid}")
async def admin_update_community(cid: str, body: CommunityPatch, admin: dict = Depends(admin_only)):
    c = await db.communities.find_one({"id": cid}, {"_id": 0})
    if not c:
        raise HTTPException(404, "Not found")
    upd = {k: v for k, v in body.model_dump().items() if v is not None}
    if upd.get("icon") and upd["icon"] not in ICONS or upd.get("color") and upd["color"] not in COLORS:
        raise HTTPException(400, "Invalid icon or colour")
    if "topic" in upd and (conflict := await topic_conflict(c["name"], upd["topic"], exclude_community=cid)):
        raise HTTPException(409, conflict)
    await db.communities.update_one({"id": cid}, {"$set": upd})
    return await db.communities.find_one({"id": cid}, {"_id": 0})

@api.delete("/admin/communities/{cid}")
async def admin_archive_community(cid: str, admin: dict = Depends(admin_only)):
    c = await db.communities.find_one({"id": cid}, {"_id": 0})
    if not c:
        raise HTTPException(404, "Not found")
    await db.communities.update_one({"id": cid}, {"$set": {"archived": True, "moderators": [], "name": f"{c['name']}__archived_{cid[:6]}"}})
    await db.posts.update_many({"community_id": cid}, {"$set": {"removed": True, "removed_at": None}})
    return {"ok": True}

async def admin_community(cid):
    c = await db.communities.find_one({"id": cid, "archived": {"$ne": True}}, {"_id": 0})
    if not c:
        raise HTTPException(404, "Community not found")
    return c

@api.post("/admin/communities/{cid}/moderators")
async def admin_add_mod(cid: str, body: ModIn, admin: dict = Depends(admin_only)):
    return await set_moderator(await admin_community(cid), body.username, admin)

@api.delete("/admin/communities/{cid}/moderators/{user_id}")
async def admin_remove_mod(cid: str, user_id: str, admin: dict = Depends(admin_only)):
    return await unset_moderator(await admin_community(cid), user_id, admin)

@api.put("/admin/communities/{cid}/owner")
async def admin_transfer_owner(cid: str, body: ModIn, admin: dict = Depends(admin_only)):
    return await transfer_ownership(await admin_community(cid), body.username, admin)

@api.put("/communities/{name}/owner")
async def owner_transfer_owner(name: str, body: ModIn, member: dict = Depends(current_member)):
    c = await community_by_name(name)
    if c.get("owner_id") != member["user_id"]:
        raise HTTPException(403, "Only the community owner can transfer ownership")
    return await transfer_ownership(c, body.username, member)

async def transfer_ownership(c: dict, username: str, actor: dict):
    u = await db.users.find_one({"username": username.strip().lower().removeprefix("u/")}, {"_id": 0})
    if not u:
        raise HTTPException(404, "User not found")
    previous_owner = c.get("owner_id")
    if u["user_id"] == previous_owner:
        return {"ok": True}
    cid = c["id"]
    result = await db.communities.update_one(
        {"id": cid, "owner_id": previous_owner, "archived": {"$ne": True}},
        {"$set": {"owner_id": u["user_id"]}, "$pull": {"moderators": u["user_id"]}},
    )
    if not result.matched_count:
        raise HTTPException(409, "Community ownership changed. Reload the community and try again.")
    await db.bans.delete_one({"community_id": cid, "user_id": u["user_id"]})
    if u["user_id"] != "system":
        r = await db.memberships.update_one({"user_id": u["user_id"], "community_id": cid}, {"$setOnInsert": {"joined_at": iso()}}, upsert=True)
        if r.upserted_id:
            await db.communities.update_one({"id": cid}, {"$inc": {"member_count": 1}})
    await mod_log(c, actor, "transfer ownership", f"to u/{u['username']}")
    await notify(u["user_id"], f"You are now the owner of k/{c['name']}. You can pick up to 3 moderators.", f"/k/{c['name']}?tab=about", "mod")
    if previous_owner and previous_owner != "system":
        await notify(previous_owner, f"Ownership of k/{c['name']} was transferred to u/{u['username']}.", f"/k/{c['name']}", "mod")
    return {"ok": True}

@api.get("/users")
async def list_users(q: str = "", admin: dict = Depends(admin_only)):
    flt = {**IN_ENV, "user_id": {"$ne": "system"}}
    if q:
        flt["$or"] = [{"username": {"$regex": re.escape(q), "$options": "i"}}, {"email": {"$regex": re.escape(q), "$options": "i"}}]
    people = await db.users.find(flt, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return {"roles": [r for r in ROLES if RANK[r] <= RANK[admin["role"]]],
            "users": [public_user(p) | {"email": p.get("email")} for p in people]}

class RoleIn(BaseModel):
    role: str

@api.patch("/users/{user_id}/role")
async def set_role(user_id: str, body: RoleIn, admin: dict = Depends(admin_only)):
    if body.role not in ROLES or RANK[body.role] > RANK[admin["role"]]:
        raise HTTPException(status_code=403, detail="Not allowed")
    target = await db.users.find_one({"user_id": user_id, **IN_ENV}, {"_id": 0})
    if target is None:
        raise HTTPException(status_code=404, detail="Not found")
    if (effective_role(target.get("role")) == "admin" and body.role != "admin"
            and await db.users.count_documents({"role": "admin", **IN_ENV}) <= 1):
        raise HTTPException(status_code=409, detail="Keep at least one admin")
    await db.users.update_one({"user_id": user_id}, {"$set": {"role": body.role}})
    return {"user_id": user_id, "role": body.role}

# ---------- seed ----------
SEED = [
    ("webdev", "Web Development", "code", "#CCFF00", "Everything about building for the web: HTML, CSS, JS, frameworks and tooling."),
    ("battlestations", "Desk Setups", "monitor", "#FFD84D", "Show off your desk, rig and workspace setups."),
    ("streetart", "Street Art", "sparkles", "#FF7A59", "Murals, graffiti, stickers and public art from around the world."),
    ("mechkeys", "Mechanical Keyboards", "keyboard", "#7FC8FF", "Switches, keycaps, builds and everything clacky."),
    ("audiophiles", "Audio and Hi-Fi", "headphones", "#C9A7FF", "Headphones, speakers, DACs and the pursuit of great sound."),
    ("cityscenes", "City Photography", "building", "#8FE3B0", "Skylines, streets and urban photography."),
    ("askkaments", "Ask Kaments", "message", "#FFD84D", "Ask the community anything."),
    ("mumbai", "Mumbai", "map-pin", "#FFB347", "News, food, events and life in Mumbai."),
    ("pune", "Pune", "map-pin", "#FFB347", "Everything happening in Pune."),
    ("kolhapur", "Kolhapur", "hash", "#FF8FB1", "Kolhapur city news, culture and food."),
]
SEED_POSTS = [
    ("webdev", "Native CSS masonry layout lands in major browsers", "Pinterest-style grids with zero JavaScript. Are you dropping your grid library?",
     "https://images.unsplash.com/photo-1587825140708-dfaf72ae4b04?crop=entropy&cs=srgb&fm=jpg&q=85&w=1400"),
    ("mechkeys", "Finally finished my 65% build with lubed linears", "Took two weekends but the sound is worth it. Ask me anything about the build.",
     "https://images.unsplash.com/photo-1595044426077-d36d9236d54a?crop=entropy&cs=srgb&fm=jpg&q=85&w=1400"),
    ("streetart", "This alley turned into an open-air gallery overnight", "Spotted on my morning walk. Who knows the artists?",
     "https://images.unsplash.com/photo-1530406831759-15c5c0cbce8b?crop=entropy&cs=srgb&fm=jpg&q=85&w=1400"),
    ("askkaments", "Welcome to Kaments! How does Aura work?", "Aura is your reputation here. Open Settings to see how votes on your posts and comments affect your Aura. Communities are owned by the member who requested them, and owners pick up to 3 moderators.", None),
]

async def seed():
    if await db.communities.count_documents({}) > 0:
        return
    await db.users.update_one({"user_id": "system"}, {"$setOnInsert": {
        "user_id": "system", "username": "kaments_team", "display_name": "Kaments Team", "role": "member", "aura": 0,
        "post_aura": 0, "comment_aura": 0, "active_days": 0, "posts_public": True, "comments_public": True,
        "bio": "Official Kaments account", "avatar_color": "#CCFF00", "created_at": iso(), "env": None}}, upsert=True)
    ids = {}
    for name, title, icon, color, desc in SEED:
        c = await create_community(name, title, desc, title, "seed", icon, color)
        ids[name] = c["id"]
    for i, (cname, title, body, img) in enumerate(SEED_POSTS):
        created = iso(now() - timedelta(hours=3 + i * 5))
        await db.posts.insert_one({"id": new_id(), "community_id": ids[cname], "community_name": cname, "author_id": "system",
                                   "author_username": "kaments_team", "title": title, "title_key": norm(title), "body": body,
                                   "url": "", "media": [{"url": img, "type": "image"}] if img else [],
                                   "score": 0, "upvotes": 0, "downvotes": 0, "comment_count": 0, "hot": hot_rank(0, created),
                                   "pinned": False, "removed": False, "deleted": False, "created_at": created})

async def migrate_owners():
    if await db.settings.find_one({"key": "migration_owners_v1"}):
        return
    await db.communities.update_many({"owner_id": {"$exists": False}}, {"$set": {"owner_id": "system", "moderators": []}})
    async for r in db.community_requests.find({"status": "approved"}, {"_id": 0}):
        await db.communities.update_one({"name": r["name"], "owner_id": "system"}, {"$set": {"owner_id": r["requester_id"]}})
    await db.settings.update_one({"key": "migration_owners_v1"}, {"$set": {"at": iso()}}, upsert=True)

app.include_router(api)
app.include_router(auth_router)
app.include_router(messaging_router(db, current_member, notify))


@app.get("/healthz", include_in_schema=False)
async def health():
    return {"status": "ok"}


frontend_build = (ROOT_DIR.parent / "frontend" / "build").resolve()
if (frontend_build / "index.html").is_file():
    @app.get("/{path:path}", include_in_schema=False)
    def frontend(path: str):
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404, "API route not found")
        asset = (frontend_build / path).resolve()
        if not asset.is_relative_to(frontend_build):
            raise HTTPException(404, "File not found")
        if asset.is_file():
            headers = {"Cache-Control": "no-cache"} if asset.name == "index.html" else None
            return FileResponse(asset, headers=headers)
        if path.startswith("static/") or Path(path).suffix:
            raise HTTPException(404, "File not found")
        return FileResponse(frontend_build / "index.html", headers={"Cache-Control": "no-cache"})

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')

@app.on_event("startup")
async def startup():
    try:
        await client.admin.command("ping")
    except PyMongoError:
        client.close()
        raise RuntimeError(
            "Cannot connect to MongoDB. Check the connection string, database user, and network access."
        ) from None

    await init_auth(app, db)
    await init_messaging(db)
    app.state.index_task = asyncio.create_task(ensure_indexes())
    for old, new in RETIRED_ROLES.items():
        await db.users.update_many({"role": old}, {"$set": {"role": new}})
    await seed()
    await migrate_owners()
    await db.posts.update_many({"post_appeal.status": "restored", "admin_restored": {"$ne": True}},
                               {"$set": {"admin_restored": True}})
    try:
        await run_in_threadpool(init_storage)
    except Exception as e:
        logger.error(f"Storage init failed: {e}")

@app.on_event("shutdown")
async def shutdown_db_client():
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()
