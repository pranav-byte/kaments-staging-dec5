from PIL import Image, UnidentifiedImageError

COMMENT_MEDIA_TYPES = {
    "image/png": "PNG",
    "image/webp": "WEBP",
    "image/gif": "GIF",
}
MAX_COMMENT_MEDIA_BYTES = 5_000_000
MAX_GIF_DURATION_MS = 10_000


def validate_comment_media(file, content_type: str) -> None:
    try:
        with Image.open(file, formats=[COMMENT_MEDIA_TYPES[content_type]]) as image:
            if max(image.size) > 1024:
                raise ValueError("Stickers and GIFs must be at most 1024 pixels wide and tall")
            if image.format != "GIF":
                if getattr(image, "is_animated", False):
                    raise ValueError("Animated attachments must be GIFs")
                image.load()
                return
            duration = 0
            frame = 0
            while True:
                duration += max(image.info.get("duration", 100), 20)
                if duration > MAX_GIF_DURATION_MS:
                    raise ValueError("GIFs must be 10 seconds or shorter per loop")
                frame += 1
                try:
                    image.seek(frame)
                except EOFError:
                    image.load()
                    break
                if max(image.size) > 1024:
                    raise ValueError("Stickers and GIFs must be at most 1024 pixels wide and tall")
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, SyntaxError) as exc:
        raise ValueError("Choose a valid PNG or WebP sticker, or a GIF") from exc
    finally:
        if not file.closed:
            file.seek(0)
