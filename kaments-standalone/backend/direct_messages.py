"""Private, opt-in conversations. A pair document is the permission boundary."""

from datetime import datetime, timezone
from hashlib import sha256
from typing import Literal

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from pymongo import DESCENDING
from pymongo.errors import DuplicateKeyError


class Decision(BaseModel):
    action: Literal["accept", "decline"]


class Message(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


def pair_id(a, b):
    return sha256("\0".join(sorted((a, b))).encode()).hexdigest()


def now():
    return datetime.now(timezone.utc)


def utc_iso(value):
    return value.replace(tzinfo=timezone.utc).isoformat()


def relationship(pair, viewer):
    if not pair:
        return "none"
    blockers = pair.get("blockers", [])
    if viewer in blockers:
        return "blocked"
    if blockers:
        return "unavailable"
    state = pair.get("state", "none")
    if state in {"pending", "declined"}:
        return f"{state}_{'outgoing' if pair.get('requester') == viewer else 'incoming'}"
    return state


async def init_messaging(db):
    await db.dm_pairs.create_index([("members", 1), ("updated_at", DESCENDING)])
    await db.dm_messages.create_index([("pair", 1), ("_id", DESCENDING)])


def messaging_router(db, current_member, notify):
    router = APIRouter(prefix="/api/dm")

    async def other_user(username, viewer):
        user = await db.users.find_one(
            {"username": username.lower(), "user_id": {"$nin": [viewer, "system"]}},
            {"_id": 0, "user_id": 1, "username": 1, "avatar_color": 1},
        )
        if not user:
            raise HTTPException(404, "User not found")
        return user

    async def ensure_pair(key, uid, other_id):
        try:
            await db.dm_pairs.update_one({"_id": key}, {"$setOnInsert": {
                "members": sorted((uid, other_id)),
                "state": "none",
                "blockers": [],
                "updated_at": now(),
            }}, upsert=True)
        except DuplicateKeyError:
            # A concurrent request created this same deterministic pair.
            pass

    @router.get("")
    async def inbox(response: Response, member=Depends(current_member)):
        response.headers["Cache-Control"] = "no-store"
        uid = member["user_id"]
        pairs = await db.dm_pairs.find({"members": uid, "$or": [
            {"state": {"$in": ["pending", "accepted"]}}, {"blockers": uid}, {"has_messages": True},
        ]}).sort("updated_at", DESCENDING).limit(200).to_list(200)
        other_ids = [next(value for value in pair["members"] if value != uid) for pair in pairs]
        profiles = {profile["user_id"]: profile async for profile in db.users.find(
            {"user_id": {"$in": other_ids}}, {"_id": 0, "user_id": 1, "username": 1, "avatar_color": 1}
        )}
        return [{"user": profiles[other_id], "state": relationship(pair, uid),
                 "updated_at": utc_iso(pair["updated_at"])}
                for pair, other_id in zip(pairs, other_ids) if other_id in profiles]

    @router.get("/{username}")
    async def conversation(username: str, response: Response, before: str | None = None, member=Depends(current_member)):
        response.headers["Cache-Control"] = "no-store"
        uid = member["user_id"]
        other = await other_user(username, uid)
        key = pair_id(uid, other["user_id"])
        pair = await db.dm_pairs.find_one({"_id": key})
        query = {"pair": key}
        if before:
            if not ObjectId.is_valid(before):
                raise HTTPException(400, "Invalid message cursor")
            query["_id"] = {"$lt": ObjectId(before)}
        rows = await db.dm_messages.find(query).sort("_id", DESCENDING).limit(51).to_list(51) if pair else []
        return {
            "user": other, "state": relationship(pair, uid),
            "messages": [{"id": str(row["_id"]), "mine": row["sender"] == uid,
                          "body": row["body"], "created_at": utc_iso(row["created_at"])}
                         for row in reversed(rows[:50])],
            "older": str(rows[49]["_id"]) if len(rows) > 50 else None,
        }

    @router.post("/{username}/request")
    async def request_chat(username: str, member=Depends(current_member)):
        uid = member["user_id"]
        other = await other_user(username, uid)
        key = pair_id(uid, other["user_id"])
        await ensure_pair(key, uid, other["user_id"])
        changed = await db.dm_pairs.update_one(
            {"_id": key, "blockers": [], "$or": [
                {"state": "none"}, {"state": "declined", "requester": {"$ne": uid}},
            ]},
            {"$set": {"state": "pending", "requester": uid, "updated_at": now()}},
        )
        if not changed.modified_count:
            pair = await db.dm_pairs.find_one({"_id": key})
            if relationship(pair, uid) == "pending_outgoing":
                return {"state": "pending_outgoing"}
            raise HTTPException(409, "A new message request cannot be sent right now.")
        await notify(other["user_id"], f"u/{member['username']} sent you a message request.",
                     f"/messages/{member['username']}", "dm_request")
        return {"state": "pending_outgoing"}

    @router.post("/{username}/decision")
    async def decide(username: str, body: Decision, member=Depends(current_member)):
        uid = member["user_id"]
        other = await other_user(username, uid)
        state = "accepted" if body.action == "accept" else "declined"
        changed = await db.dm_pairs.update_one(
            {"_id": pair_id(uid, other["user_id"]), "state": "pending",
             "requester": other["user_id"], "blockers": []},
            {"$set": {"state": state, "updated_at": now()}},
        )
        if not changed.modified_count:
            raise HTTPException(409, "This message request is no longer available.")
        return {"state": state}

    @router.post("/{username}/block")
    async def block(username: str, member=Depends(current_member)):
        uid = member["user_id"]
        other = await other_user(username, uid)
        key = pair_id(uid, other["user_id"])
        await ensure_pair(key, uid, other["user_id"])
        await db.dm_pairs.update_one({"_id": key}, {
            "$addToSet": {"blockers": uid},
            "$set": {"state": "none", "updated_at": now()}, "$unset": {"requester": ""},
        })
        return {"state": "blocked"}

    @router.delete("/{username}/block")
    async def unblock(username: str, member=Depends(current_member)):
        uid = member["user_id"]
        other = await other_user(username, uid)
        await db.dm_pairs.update_one(
            {"_id": pair_id(uid, other["user_id"]), "blockers": uid},
            {"$pull": {"blockers": uid}, "$set": {"updated_at": now()}},
        )
        return Response(status_code=204)

    @router.post("/{username}/messages", status_code=201)
    async def send(username: str, body: Message, member=Depends(current_member)):
        uid = member["user_id"]
        other = await other_user(username, uid)
        text = body.body.strip()
        if not text:
            raise HTTPException(422, "Write a message first.")
        key = pair_id(uid, other["user_id"])
        message_id = ObjectId()
        timestamp = now()

        async def write(session):
            # Updating the pair and inserting the message in one transaction
            # serializes sending against a concurrent block on this same pair.
            allowed = await db.dm_pairs.update_one(
                {"_id": key, "state": "accepted", "blockers": []},
                {"$inc": {"message_count": 1}, "$set": {"updated_at": timestamp, "has_messages": True}},
                session=session,
            )
            if not allowed.matched_count:
                raise HTTPException(403, "An accepted message request is required.")
            await db.dm_messages.insert_one({
                "_id": message_id, "pair": key, "sender": uid, "body": text, "created_at": timestamp,
            }, session=session)

        async with await db.client.start_session() as session:
            await session.with_transaction(write)
        return {"id": str(message_id), "mine": True, "body": text, "created_at": timestamp}

    return router
