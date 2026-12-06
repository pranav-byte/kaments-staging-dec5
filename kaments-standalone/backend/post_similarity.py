import math

import requests
from starlette.concurrency import run_in_threadpool


MODEL = "text-embedding-3-small"
DIMENSIONS = 512
EMBEDDING_VERSION = f"{MODEL}:{DIMENSIONS}:v1"
SIMILARITY_THRESHOLD = 0.78
BATCH_SIZE = 16


def embedding_input(post):
    text = f"{post['title'].strip()}\n\n{post.get('body', '').strip()}"
    return text.encode("utf-8")[:8000].decode("utf-8", errors="ignore")


def fetch_embeddings(api_key, texts):
    response = requests.post(
        "https://api.openai.com/v1/embeddings",
        headers={"Authorization": f"Bearer {api_key}"},
        json={"model": MODEL, "dimensions": DIMENSIONS, "input": texts},
        timeout=(3, 8),
    )
    response.raise_for_status()
    rows = sorted(response.json()["data"], key=lambda row: row["index"])
    if [row["index"] for row in rows] != list(range(len(texts))):
        raise ValueError("Unexpected embedding response")
    vectors = [row["embedding"] for row in rows]
    if any(len(vector) != DIMENSIONS or not all(math.isfinite(x) for x in vector) for vector in vectors):
        raise ValueError("Invalid embedding")
    return vectors


async def check_similarity(posts, recent, draft, api_key, skip_warning):
    [draft_vector] = await run_in_threadpool(fetch_embeddings, api_key, [embedding_input(draft)])
    if skip_warning:
        return draft_vector, []

    matches = []
    draft_norm = math.hypot(*draft_vector)

    def compare(post, vector):
        denominator = draft_norm * math.hypot(*vector)
        if denominator:
            score = math.fsum(a * b for a, b in zip(draft_vector, vector)) / denominator
            if score >= SIMILARITY_THRESHOLD:
                matches.append((score, {"id": post["id"], "title": post["title"]}))

    async def compare_uncached(batch):
        vectors = await run_in_threadpool(fetch_embeddings, api_key, [embedding_input(post) for post in batch])
        for post, vector in zip(batch, vectors):
            result = await posts.update_one(
                {**recent, "id": post["id"], "body": post.get("body")},
                {"$set": {"similarity_embedding": {"version": EMBEDDING_VERSION, "vector": vector}}},
            )
            if result.matched_count:
                compare(post, vector)

    pending = []
    async for post in posts.find(recent, {"_id": 0, "id": 1, "title": 1, "body": 1, "similarity_embedding": 1}):
        cached = post.get("similarity_embedding", {})
        if cached.get("version") == EMBEDDING_VERSION:
            compare(post, cached["vector"])
        else:
            pending.append(post)
            if len(pending) == BATCH_SIZE:
                await compare_uncached(pending)
                pending.clear()
    if pending:
        await compare_uncached(pending)

    matches.sort(key=lambda match: match[0], reverse=True)
    return draft_vector, [match for _, match in matches[:3]]
