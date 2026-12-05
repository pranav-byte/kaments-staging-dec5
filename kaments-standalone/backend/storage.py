import os
from functools import lru_cache

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError


@lru_cache(maxsize=1)
def init_storage():
    names = ("R2_BUCKET_NAME", "R2_ENDPOINT_URL", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY")
    settings = {name: os.environ.get(name, "").strip() for name in names}
    missing = [name for name, value in settings.items() if not value]
    if missing:
        raise RuntimeError(f"Missing R2 settings: {', '.join(missing)}")

    client = boto3.client(
        "s3",
        endpoint_url=settings["R2_ENDPOINT_URL"],
        aws_access_key_id=settings["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=settings["R2_SECRET_ACCESS_KEY"],
        region_name="auto",
        config=Config(
            s3={"addressing_style": "path"},
            request_checksum_calculation="when_required",
            response_checksum_validation="when_required",
        ),
    )
    return client, settings["R2_BUCKET_NAME"]


def put_object(path: str, data: bytes, content_type: str) -> dict:
    client, bucket = init_storage()
    client.put_object(Bucket=bucket, Key=path, Body=data, ContentType=content_type)
    return {"path": path}


def get_object(path: str) -> tuple[bytes, str]:
    client, bucket = init_storage()
    try:
        response = client.get_object(Bucket=bucket, Key=path)
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") in {"NoSuchKey", "NotFound", "404"}:
            raise FileNotFoundError(path) from exc
        raise

    body = response["Body"]
    try:
        return body.read(), response.get("ContentType", "application/octet-stream")
    finally:
        body.close()
