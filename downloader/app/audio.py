"""Audio tracks: list them, and pick the one to keep.

A finished video has one audio track, because browsers cannot switch tracks inside an MP4.
Many files have several languages ("dual audio", "multi audio"), often with another
language first. The server and scripts/mac-convert.py both use pick(), so they agree.
Standard library only: the Mac script imports this file.
"""
import json
import re
import subprocess
from pathlib import Path

from .subtitles import NAMES, WORDS, normalize_language

DEFAULT_LANGUAGE = "eng"
FIRST = "first"  # instead of a language: keep the file's own default track

# Extra tracks nobody wants as the main sound.
_EXTRA = re.compile(r"comment|descripti", re.I)


def tracks(src: Path) -> list[dict]:
    """Every audio track: stream index, codec, channels, language, title, default, extra."""
    proc = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "a", "-of", "json", "-show_entries",
         "stream=index,codec_name,channels:stream_tags=language,title"
         ":stream_disposition=default,comment,visual_impaired", str(src)],
        capture_output=True, text=True, timeout=120,
    )
    if proc.returncode != 0:
        raise RuntimeError("ffprobe cannot read the audio tracks of this file.")
    found = []
    for s in json.loads(proc.stdout).get("streams", []):
        tags, disp = s.get("tags", {}), s.get("disposition", {})
        title = tags.get("title", "")
        language = normalize_language(tags.get("language"))
        if language == "und":
            # No language tag: the title often says it ("English 5.1").
            language = next((WORDS[w] for w in re.findall(r"[a-z]+", title.lower()) if w in WORDS), "und")
        found.append({
            "index": s["index"],
            "codec_name": s.get("codec_name"),
            "channels": int(s.get("channels") or 2),
            "language": language,
            "title": title,
            "default": bool(disp.get("default")),
            "extra": bool(disp.get("comment") or disp.get("visual_impaired") or _EXTRA.search(title)),
        })
    return found


def pick(found: list[dict], want: str = DEFAULT_LANGUAGE) -> dict | None:
    """The track to keep: the wanted language, else the file's default track, else the
    first. Commentary and audio description only when there is nothing else."""
    if not found:
        return None
    pool = [t for t in found if not t["extra"]] or found
    pool = [t for t in pool if t["language"] == want] or pool
    return next((t for t in pool if t["default"]), pool[0])


def language_name(code: str) -> str:
    return NAMES.get(code, "Unknown language" if code == "und" else code.upper())
