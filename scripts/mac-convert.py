#!/usr/bin/env python3
"""Convert video files on the Mac into MP4s the Roku plays, so the server only copies them.

Run on the Mac (needs Homebrew ffmpeg):
    scripts/mac-convert.py FILE_OR_FOLDER ...            # convert only
    scripts/mac-convert.py --upload FILE_OR_FOLDER ...   # convert, then import to the server

    scripts/mac-convert.py --audio jpn FILE ...          # keep Japanese audio, not English
    scripts/mac-convert.py --ask FILE ...                # ask when a file has several languages

Or use the "Convert for Roku" app (scripts/make-mac-app.sh): drop files on it, or click it
to pick files.

The rules match the server's (downloader/app/main.py), so the server never re-encodes:
- Video: copy H.264 8-bit 4:2:0 up to 1080p. Otherwise encode with the Mac's hardware
  encoder (h264_videotoolbox), max 1080p. HDR (PQ, HLG) is converted to SDR BT.709.
- Audio: keep one track. English when the file has it, else the file's default track
  (downloader/app/audio.py has the rule). Copy AAC with 6 channels or fewer. Otherwise AAC, 5.1 at most
  (a Roku plays 8-channel AAC as silence).
- Text subtitle tracks (SRT, ASS, WebVTT, mov_text) go into the MP4 as mov_text, with their
  language and Forced/SDH flags. The server extracts them on import. Picture subtitles
  (Blu-ray PGS, DVD VobSub) cannot be kept.
- +faststart, so playback starts at once.

The output goes next to the input: "<name>.mp4", or "<name> (Roku).mp4" when that name is
taken. Uploads always use "<name>.mp4" as the file name, because the server makes the
title, show, season and episode from it.
"""
import argparse
import base64
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.parse
from pathlib import Path

# The server's own track rules, so both sides pick the same audio.
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "downloader"))
from app import audio, subtitles  # noqa: E402

SERVER = os.environ.get("STREAM_SERVER", "http://192.168.4.247")
VIDEO_EXTS = {".mkv", ".mp4", ".m4v", ".mov", ".avi", ".ts", ".m2ts", ".mts", ".webm", ".wmv",
              ".flv", ".mpg", ".mpeg", ".3gp"}
TEXT_SUBS = {"subrip", "srt", "ass", "ssa", "mov_text", "webvtt", "text"}
HDR_TRANSFERS = {"smpte2084", "arib-std-b67"}
MAX_AUDIO_CHANNELS = 6
MAX_HEIGHT = 1080


def say(msg: str = "") -> None:
    print(msg, flush=True)


def notify(title: str, text: str) -> None:
    """A macOS notification. Best effort."""
    script = f"display notification {json.dumps(text)} with title {json.dumps(title)}"
    subprocess.run(["osascript", "-e", script], capture_output=True)


def human(n: float) -> str:
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1000:
            return f"{n:.1f} {unit}"
        n /= 1000
    return f"{n:.1f} TB"


def clock(seconds: float) -> str:
    s = int(seconds)
    return f"{s // 3600}:{s // 60 % 60:02d}:{s % 60:02d}"


# --- probe --------------------------------------------------------------------

def is_high_bit(v: dict) -> bool:
    """10-bit or 12-bit video (yuv420p10le, p010le, yuv420p12le, ...)."""
    pix = v.get("pix_fmt") or ""
    return "10" in pix or "12" in pix

def probe(path: Path) -> dict:
    proc = subprocess.run(
        ["ffprobe", "-v", "error", "-of", "json", "-show_entries",
         "stream=index,codec_type,codec_name,width,height,pix_fmt,color_transfer"
         ":stream_tags=language,title:stream_disposition=forced,hearing_impaired,attached_pic"
         ":format=duration", str(path)],
        capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError("ffprobe cannot read this file. It is not a video, or it is damaged.")
    data = json.loads(proc.stdout)
    streams = data.get("streams", [])
    videos = [s for s in streams if s.get("codec_type") == "video"
              and not s.get("disposition", {}).get("attached_pic")]
    subs = [s for s in streams if s.get("codec_type") == "subtitle"]
    v = videos[0] if videos else None
    if v and v.get("color_transfer") not in HDR_TRANSFERS and is_high_bit(v):
        # Some MKVs carry the HDR flag only inside the video bitstream, not in the container.
        # The first decoded frame shows it.
        frame = subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", f"{v['index']}", "-read_intervals", "%+#1",
             "-show_entries", "frame=color_transfer", "-of", "json", str(path)],
            capture_output=True, text=True)
        try:
            frames = json.loads(frame.stdout).get("frames", [])
            if frames and frames[0].get("color_transfer"):
                v["color_transfer"] = frames[0]["color_transfer"]
        except json.JSONDecodeError:
            pass
    return {
        "video": v,
        "audios": audio.tracks(path),
        "text_subs": [s for s in subs if s.get("codec_name") in TEXT_SUBS],
        "picture_subs": [s for s in subs if s.get("codec_name") not in TEXT_SUBS],
        "duration": float(data.get("format", {}).get("duration") or 0),
    }


# --- plan ---------------------------------------------------------------------

def target_size(w: int, h: int) -> tuple[int, int]:
    """Scale down to MAX_HEIGHT, keep the aspect ratio, even numbers."""
    if h <= MAX_HEIGHT:
        return w - w % 2, h - h % 2
    nw = round(w * MAX_HEIGHT / h)
    return nw - nw % 2, MAX_HEIGHT


def bitrate(height: int) -> str:
    if height <= 480:
        return "2500k"
    if height <= 720:
        return "5M"
    return "8M"


def video_args(v: dict) -> tuple[list[str], list[str], str]:
    """(input options, output options, short description) for the video stream."""
    w, h = int(v.get("width") or 0), int(v.get("height") or 0)
    if v.get("codec_name") == "h264" and v.get("pix_fmt") == "yuv420p" and h <= MAX_HEIGHT:
        return [], ["-c:v", "copy"], f"video copied (H.264 {h}p)"
    tw, th = target_size(w, h)
    enc = ["-c:v", "h264_videotoolbox", "-b:v", bitrate(th), "-profile:v", "high",
           "-pix_fmt", "yuv420p"]
    if v.get("color_transfer") in HDR_TRANSFERS:
        # Decode on the GPU, convert HDR to BT.709 there (Homebrew ffmpeg has no zscale).
        sw = "p010le" if is_high_bit(v) else "nv12"
        vf = (f"scale_vt=w={tw}:h={th}:color_matrix=bt709:color_primaries=bt709:"
              f"color_transfer=bt709,hwdownload,format={sw},format=yuv420p")
        # Tag the result as SDR, or players treat the converted picture as HDR again.
        tags = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"]
        return (["-hwaccel", "videotoolbox", "-hwaccel_output_format", "videotoolbox_vld"],
                ["-vf", vf] + enc + tags,
                f"video encoded ({v.get('codec_name')} HDR {h}p → H.264 SDR {th}p)")
    vf = f"scale={tw}:{th},format=yuv420p" if (tw, th) != (w, h) else "format=yuv420p"
    return (["-hwaccel", "videotoolbox"], ["-vf", vf] + enc,
            f"video encoded ({v.get('codec_name')} {h}p → H.264 {th}p)")


def audio_args(a: dict | None) -> tuple[list[str], str]:
    if a is None:
        return [], "no audio"
    channels = int(a.get("channels") or 2)
    if a.get("codec_name") == "aac" and channels <= MAX_AUDIO_CHANNELS:
        return ["-c:a", "copy"], f"audio copied (AAC {channels} ch)"
    out = min(channels, MAX_AUDIO_CHANNELS)
    rate = "384k" if out > 2 else "160k"
    return (["-c:a", "aac", "-ac", str(out), "-b:a", rate],
            f"audio encoded ({a.get('codec_name')} {channels} ch → AAC {out} ch)")


def subtitle_args(subs: list[dict]) -> list[str]:
    """Map text subtitles as mov_text. The server reads Forced/SDH from the disposition or
    the track title (downloader/app/subtitles.py). An MP4 does not keep the title where the
    server looks, but it keeps the disposition, so the flags go there."""
    args = []
    for n, s in enumerate(subs):
        tags, disp = s.get("tags", {}), s.get("disposition", {})
        title = tags.get("title", "")
        forced = bool(disp.get("forced")) or "forced" in title.lower()
        sdh = bool(disp.get("hearing_impaired")) or bool(re.search(r"\b(sdh|cc|hearing)\b", title, re.I))
        flags = "+".join(f for f, on in (("forced", forced), ("hearing_impaired", sdh)) if on) or "0"
        args += ["-map", f"0:{s['index']}",
                 f"-metadata:s:s:{n}", f"language={tags.get('language', 'und')}",
                 f"-disposition:s:{n}", flags]
        if title:
            args += [f"-metadata:s:s:{n}", f"title={title}"]
    if subs:
        args += ["-c:s", "mov_text"]
    return args


def output_path(src: Path) -> Path:
    out = src.with_suffix(".mp4")
    if out == src or out.exists():
        out = src.with_name(f"{src.stem} (Roku).mp4")
    n = 2
    while out.exists():
        out = src.with_name(f"{src.stem} (Roku {n}).mp4")
        n += 1
    return out


# --- convert ------------------------------------------------------------------

def run_ffmpeg(cmd: list[str], duration: float) -> None:
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    start, speed, done = time.monotonic(), "", 0.0
    for line in proc.stdout:
        key, _, value = line.strip().partition("=")
        if key == "out_time_us" and value.isdigit():
            done = int(value) / 1e6
        elif key == "speed":
            speed = value
        elif key == "progress" and duration:
            pct = min(done / duration, 1)
            bar = "#" * int(pct * 30)
            eta = (time.monotonic() - start) * (1 - pct) / pct if pct > 0.01 else 0
            sys.stdout.write(f"\r  [{bar:<30}] {pct:6.1%}  {speed:>7}  {clock(eta)} left ")
            sys.stdout.flush()
    err = proc.stderr.read()
    if proc.wait() != 0:
        say()
        raise RuntimeError("ffmpeg failed: " + (err.strip()[-600:] or "no message"))
    say()


def describe(t: dict) -> str:
    """'Hindi, AAC 2 ch' for one audio track."""
    extra = f" ({t['title']})" if t["extra"] and t["title"] else ""
    return f"{audio.language_name(t['language'])}, {(t['codec_name'] or '?').upper()} {t['channels']} ch{extra}"


def ask_audio(files: list[Path], want: str) -> dict[Path, int]:
    """Ask which audio track to keep, for files with more than one language. All questions
    come before the first conversion, so you can walk away. Files with the same tracks
    (a season) share one question. Returns {file: stream index}."""
    groups: dict[tuple, list[Path]] = {}
    for f in files:
        try:
            found = audio.tracks(f)
        except (RuntimeError, subprocess.TimeoutExpired):
            continue  # convert() reports the bad file
        if len({t["language"] for t in found}) > 1:
            groups.setdefault(tuple((t["index"], describe(t)) for t in found), []).append(f)
    chosen: dict[Path, int] = {}
    for group in groups.values():
        found = audio.tracks(group[0])
        best = audio.pick(found, want)
        say(f"\n{group[0].name}" + (f"  (and {len(group) - 1} more with the same tracks)" if len(group) > 1 else ""))
        say("  This file has more than one audio language:")
        for n, t in enumerate(found, 1):
            say(f"    {n}. {describe(t)}" + ("   <- Enter picks this" if t is best else ""))
        while True:
            answer = input(f"  Which one do you want? [1-{len(found)}, Enter = {found.index(best) + 1}] ").strip()
            if not answer or (answer.isdecimal() and 1 <= int(answer) <= len(found)):
                break
        track = found[int(answer) - 1] if answer else best
        chosen.update({f: track["index"] for f in group})
    return chosen


def convert(src: Path, want: str, track: int | None = None) -> tuple[Path, str]:
    """Returns (file to import, what happened). track: the audio stream the user chose."""
    info = probe(src)
    v, audios = info["video"], info["audios"]
    a = next((t for t in audios if t["index"] == track), None) or audio.pick(audios, want)
    if v is None:
        raise RuntimeError("This file has no video stream.")
    vin, vout, vdesc = video_args(v)
    aout, adesc = audio_args(a)
    subs = info["text_subs"]
    say(f"  {vdesc}; {adesc}; {len(subs)} subtitle track(s) kept")
    if a:
        others = [audio.language_name(t["language"]) + (f" {t['title'] or 'extra'}" if t["extra"] else "")
                  for t in audios if t is not a]
        say(f"  audio language: {audio.language_name(a['language'])}"
            + (f" (not kept: {', '.join(others)})" if others else ""))
        if track is None and want != audio.FIRST and a["language"] != want:
            say(f"  NOTE: this file has no audio track marked {audio.language_name(want)}.")
    if info["picture_subs"]:
        say(f"  {len(info['picture_subs'])} picture subtitle track(s) (PGS/VobSub) cannot be kept.")

    copy_all = vout == ["-c:v", "copy"] and aout in ([], ["-c:a", "copy"])
    if (copy_all and len(audios) <= 1 and src.suffix.lower() in (".mp4", ".m4v")
            and all(s.get("codec_name") == "mov_text" for s in subs)):
        return src, "already fits; nothing to convert"

    out = output_path(src)
    tmp = out.with_name(out.stem + ".part.mp4")
    cmd = (["ffmpeg", "-hide_banner", "-nostdin", "-y", "-v", "error", "-progress", "pipe:1",
            "-nostats"] + vin + ["-i", str(src), "-map", f"0:{v['index']}"]
           + (["-map", f"0:{a['index']}", "-metadata:s:a:0", f"language={a['language']}",
               "-disposition:a:0", "default"] if a else [])
           + vout + aout + subtitle_args(subs)
           + ["-map_chapters", "-1", "-movflags", "+faststart", str(tmp)])
    started = time.monotonic()
    try:
        run_ffmpeg(cmd, info["duration"])
    except BaseException:
        tmp.unlink(missing_ok=True)
        raise
    tmp.rename(out)
    took = time.monotonic() - started
    speed = f", {info['duration'] / took:.1f}x real time" if took > 1 and info["duration"] else ""
    return out, f"{human(src.stat().st_size)} → {human(out.stat().st_size)} in {clock(took)}{speed}"


# --- upload -------------------------------------------------------------------

def api_token() -> str:
    """The token from the cluster Secret. Kept in memory only, never printed."""
    proc = subprocess.run(["kubectl", "get", "secret", "stream-api", "-n", "stream",
                           "-o", "jsonpath={.data.token}"], capture_output=True, text=True)
    if proc.returncode != 0 or not proc.stdout:
        raise RuntimeError("kubectl cannot read the stream-api Secret. Is Tailscale on? "
                           + proc.stderr.strip()[-200:])
    return base64.b64decode(proc.stdout).decode().strip()


def upload(path: Path, name: str, token: str) -> str:
    """curl, not Python: Homebrew Python is blocked from LAN addresses (macOS Local Network)."""
    # audio=first: the file has only the track chosen here.
    url = f"{SERVER}/api/uploads?filename={urllib.parse.quote(name)}&audio=first"
    # The header goes in on stdin (curl -K -), so the token never shows in `ps`.
    config = f'header = "X-Api-Token: {token}"\n'
    proc = subprocess.run(
        # -T streams the file from disk (any size); alone it would send PUT, the API takes POST.
        ["curl", "--fail-with-body", "--progress-bar", "-X", "POST", "-K", "-", "-T", str(path), url],
        input=config, stdout=subprocess.PIPE, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"upload failed: {proc.stdout.strip()[-300:] or 'curl exit ' + str(proc.returncode)}")
    return json.loads(proc.stdout).get("id", "?")


# --- main ---------------------------------------------------------------------

def collect(args: list[str]) -> list[Path]:
    files = []
    for a in args:
        p = Path(a).expanduser()
        if p.is_dir():
            files += sorted(f for f in p.rglob("*") if f.suffix.lower() in VIDEO_EXTS
                            and not f.name.startswith(".") and ".part." not in f.name)
        elif p.is_file():
            files.append(p)
        else:
            say(f"Skipped (not found): {a}")
    return files


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("paths", nargs="+", help="video files or folders")
    ap.add_argument("--upload", action="store_true", help=f"import each result to {SERVER}")
    ap.add_argument("--audio", default=audio.DEFAULT_LANGUAGE, metavar="LANG",
                    help="audio language to keep: eng (default), jpn, hin, ..., or first (the file's own default)")
    ap.add_argument("--ask", action="store_true", help="ask when a file has more than one audio language")
    args = ap.parse_args()
    want = args.audio if args.audio == audio.FIRST else subtitles.normalize_language(args.audio, known_only=True)
    if want == "und":
        ap.error(f"unknown audio language: {args.audio}")

    for tool in ("ffmpeg", "ffprobe"):
        if not shutil.which(tool):
            say(f"{tool} is missing. Install it on the Mac: brew install ffmpeg")
            return 1
    files = collect(args.paths)
    if not files:
        say("No video files.")
        return 1
    token = api_token() if args.upload else None
    try:
        chosen = ask_audio(files, want) if args.ask and sys.stdin.isatty() else {}
    except (KeyboardInterrupt, EOFError):
        say("\nStopped.")
        return 130

    ok, failed = 0, []
    for i, src in enumerate(files, 1):
        say(f"\n[{i}/{len(files)}] {src.name}")
        try:
            out, what = convert(src, want, chosen.get(src))
            say(f"  {what}")
            if out != src:
                say(f"  saved: {out}")
            if token:
                name = src.stem + ".mp4"
                say(f"  uploading as \"{name}\" ({human(out.stat().st_size)})")
                vid = upload(out, name, token)
                say(f"  imported: id {vid}")
            ok += 1
        except KeyboardInterrupt:
            say("\nStopped.")
            return 130
        except Exception as e:  # noqa: BLE001 - report and go on with the next file
            say(f"  FAILED: {e}")
            failed.append(src.name)

    say(f"\nDone: {ok} ok, {len(failed)} failed.")
    for name in failed:
        say(f"  failed: {name}")
    notify("Convert for Roku", f"{ok} done, {len(failed)} failed" + (" (uploaded)" if token else ""))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
