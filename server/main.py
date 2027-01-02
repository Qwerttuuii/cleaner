from __future__ import annotations

import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Literal
from urllib.parse import urlparse
import urllib.request

import yt_dlp
from fastapi import BackgroundTasks, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel

app = FastAPI(title="T-cleaner Media API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:5174", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)

ALLOWED_HOSTS = (
    "tiktok.com",
    "vm.tiktok.com",
    "vt.tiktok.com",
    "instagram.com",
    "instagr.am",
    "x.com",
    "twitter.com",
    "t.co",
    "pin.it",
)
PINTEREST_HOST_RE = re.compile(r"^(?:[a-z0-9-]+\.)?pinterest\.[a-z.]+$")


class MediaRequest(BaseModel):
    url: str
    strip_metadata: bool = True
    quality: Literal["original", "1080", "720", "360"] = "original"


def is_pinterest_host(host: str) -> bool:
    return host == "pin.it" or host.endswith(".pin.it") or bool(PINTEREST_HOST_RE.match(host))


def validate_url(raw_url: str) -> str:
    url = raw_url.strip()
    if not url:
        raise HTTPException(
            status_code=400, detail="Please paste a TikTok, Instagram, X, or Pinterest link."
        )
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise HTTPException(status_code=400, detail="That doesn't look like a valid http/https URL.")
    host = parsed.netloc.lower().split(":")[0]
    if not (
        any(host == d or host.endswith(f".{d}") for d in ALLOWED_HOSTS)
        or bool(PINTEREST_HOST_RE.match(host))
    ):
        raise HTTPException(
            status_code=400,
            detail="Only TikTok, Instagram, X (Twitter), and Pinterest links are supported.",
        )
    return url


def fetch_pinterest_image(url: str) -> dict | None:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": (
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
            )
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            html = resp.read(512_000).decode("utf-8", errors="ignore")
    except Exception:
        return None

    img_match = re.search(
        r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)["\']',
        html,
        re.I,
    ) or re.search(
        r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image["\']',
        html,
        re.I,
    )
    if not img_match:
        return None

    img_url = img_match.group(1)
    # Upgrade thumbnail URL to original resolution when possible
    img_url = re.sub(r"https://i\.pinimg\.com/\d+x/", "https://i.pinimg.com/originals/", img_url)
    title_match = re.search(
        r'<meta[^>]+property=["\']og:title["\'][^>]+content=["\']([^"\']+)["\']',
        html,
        re.I,
    )
    ext = Path(urlparse(img_url).path).suffix.lstrip(".").lower() or "jpg"
    return {
        "title": title_match.group(1) if title_match else "Pinterest image",
        "uploader": "",
        "platform": "Pinterest",
        "duration": None,
        "thumbnail": img_url,
        "ext": ext,
        "image_url": img_url,
    }


def friendly_ytdlp_error(err: Exception) -> str:
    lower = str(err).lower()
    if "login" in lower or "cookies" in lower or "sign in" in lower:
        return "This post requires an account to view, so it can't be downloaded."
    if "private" in lower or "unavailable" in lower or "not found" in lower or "404" in lower:
        return "This post is private, deleted, or unavailable."
    if "rate" in lower or "429" in lower:
        return "Too many requests right now. Please wait a minute and try again."
    return "We couldn't fetch media from this link. Make sure it's a public post and try again."


def safe_filename(name: str, ext: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9._-]+", "_", name).strip("._")
    base = (cleaned or "media")[:60]
    return f"{base}.{ext.lstrip('.')}"


@app.get("/api/health")
def health():
    return {"ok": True, "ffmpeg": shutil.which("ffmpeg") is not None}


@app.post("/api/media/info")
def media_info(req: MediaRequest):
    url = validate_url(req.url)
    opts = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "noplaylist": True,
    }
    host = urlparse(url).netloc.lower().split(":")[0]
    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=False)
    except Exception as err:
        if is_pinterest_host(host):
            pin_img = fetch_pinterest_image(url)
            if pin_img:
                return {k: v for k, v in pin_img.items() if k != "image_url"}
        raise HTTPException(status_code=422, detail=friendly_ytdlp_error(err)) from err

    if "entries" in info and info["entries"]:
        info = info["entries"][0]

    return {
        "title": info.get("title") or "Untitled media",
        "uploader": info.get("uploader") or info.get("channel") or "",
        "platform": info.get("extractor_key") or "",
        "duration": info.get("duration"),
        "thumbnail": info.get("thumbnail"),
        "ext": info.get("ext") or "mp4",
    }


@app.post("/api/media/download")
def media_download(req: MediaRequest, background_tasks: BackgroundTasks):
    url = validate_url(req.url)
    tmpdir = tempfile.mkdtemp(prefix="tcleaner_")
    background_tasks.add_task(shutil.rmtree, tmpdir, True)

    has_ffmpeg = shutil.which("ffmpeg") is not None
    out_tmpl = os.path.join(tmpdir, "download.%(ext)s")
    if req.quality == "original":
        format_selector = (
            "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best"
            if has_ffmpeg
            else "best[ext=mp4]/best"
        )
    elif has_ffmpeg:
        format_selector = (
            f"bestvideo[ext=mp4][height<={req.quality}]+"
            f"bestaudio[ext=m4a]/best[ext=mp4][height<={req.quality}]/"
            f"best[height<={req.quality}]"
        )
    else:
        format_selector = (
            f"best[ext=mp4][height<={req.quality}]/"
            f"best[height<={req.quality}]"
        )

    opts = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "outtmpl": out_tmpl,
        "format": format_selector,
        **({"merge_output_format": "mp4"} if has_ffmpeg else {}),
    }

    host = urlparse(url).netloc.lower().split(":")[0]
    downloaded_path: Path | None = None
    info: dict = {}

    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=True)
            if "entries" in info and info["entries"]:
                info = info["entries"][0]
            downloaded_path = Path(ydl.prepare_filename(info))
            # If merged to mp4, check for .mp4 file
            if not downloaded_path.exists():
                candidates = list(Path(tmpdir).glob("download.*"))
                if not candidates:
                    raise HTTPException(
                        status_code=500,
                        detail="We couldn't prepare this download. Please try again.",
                    )
                downloaded_path = candidates[0]
    except HTTPException:
        raise
    except Exception as err:
        if is_pinterest_host(host):
            pin_img = fetch_pinterest_image(url)
            if pin_img:
                ext = pin_img["ext"]
                downloaded_path = Path(tmpdir) / f"download.{ext}"
                try:
                    urllib.request.urlretrieve(pin_img["image_url"], str(downloaded_path))
                    info = {"title": pin_img["title"]}
                except Exception as dl_err:
                    raise HTTPException(
                        status_code=422, detail=friendly_ytdlp_error(dl_err)
                    ) from dl_err
        if downloaded_path is None:
            raise HTTPException(status_code=422, detail=friendly_ytdlp_error(err)) from err

    final_path = downloaded_path
    ext = downloaded_path.suffix.lstrip(".") or "mp4"

    if req.strip_metadata and shutil.which("ffmpeg"):
        stripped_path = Path(tmpdir) / f"clean.{ext}"
        proc = subprocess.run(
            ["ffmpeg", "-y", "-i", str(downloaded_path), "-map_metadata", "-1", "-c", "copy", str(stripped_path)],
            capture_output=True,
        )
        if proc.returncode == 0 and stripped_path.exists() and stripped_path.stat().st_size > 0:
            final_path = stripped_path

    title = info.get("title") or info.get("id") or "media"
    filename = safe_filename(title, ext)

    return FileResponse(
        path=str(final_path),
        filename=filename,
        media_type="application/octet-stream",
    )
