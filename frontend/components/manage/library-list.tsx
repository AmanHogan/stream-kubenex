"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import {
  Captions,
  ChevronDown,
  CircleCheck,
  Circle,
  Clapperboard,
  Image as ImageIcon,
  Info,
  Link2,
  MoreHorizontal,
  Pencil,
  Play,
  RotateCcw,
  Timer,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { Img } from "@/components/browse/img";
import { audioLabel, epCode, fmtRuntime, fmtTime, media, setWatched, type AdminVideo, type ShowMeta } from "@/lib/api";
import { cn } from "@/lib/utils";

/** What the page should open: a dialog for one video or one show. */
export type Action =
  | { kind: "edit" | "subs" | "art" | "delete"; id: string }
  | { kind: "show-info" | "markers" | "show-art" | "match"; name: string };

const STATUS: Record<AdminVideo["status"], string> = {
  queued: "Waiting",
  downloading: "Downloading",
  converting: "Converting",
  ready: "Ready",
  failed: "Failed",
};

function fmtSize(n: number | null): string {
  if (!n) return "";
  return n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`;
}

async function mark(ids: string[], watched: boolean, what: string, after: () => void): Promise<void> {
  try {
    await setWatched(ids, watched);
    toast.success(`${what}: ${watched ? "watched" : "not watched"}`);
    after();
  } catch (e) {
    toast.error(e instanceof Error ? e.message : String(e));
  }
}

export function VideoRow(props: {
  v: AdminVideo;
  act: (a: Action) => void;
  retry: (id: string) => void;
  changed: () => void;
  inShow?: boolean;
}) {
  const { v, act, retry, changed, inShow } = props;
  const ready = v.status === "ready";
  const name = v.title || v.url;
  const meta = [
    !inShow && v.kind === "episode" && v.show ? v.show : "",
    v.kind === "episode" ? epCode(v) : v.year ? String(v.year) : "",
    fmtRuntime(v.duration),
    fmtSize(v.size_bytes),
    v.source === "upload" ? "Imported" : "",
    audioLabel(v.audio_lang),
  ].filter(Boolean);

  return (
    <li className="group/row flex items-center gap-4 rounded-lg px-3 py-2.5 transition hover:bg-white/5">
      <div className="relative aspect-video w-28 shrink-0 overflow-hidden rounded bg-neutral-800">
        {v.thumbnail && <Img src={media(v.thumbnail)} className="size-full object-cover" />}
        {ready && (
          <Link
            href={`/watch/${v.id}`}
            aria-label={`Play ${name}`}
            className="absolute inset-0 grid place-items-center bg-black/50 opacity-0 transition group-hover/row:opacity-100"
          >
            <Play className="size-6 fill-white" />
          </Link>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {!inShow && <KindBadge kind={v.kind} />}
          <p className="truncate font-medium">{name}</p>
        </div>
        <p className="mt-0.5 truncate text-xs text-neutral-500">
          {meta.join(" · ")}
          {v.subtitles.length > 0 && <span> · {v.subtitles.length} subtitle{v.subtitles.length > 1 ? "s" : ""}</span>}
        </p>
        {!ready && (
          <div className="mt-1.5 flex items-center gap-3 text-xs">
            <span className={cn(v.status === "failed" ? "text-destructive" : "text-neutral-300")}>{STATUS[v.status]}</span>
            {v.status !== "failed" && <Progress value={v.progress * 100} className="w-40" />}
            {v.status === "failed" && v.error && <span className="truncate text-neutral-500">{v.error}</span>}
          </div>
        )}
      </div>

      {ready && (
        <button
          onClick={() => void mark([v.id], !v.watched, `“${name}”`, changed)}
          className={cn("shrink-0 transition", v.watched ? "text-success" : "text-neutral-600 hover:text-neutral-300")}
          title={v.watched ? "Watched. Click to mark as not watched." : "Mark as watched"}
          aria-label={v.watched ? "Mark as not watched" : "Mark as watched"}
        >
          {v.watched ? <CircleCheck className="size-5" /> : <Circle className="size-5" />}
        </button>
      )}
      {v.status === "failed" && (
        <Button variant="secondary" size="sm" onClick={() => retry(v.id)}>
          <RotateCcw /> Retry
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${name}`} />}
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          {ready && (
            <>
              <DropdownMenuItem onClick={() => act({ kind: "edit", id: v.id })}>
                <Pencil /> Edit details
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => act({ kind: "subs", id: v.id })}>
                <Captions /> Subtitles
              </DropdownMenuItem>
              {v.kind !== "episode" && (
                <DropdownMenuItem onClick={() => act({ kind: "art", id: v.id })}>
                  <ImageIcon /> Artwork
                </DropdownMenuItem>
              )}
            </>
          )}
          {/* Until a video is ready, url is the page it came from (then the file). */}
          {!ready && v.source === "url" && (
            <DropdownMenuItem onClick={() => window.open(v.url, "_blank", "noopener")}>
              <Link2 /> Open source page
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => act({ kind: "delete", id: v.id })}>
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function KindBadge({ kind }: { kind: AdminVideo["kind"] }) {
  const label = kind === "episode" ? "TV" : kind === "movie" ? "Movie" : "Clip";
  return (
    <Badge variant="outline" className="h-5 shrink-0 px-1.5 text-[10px] text-neutral-400">
      {label}
    </Badge>
  );
}

/** One show: a header with its tools, then its seasons. Starts closed. */
export function ShowGroup(props: {
  name: string;
  episodes: AdminVideo[];
  meta?: ShowMeta;
  act: (a: Action) => void;
  retry: (id: string) => void;
  changed: () => void;
  defaultOpen?: boolean;
}) {
  const { name, episodes, meta, act, retry, changed } = props;
  const [open, setOpen] = useState(props.defaultOpen ?? false);
  const seasons = new Map<string, AdminVideo[]>();
  for (const e of episodes) {
    const key = e.season == null ? "none" : String(e.season);
    seasons.set(key, [...(seasons.get(key) ?? []), e]);
  }
  const markers = [
    meta?.intro_start != null ? `Intro ${fmtTime(meta.intro_start)}–${fmtTime(meta.intro_end)}` : "",
    meta?.credits_before_end != null ? `Credits ${fmtTime(meta.credits_before_end)} before end` : "",
  ].filter(Boolean);
  const art = meta?.artwork.background || meta?.artwork.boxart || episodes[0]?.thumbnail || "";
  const watched = episodes.filter((e) => e.watched).length;
  const real = name !== "No show";

  return (
    <li className="overflow-hidden rounded-xl border border-white/10 bg-neutral-950">
      <div className="flex flex-wrap items-center gap-4 p-3">
        <button onClick={() => setOpen((o) => !o)} className="flex min-w-0 flex-1 items-center gap-4 text-left">
          <div className="aspect-video w-32 shrink-0 overflow-hidden rounded bg-neutral-800">
            {art && <Img src={media(art)} className="size-full object-cover" />}
          </div>
          <div className="min-w-0">
            <p className="truncate text-lg font-bold">{name}</p>
            <p className="text-xs text-neutral-500">
              {episodes.length} episode{episodes.length === 1 ? "" : "s"} · {seasons.size} season
              {seasons.size === 1 ? "" : "s"} · {watched} watched
            </p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {meta?.tvmaze && <Badge variant="secondary">TVmaze</Badge>}
              {meta?.anime && <Badge variant="secondary">MAL</Badge>}
              {markers.map((m) => (
                <Badge key={m} variant="outline" className="text-neutral-400">
                  {m}
                </Badge>
              ))}
            </div>
          </div>
          <ChevronDown className={cn("ml-auto size-5 shrink-0 text-neutral-500 transition", open && "rotate-180")} />
        </button>
        {real && (
          <div className="flex flex-wrap gap-1.5">
            <ToolButton icon={<Info />} label="Details" onClick={() => act({ kind: "show-info", name })} />
            <ToolButton icon={<Timer />} label="Intro & credits" onClick={() => act({ kind: "markers", name })} />
            <ToolButton icon={<ImageIcon />} label="Artwork" onClick={() => act({ kind: "show-art", name })} />
            <ToolButton
              icon={<Clapperboard />}
              label={meta?.tvmaze ? "Matched" : "Match"}
              onClick={() => act({ kind: "match", name })}
            />
          </div>
        )}
      </div>
      {open && (
        <div className="border-t border-white/10 px-2 pb-2">
          {[...seasons.entries()].map(([key, eps]) => {
            const ids = eps.filter((e) => e.status === "ready").map((e) => e.id);
            const label = key === "none" ? "No season" : `Season ${key}`;
            return (
              <div key={key}>
                <div className="flex items-center gap-2 px-3 pt-4 pb-1">
                  <p className="text-sm font-semibold text-neutral-300">{label}</p>
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => void mark(ids, true, `${name} ${label}`, changed)}
                  >
                    Mark watched
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => void mark(ids, false, `${name} ${label}`, changed)}
                  >
                    Mark not watched
                  </Button>
                </div>
                <ul>
                  {eps.map((e) => (
                    <VideoRow key={e.id} v={e} act={act} retry={retry} changed={changed} inShow />
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </li>
  );
}

function ToolButton({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <Button variant="secondary" size="sm" onClick={onClick}>
      {icon}
      {label}
    </Button>
  );
}
