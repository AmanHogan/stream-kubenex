"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Captions,
  Check,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Img } from "@/components/browse/img";
import { epCode, fmtClock, media, reportProgress, type Video } from "@/lib/api";
import { noteAutoStart, noteInput, shouldAsk } from "@/lib/still-watching";
import { cn } from "@/lib/utils";

const SUB_KEY = "subtitleLanguage"; // "off" or a language code, remembered per browser
const VOLUME_KEY = "playerVolume";
const UP_NEXT_SECONDS = 10;
const SAVE_EVERY_MS = 10_000;

interface Props {
  video: Video;
  next: Video | null;
  startAt: number;
  /** Called when the player closes, so rows can show the new progress. */
  onExit: () => void;
}

/** The subtitle track to show at start: the remembered language, else a forced track, else none. */
function pickTrack(video: Video): number {
  let want = "";
  try {
    want = localStorage.getItem(SUB_KEY) ?? "";
  } catch {
    // ignore
  }
  const subs = video.subtitles;
  if (want === "off") return -1;
  if (want) {
    const same = subs.findIndex((s) => s.language === want && !s.forced);
    if (same >= 0) return same;
  }
  return subs.findIndex((s) => s.forced);
}

export function Player({ video, next, startAt, onExit }: Props) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const el = useRef<HTMLVideoElement>(null);
  const lastSaved = useRef(-1);
  const played = useRef(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(startAt);
  const [duration, setDuration] = useState(video.duration ?? 0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [track, setTrack] = useState(() => pickTrack(video));
  const [full, setFull] = useState(false);
  const [chrome, setChrome] = useState(true);
  const [hover, setHover] = useState<{ x: number; t: number } | null>(null);
  const [upNextDismissed, setUpNextDismissed] = useState(false);
  const [countdown, setCountdown] = useState(UP_NEXT_SECONDS);
  const [waiting, setWaiting] = useState(true);
  const [asking, setAsking] = useState(false); // "Are you still watching?"

  // --- progress ---------------------------------------------------------------
  const save = useCallback(() => {
    const v = el.current;
    if (!v || !played.current) return;
    const pos = Math.floor(v.currentTime);
    if (pos === lastSaved.current) return;
    lastSaved.current = pos;
    reportProgress(video.id, pos);
  }, [video.id]);

  useEffect(() => {
    const t = setInterval(() => {
      if (el.current && !el.current.paused) save();
    }, SAVE_EVERY_MS);
    const onHide = () => save();
    window.addEventListener("pagehide", onHide);
    return () => {
      clearInterval(t);
      window.removeEventListener("pagehide", onHide);
      save();
      onExit();
    };
  }, [save, onExit]);

  // --- start: position, volume, subtitles --------------------------------------
  useEffect(() => {
    const v = el.current;
    if (!v) return;
    try {
      const vol = Number(localStorage.getItem(VOLUME_KEY) ?? "1");
      if (vol >= 0 && vol <= 1) v.volume = vol;
    } catch {
      // ignore
    }
    const onMeta = () => {
      if (startAt > 0 && startAt < v.duration - 5) v.currentTime = startAt;
      setDuration(v.duration);
      v.play().catch(() => setPlaying(false));
    };
    v.addEventListener("loadedmetadata", onMeta, { once: true });
    return () => v.removeEventListener("loadedmetadata", onMeta);
  }, [startAt]);

  useEffect(() => {
    const v = el.current;
    if (!v) return;
    const apply = () => {
      for (let i = 0; i < v.textTracks.length; i++) v.textTracks[i].mode = i === track ? "showing" : "disabled";
    };
    apply();
    v.textTracks.addEventListener("addtrack", apply);
    return () => v.textTracks.removeEventListener("addtrack", apply);
  }, [track]);

  function chooseTrack(i: number) {
    setTrack(i);
    try {
      localStorage.setItem(SUB_KEY, i < 0 ? "off" : video.subtitles[i].language);
    } catch {
      // ignore
    }
  }

  // --- controls -----------------------------------------------------------------
  const toggle = useCallback(() => {
    const v = el.current;
    if (!v) return;
    if (v.paused) void v.play();
    else v.pause();
  }, []);

  const seek = useCallback((to: number) => {
    const v = el.current;
    if (!v) return;
    v.currentTime = Math.max(0, Math.min(to, (v.duration || Infinity) - 0.5));
    setTime(v.currentTime);
    setCountdown(UP_NEXT_SECONDS);
  }, []);

  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void box.current?.requestFullscreen();
  }, []);

  const close = useCallback(() => {
    if (window.history.length > 1) router.back();
    else router.replace("/");
  }, [router]);

  const goNext = useCallback(() => {
    if (next) router.replace(`/watch/${next.id}?from=start`);
  }, [next, router]);

  /** The next episode starts by itself, unless nobody seems to be watching. */
  const autoNext = useCallback(() => {
    if (shouldAsk()) {
      el.current?.pause();
      setAsking(true);
      return;
    }
    noteAutoStart();
    goNext();
  }, [goNext]);

  // Any real input counts as "still watching". Browsers can send a move event when the page
  // changes under a resting mouse, so a move counts only when the position changed.
  useEffect(() => {
    let last = "";
    const onMove = (e: PointerEvent) => {
      const at = `${e.screenX},${e.screenY}`;
      if (last && at !== last) noteInput();
      last = at;
    };
    const events = ["pointerdown", "keydown", "wheel"] as const;
    window.addEventListener("pointermove", onMove);
    for (const e of events) window.addEventListener(e, noteInput);
    return () => {
      window.removeEventListener("pointermove", onMove);
      for (const e of events) window.removeEventListener(e, noteInput);
    };
  }, []);

  const poke = useCallback(() => {
    setChrome(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      if (el.current && !el.current.paused) setChrome(false);
    }, 3000);
  }, []);

  useEffect(() => {
    const onFs = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const v = el.current;
      if (!v || e.metaKey || e.ctrlKey || e.altKey) return;
      // The question is open: Enter and Space press its focused button.
      if (asking && e.key !== "Escape") return;
      const keys: Record<string, () => void> = {
        " ": toggle,
        k: toggle,
        ArrowLeft: () => seek(v.currentTime - 10),
        ArrowRight: () => seek(v.currentTime + 10),
        j: () => seek(v.currentTime - 10),
        l: () => seek(v.currentTime + 10),
        ArrowUp: () => (v.volume = Math.min(1, v.volume + 0.1)),
        ArrowDown: () => (v.volume = Math.max(0, v.volume - 0.1)),
        m: () => (v.muted = !v.muted),
        f: toggleFull,
        c: () => chooseTrack(track >= 0 ? -1 : Math.max(0, video.subtitles.findIndex((s) => !s.forced))),
        Escape: () => !document.fullscreenElement && close(),
      };
      const fn = keys[e.key];
      if (!fn) return;
      e.preventDefault();
      fn();
      poke();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // chooseTrack only reads state that is in the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toggle, seek, toggleFull, close, poke, asking, track, video.subtitles]);

  // --- Skip Intro and Up Next ------------------------------------------------------
  const inIntro =
    video.intro_start != null && video.intro_end != null && time >= video.intro_start && time < video.intro_end - 1;
  const creditsAt = video.credits_at ?? (duration ? duration - 1 : Infinity);
  const upNext = Boolean(next) && !upNextDismissed && time >= creditsAt;

  useEffect(() => {
    if (!upNext || !playing) return;
    const t = setTimeout(() => {
      if (countdown <= 1) autoNext();
      else setCountdown(countdown - 1);
    }, 1000);
    return () => clearTimeout(t);
  }, [upNext, playing, countdown, autoNext]);

  // --- render -------------------------------------------------------------------
  const pct = duration ? (time / duration) * 100 : 0;
  const VolIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  const heading = video.kind === "episode" && video.show ? video.show : video.title;
  const subheading = video.kind === "episode" ? [epCode(video), video.title].filter(Boolean).join("  ") : "";
  const showChrome = chrome || !playing;

  return (
    <div
      ref={box}
      className={cn("fixed inset-0 z-50 bg-black select-none", !showChrome && "cursor-none")}
      onMouseMove={poke}
      onClick={poke}
    >
      <video
        ref={el}
        src={media(video.url)}
        className="size-full"
        preload="auto"
        playsInline
        onClick={toggle}
        onDoubleClick={toggleFull}
        onPlay={() => {
          setPlaying(true);
          played.current = true;
          poke();
        }}
        onPause={() => {
          setPlaying(false);
          setChrome(true);
          save();
        }}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onDurationChange={(e) => setDuration(e.currentTarget.duration)}
        onProgress={(e) => {
          const b = e.currentTarget.buffered;
          if (b.length) setBuffered(b.end(b.length - 1));
        }}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onCanPlay={() => setWaiting(false)}
        onVolumeChange={(e) => {
          setVolume(e.currentTarget.volume);
          setMuted(e.currentTarget.muted);
          try {
            localStorage.setItem(VOLUME_KEY, String(e.currentTarget.volume));
          } catch {
            // ignore
          }
        }}
        onSeeked={save}
        onEnded={() => {
          save();
          if (next && !upNextDismissed) autoNext();
        }}
      >
        {video.subtitles.map((s) => (
          <track key={s.id} kind="subtitles" src={media(s.url)} srcLang={s.language || undefined} label={s.label} />
        ))}
      </video>

      {waiting && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="size-16 animate-spin rounded-full border-4 border-white/20 border-t-primary" />
        </div>
      )}

      {/* Top bar */}
      <div
        className={cn(
          "absolute inset-x-0 top-0 flex items-center gap-4 bg-gradient-to-b from-black/80 to-transparent px-4 pt-4 pb-16 transition-opacity duration-300 sm:px-8",
          showChrome ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      >
        <button onClick={close} aria-label="Back" className="rounded-full p-2 transition hover:bg-white/10">
          <ArrowLeft className="size-8" />
        </button>
      </div>

      {/* Skip Intro and Up Next need z-10: the bottom controls reach up behind them, and
          without it their see-through top edge takes the clicks. */}
      {inIntro && (
        <button
          onClick={() => seek(video.intro_end ?? 0)}
          className="absolute right-6 bottom-32 z-10 rounded border-2 border-white/70 bg-black/60 px-6 py-3 text-lg font-semibold transition hover:bg-white hover:text-black sm:right-12"
        >
          Skip Intro
        </button>
      )}

      {/* Up Next */}
      {upNext && next && !asking && (
        <div className="absolute right-6 bottom-32 z-10 w-80 overflow-hidden rounded-lg bg-neutral-900/95 shadow-2xl ring-1 ring-white/10 sm:right-12">
          <div className="relative aspect-video bg-black">
            <Img src={media(next.thumbnail)} className="size-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-neutral-900 to-transparent" />
            <p className="absolute bottom-2 left-3 text-xs font-semibold tracking-wide text-neutral-300 uppercase">
              Next episode {playing ? `in ${countdown}` : ""}
            </p>
          </div>
          <div className="space-y-3 p-3">
            <p className="text-sm font-semibold">
              {epCode(next)} · {next.title}
            </p>
            <div className="flex gap-2">
              <button
                onClick={goNext}
                className="flex flex-1 items-center justify-center gap-2 rounded bg-white py-2 text-sm font-bold text-black hover:bg-white/80"
              >
                <Play className="size-4 fill-black" /> Play now
              </button>
              <button
                onClick={() => setUpNextDismissed(true)}
                className="rounded bg-neutral-700 px-3 py-2 text-sm font-semibold hover:bg-neutral-600"
              >
                Watch credits
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Are you still watching? */}
      {asking && next && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="still-watching"
          className="absolute inset-0 z-20 grid cursor-default place-items-center bg-black/85 px-6"
        >
          <div className="w-full max-w-md space-y-6 text-center">
            <h2 id="still-watching" className="text-3xl font-bold">
              Are you still watching{next.show ? ` ${next.show}` : ""}?
            </h2>
            <p className="text-neutral-400">
              Next: {[epCode(next), next.title].filter(Boolean).join(" · ")}
            </p>
            <div className="flex flex-col gap-3">
              <button
                autoFocus
                onClick={goNext}
                className="flex items-center justify-center gap-2 rounded bg-white py-3 text-lg font-bold text-black hover:bg-white/80 focus-visible:ring-4 focus-visible:ring-primary focus-visible:outline-none"
              >
                <Play className="size-5 fill-black" /> Keep watching
              </button>
              <button
                onClick={close}
                className="rounded bg-neutral-700 py-3 text-lg font-semibold hover:bg-neutral-600 focus-visible:ring-4 focus-visible:ring-primary focus-visible:outline-none"
              >
                I’m done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom controls */}
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 space-y-2 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-4 pt-20 pb-5 transition-opacity duration-300 sm:px-8",
          showChrome ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      >
        <Scrubber
          time={time}
          duration={duration}
          buffered={buffered}
          pct={pct}
          hover={hover}
          setHover={setHover}
          seek={seek}
        />
        <div className="flex items-center gap-1 sm:gap-3">
          <IconButton label={playing ? "Pause (space)" : "Play (space)"} onClick={toggle}>
            {playing ? <Pause className="size-8 fill-white" /> : <Play className="size-8 fill-white" />}
          </IconButton>
          <IconButton label="Back 10 seconds (←)" onClick={() => seek(time - 10)}>
            <span className="relative">
              <RotateCcw className="size-7" />
              <span className="absolute inset-0 grid place-items-center pt-0.5 text-[9px] font-bold">10</span>
            </span>
          </IconButton>
          <IconButton label="Forward 10 seconds (→)" onClick={() => seek(time + 10)}>
            <span className="relative">
              <RotateCw className="size-7" />
              <span className="absolute inset-0 grid place-items-center pt-0.5 text-[9px] font-bold">10</span>
            </span>
          </IconButton>
          <div className="group/vol flex items-center">
            <IconButton
              label={muted ? "Unmute (m)" : "Mute (m)"}
              onClick={() => el.current && (el.current.muted = !el.current.muted)}
            >
              <VolIcon className="size-7" />
            </IconButton>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => {
                if (!el.current) return;
                el.current.volume = Number(e.target.value);
                el.current.muted = false;
              }}
              aria-label="Volume"
              className="w-0 accent-primary opacity-0 transition-all duration-200 group-hover/vol:w-24 group-hover/vol:opacity-100"
            />
          </div>
          <span className="ml-2 font-mono text-sm text-neutral-300 tabular-nums">
            {fmtClock(time)} / {fmtClock(duration)}
          </span>

          <div className="mx-auto hidden min-w-0 truncate px-4 text-center md:block">
            <span className="font-semibold">{heading}</span>
            {subheading && <span className="ml-3 text-neutral-400">{subheading}</span>}
          </div>

          <div className="ml-auto flex items-center gap-1 sm:gap-3">
            {next && (
              <IconButton label={`Next episode: ${next.title}`} onClick={goNext}>
                <SkipForward className="size-7 fill-white" />
              </IconButton>
            )}
            {video.subtitles.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label="Subtitles (c)"
                  className={cn(
                    "grid size-11 place-items-center rounded-full transition hover:scale-110",
                    track >= 0 && "text-primary",
                  )}
                >
                  <Captions className="size-7" />
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top" align="end" className="max-h-[60dvh] w-64 overflow-y-auto">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Subtitles</DropdownMenuLabel>
                    <SubItem on={track < 0} onClick={() => chooseTrack(-1)}>
                      Off
                    </SubItem>
                    {video.subtitles.map((s, i) => (
                      <SubItem key={s.id} on={track === i} onClick={() => chooseTrack(i)}>
                        {s.label}
                      </SubItem>
                    ))}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <IconButton label={full ? "Exit full screen (f)" : "Full screen (f)"} onClick={toggleFull}>
              {full ? <Minimize className="size-7" /> : <Maximize className="size-7" />}
            </IconButton>
          </div>
        </div>
      </div>
    </div>
  );
}

function SubItem({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <DropdownMenuItem onClick={onClick} className="gap-3">
      <Check className={cn("size-4", on ? "opacity-100" : "opacity-0")} />
      {children}
    </DropdownMenuItem>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className="grid size-11 place-items-center rounded-full transition hover:scale-110"
    >
      {children}
    </button>
  );
}

function Scrubber(props: {
  time: number;
  duration: number;
  buffered: number;
  pct: number;
  hover: { x: number; t: number } | null;
  setHover: (h: { x: number; t: number } | null) => void;
  seek: (t: number) => void;
}) {
  const { time, duration, buffered, pct, hover, setHover, seek } = props;
  const bar = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(false);

  const at = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    return { x: f * r.width, t: f * duration };
  };

  return (
    <div
      ref={bar}
      className="group/scrub relative flex h-5 cursor-pointer items-center"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag(true);
        seek(at(e.clientX).t);
      }}
      onPointerMove={(e) => {
        const h = at(e.clientX);
        setHover(h);
        if (drag) seek(h.t);
      }}
      onPointerUp={() => setDrag(false)}
      onPointerLeave={() => setHover(null)}
      role="slider"
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(time)}
    >
      <div className="relative h-1 w-full rounded-full bg-white/25 transition-all group-hover/scrub:h-1.5">
        <div className="absolute inset-y-0 left-0 rounded-full bg-white/35" style={{ width: `${duration ? (buffered / duration) * 100 : 0}%` }} />
        <div className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
      <div
        className="absolute size-3.5 -translate-x-1/2 rounded-full bg-primary transition-transform group-hover/scrub:scale-125"
        style={{ left: `${pct}%` }}
      />
      {hover && (
        <div
          className="pointer-events-none absolute bottom-6 -translate-x-1/2 rounded bg-black/90 px-2 py-1 font-mono text-xs tabular-nums"
          style={{ left: hover.x }}
        >
          {fmtClock(hover.t)}
        </div>
      )}
    </div>
  );
}

/** Shown when the id is not a ready video. */
export function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center bg-black px-6 text-center">
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">This video is not in the library</h1>
        <p className="text-neutral-400">It may still be downloading, or it was deleted.</p>
        <Link href="/" className="inline-block rounded bg-white px-5 py-2 font-semibold text-black">
          Back to Home
        </Link>
      </div>
    </div>
  );
}
