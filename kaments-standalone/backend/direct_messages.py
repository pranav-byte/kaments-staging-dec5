"""Private, opt-in conversations. Delivery requires an enabled account on both sides."""

from datetime import datetime, timezone
from hashlib import sha256
import logging
from pathlib import PurePosixPath
from typing import Literal
from urllib.parse import quote

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from pymongo import DESCENDING
from pymongo.errors import DuplicateKeyError
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile as ParsedUpload
from starlette.formparsers import MultiPartException, MultiPartParser

if __package__:
    from .storage import delete_private_attachment, private_attachment_url, put_private_attachment
else:
    from storage import delete_private_attachment, private_attachment_url, put_private_attachment


MAX_ATTACHMENT = 200_000_000
MAX_MULTIPART = MAX_ATTACHMENT + 64 * 1024
MEDIA_TYPES = {
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
    ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif",
    ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime",
}
DOCUMENT_TYPES = {
    ".pdf", ".txt", ".csv", ".md", ".rtf", ".doc", ".docx", ".xls",
    ".xlsx", ".ppt", ".pptx", ".odt", ".ods", ".odp",
}


class AttachmentTooLarge(MultiPartException):
    pass


class AttachmentParser(MultiPartParser):
    def on_part_data(self, data, start, end):
        part = self._current_part
        if part.file is None and len(part.data) + end - start > 16_000:
            raise MultiPartException("Message caption is too large.")
        super().on_part_data(data, start, end)


async def bounded_upload(request):
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > MAX_MULTIPART:
            raise AttachmentTooLarge("Attachments must be 200 MB or smaller.")
        yield chunk


def serialize_message(row, viewer):
    message = {
        "id": str(row["_id"]), "mine": row["sender"] == viewer,
        "body": row["body"], "created_at": utc_iso(row["created_at"]),
    }
    if attachment := row.get("attachment"):
        message["attachment"] = {key: attachment[key] for key in ("name", "size", "kind")}
    return message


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
            {"_id": 0, "user_id": 1, "username": 1, "avatar_color": 1, "dm_enabled": 1},
        )
        if not user:
            raise HTTPException(404, "User not found")
        return user

    def dm_pause(member, other):
        if member.get("dm_enabled") is False:
            return "viewer"
        if other.get("dm_enabled") is False:
            return "recipient"
        return None

    def check_dm_enabled(member, other):
        if dm_pause(member, other):
            raise HTTPException(403, "Direct messaging is turned off for this conversation.")

    async def with_dm_enabled(uid, other_id, operation):
        async def write(session):
            # Write the same user documents as the settings endpoint so a concurrent
            # privacy change conflicts with delivery and is rechecked on retry.
            enabled = await db.users.update_many(
                {"user_id": {"$in": [uid, other_id]}, "dm_enabled": {"$ne": False}},
                {"$inc": {"dm_write_version": 1}}, session=session,
            )
            if enabled.matched_count != 2:
                raise HTTPException(403, "Direct messaging is turned off for this conversation.")
            return await operation(session)

        async with await db.client.start_session() as session:
            return await session.with_transaction(write)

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
            "user": {key: value for key, value in other.items() if key != "dm_enabled"},
            "state": relationship(pair, uid), "dm_pause": dm_pause(member, other),
            "messages": [serialize_message(row, uid) for row in reversed(rows[:50])],
            "older": str(rows[49]["_id"]) if len(rows) > 50 else None,
        }

    @router.post("/{username}/request")
    async def request_chat(username: str, member=Depends(current_member)):
        uid = member["user_id"]
        other = await other_user(username, uid)
        check_dm_enabled(member, other)
        other_id = other["user_id"]
        key = pair_id(uid, other_id)
        await ensure_pair(key, uid, other_id)

        async def write(session):
            changed = await db.dm_pairs.update_one(
                {"_id": key, "blockers": [], "$or": [
                    {"state": "none"}, {"state": "declined", "requester": {"$ne": uid}},
                ]},
                {"$set": {"state": "pending", "requester": uid, "updated_at": now()}},
                session=session,
            )
            if changed.modified_count:
                return True
            pair = await db.dm_pairs.find_one({"_id": key}, session=session)
            if relationship(pair, uid) == "pending_outgoing":
                return False
            raise HTTPException(409, "A new message request cannot be sent right now.")

        if not await with_dm_enabled(uid, other_id, write):
            return {"state": "pending_outgoing"}
        await notify(other["user_id"], f"u/{member['username']} sent you a message request.",
                     f"/messages/{member['username']}", "dm_request")
        return {"state": "pending_outgoing"}

    @router.post("/{username}/decision")
    async def decide(username: str, body: Decision, member=Depends(current_member)):
        uid = member["user_id"]
        other = await other_user(username, uid)
        state = "accepted" if body.action == "accept" else "declined"
        other_id = other["user_id"]

        async def write(session=None):
            changed = await db.dm_pairs.update_one(
                {"_id": pair_id(uid, other_id), "state": "pending",
                 "requester": other_id, "blockers": []},
                {"$set": {"state": state, "updated_at": now()}}, session=session,
            )
            if not changed.modified_count:
                raise HTTPException(409, "This message request is no longer available.")

        if state == "accepted":
            await with_dm_enabled(uid, other_id, write)
        else:
            await write()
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

    async def write_message(uid, other_id, text, message_id, attachment=None):
        key = pair_id(uid, other_id)
        timestamp = now()
        row = {"_id": message_id, "pair": key, "sender": uid, "body": text, "created_at": timestamp}
        if attachment:
            row["attachment"] = attachment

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
            await db.dm_messages.insert_one(row, session=session)

        await with_dm_enabled(uid, other_id, write)
        return serialize_message(row, uid)

    @router.post("/{username}/messages", status_code=201)
    async def send(username: str, body: Message, member=Depends(current_member)):
        uid = member["user_id"]
        other = await other_user(username, uid)
        text = body.body.strip()
        if not text:
            raise HTTPException(422, "Write a message first.")
        check_dm_enabled(member, other)
        return await write_message(uid, other["user_id"], text, ObjectId())

    @router.post("/{username}/attachments", status_code=201)
    async def send_attachment(username: str, request: Request, member=Depends(current_member)):
        uid = member["user_id"]
        other = await other_user(username, uid)
        check_dm_enabled(member, other)
        key = pair_id(uid, other["user_id"])
        if not await db.dm_pairs.find_one({"_id": key, "state": "accepted", "blockers": []}, {"_id": 1}):
            raise HTTPException(403, "An accepted message request is required.")
        if request.headers.get("content-type", "").split(";", 1)[0].lower() != "multipart/form-data":
            raise HTTPException(415, "Upload a file as multipart form data.")
        try:
            form = await AttachmentParser(request.headers, bounded_upload(request), max_files=1, max_fields=1).parse()
        except AttachmentTooLarge as exc:
            raise HTTPException(413, exc.message) from exc
        except MultiPartException as exc:
            raise HTTPException(400, "Invalid attachment upload.") from exc
        try:
            file = form.get("file")
            caption = form.get("body", "")
            if not isinstance(file, ParsedUpload) or not file.size:
                raise HTTPException(422, "Choose a non-empty file.")
            if file.size > MAX_ATTACHMENT:
                raise HTTPException(413, "Attachments must be 200 MB or smaller.")
            if not isinstance(caption, str) or len(caption) > 4000:
                raise HTTPException(422, "Messages must be 4,000 characters or fewer.")
            name = PurePosixPath((file.filename or "").replace(chr(92), "/")).name
            extension = PurePosixPath(name).suffix.lower()
            content_type = MEDIA_TYPES.get(extension)
            if not content_type and extension not in DOCUMENT_TYPES:
                raise HTTPException(415, "Choose a supported image, video, or document.")
            name = "".join(char for char in name if char.isprintable())
            name = name[-240:]
            kind = content_type.split("/")[0] if content_type else "document"
            disposition = "inline" if content_type else "attachment"
            message_id = ObjectId()
            path = f"kaments/private-dm/{key}/{message_id}"
            await run_in_threadpool(
                put_private_attachment, path, file.file, file.size,
                content_type or "application/octet-stream", f"{disposition}; filename*=UTF-8''{quote(name, safe='')}",
            )
            attachment = {"name": name, "size": file.size, "kind": kind, "path": path}
            try:
                return await write_message(uid, other["user_id"], caption.strip(), message_id, attachment)
            except HTTPException:
                # A block or privacy change can reject delivery during upload.
                try:
                    await run_in_threadpool(delete_private_attachment, path)
                except Exception:
                    logging.getLogger(__name__).exception("Failed to remove rejected DM attachment")
                raise
        finally:
            await form.close()

    @router.get("/{username}/attachments/{message_id}")
    async def attachment_link(username: str, message_id: str, response: Response, member=Depends(current_member)):
        uid = member["user_id"]
        other = await other_user(username, uid)
        row = None
        if ObjectId.is_valid(message_id):
            row = await db.dm_messages.find_one({
                "_id": ObjectId(message_id), "pair": pair_id(uid, other["user_id"]), "attachment": {"$exists": True},
            }, {"attachment.path": 1})
        if not row:
            raise HTTPException(404, "Attachment not found")
        response.headers["Cache-Control"] = "private, no-store"
        return {"url": await run_in_threadpool(private_attachment_url, row["attachment"]["path"])}

    return router
