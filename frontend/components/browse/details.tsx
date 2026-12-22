"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, Play, Plus, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Img } from "@/components/browse/img";
import { ProgressBar } from "@/components/browse/progress-bar";
import { epCode, fmtLeft, fmtRuntime, media, progressOf, setWatched, type Show, type Video } from "@/lib/api";
import { nextUp, useLibrary } from "@/lib/library";
import { cn } from "@/lib/utils";

export type DetailsTarget = { type: "show"; name: string } | { type: "video"; id: string };

const DetailsContext = createContext<(t: DetailsTarget) => void>(() => undefined);

/** Opens the details popup (Netflix "More info") from anywhere in the app. */
export function useDetails(): (t: DetailsTarget) => void {
  return useContext(DetailsContext);
}

export function DetailsProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<DetailsTarget | null>(null);
  const open = useCallback((t: DetailsTarget) => setTarget(t), []);
  return (
    <DetailsContext.Provider value={open}>
      {children}
      <Dialog open={target !== null} onOpenChange={(o) => !o && setTarget(null)}>
        <DialogContent className="max-h-[92dvh] gap-0 overflow-y-auto border-0 bg-card p-0 ring-0 sm:max-w-4xl">
          {target && <DetailsBody target={target} />}
        </DialogContent>
      </Dialog>
    </DetailsContext.Provider>
  );
}

function DetailsBody({ target }: { target: DetailsTarget }) {
  const { videos, shows } = useLibrary();
  if (target.type === "show") {
    const show = shows.get(target.name);
    return show ? <ShowDetails show={show} /> : <Missing />;
  }
  const video = videos.get(target.id);
  if (!video) return <Missing />;
  const show = video.kind === "episode" && video.show ? shows.get(video.show) : undefined;
  return show ? <ShowDetails show={show} focus={video} /> : <VideoDetails video={video} />;
}

function Missing() {
  return (
    <div className="p-10">
      <DialogTitle>Not in the library</DialogTitle>
      <DialogDescription className="mt-2">It may have been deleted. Close this and refresh.</DialogDescription>
    </div>
  );
}

/** The big picture at the top of the popup, with the title, buttons and a fade into the card. */
function Billboard(props: {
  art: string;
  logo: string;
  title: string;
  play: Video | null;
  playLabel: string;
  extra?: ReactNode;
}) {
  const { art, logo, title, play, playLabel, extra } = props;
  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-t-xl bg-black">
      {art && <Img src={media(art)} className="absolute inset-0 size-full object-cover" />}
      <div className="absolute inset-0 bg-gradient-to-t from-card via-card/20 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 space-y-5 px-6 pb-8 sm:px-12">
        {logo ? (
          <Img src={media(logo)} alt={title} className="max-h-28 max-w-[60%] object-contain object-left drop-shadow-lg" />
        ) : (
          <DialogTitle className="text-shadow text-3xl font-black sm:text-5xl">{title}</DialogTitle>
        )}
        {logo && <DialogTitle className="sr-only">{title}</DialogTitle>}
        <div className="flex flex-wrap items-center gap-3">
          {play && <PlayButton video={play} label={playLabel} />}
          {extra}
        </div>
      </div>
    </div>
  );
}

export function PlayButton({ video, label, className }: { video: Video; label: string; className?: string }) {
  return (
    <Link
      href={`/watch/${video.id}`}
      className={cn(
        "inline-flex h-11 items-center gap-2 rounded-md bg-white px-6 text-base font-bold text-black transition hover:bg-white/75",
        className,
      )}
    >
      <Play className="size-6 fill-black" />
      {label}
    </Link>
  );
}

function RoundButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger
        onClick={onClick}
        aria-label={label}
        className="grid size-11 place-items-center rounded-full border-2 border-white/50 bg-black/40 text-white transition hover:border-white"
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function useToggleWatched(): (ids: string[], watched: boolean, what: string) => Promise<void> {
  const { reload } = useLibrary();
  return async (ids, watched, what) => {
    try {
      await setWatched(ids, watched);
      await reload();
      toast.success(watched ? `Marked ${what} as watched` : `Marked ${what} as not watched`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
}

function playLabelFor(v: Video, prefix = ""): string {
  if (v.position > 0 && !v.watched) return `Resume${prefix ? " " + prefix : ""}`;
  return `Play${prefix ? " " + prefix : ""}`;
}

function VideoDetails({ video }: { video: Video }) {
  const toggle = useToggleWatched();
  const p = progressOf(video);
  return (
    <div>
      <Billboard
        art={video.art || video.thumbnail}
        logo={video.logo}
        title={video.title}
        play={video}
        playLabel={playLabelFor(video)}
        extra={
          <>
            {video.position > 0 && !video.watched && (
              <Link
                href={`/watch/${video.id}?from=start`}
                className="inline-flex h-11 items-center gap-2 rounded-md bg-neutral-500/70 px-5 font-semibold transition hover:bg-neutral-500/50"
              >
                <RotateCcw className="size-5" /> Start over
              </Link>
            )}
            <RoundButton
              label={video.watched ? "Mark as not watched" : "Mark as watched"}
              onClick={() => void toggle([video.id], !video.watched, `"${video.title}"`)}
            >
              {video.watched ? <Check className="size-5" /> : <Plus className="size-5" />}
            </RoundButton>
          </>
        }
      />
      <div className="space-y-4 px-6 pt-2 pb-10 sm:px-12">
        {p > 0 && (
          <div className="flex items-center gap-3 text-sm text-neutral-300">
            <ProgressBar value={p} className="w-48" />
            {fmtLeft(video)}
          </div>
        )}
        <Meta
          items={[
            video.year ? String(video.year) : "",
            fmtRuntime(video.duration),
            video.kind === "clip" ? "Clip" : video.kind === "movie" ? "Movie" : "",
            video.subtitles.length ? "CC" : "",
          ]}
        />
        {video.description && <p className="max-w-3xl leading-relaxed text-neutral-200">{video.description}</p>}
        {video.uploader && <p className="text-sm text-neutral-400">From {video.uploader}</p>}
      </div>
    </div>
  );
}

function Meta({ items }: { items: string[] }) {
  const shown = items.filter(Boolean);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-neutral-300">
      {shown.map((it) =>
        it === "CC" ? (
          <span key={it} className="rounded border border-neutral-400 px-1 text-[11px] leading-4 text-neutral-300">
            CC
          </span>
        ) : (
          <span key={it}>{it}</span>
        ),
      )}
    </div>
  );
}

function seasonKey(season: number | null): string {
  return season == null ? "none" : String(season);
}

function ShowDetails({ show, focus }: { show: Show; focus?: Video }) {
  const toggle = useToggleWatched();
  const up = focus ?? nextUp(show);
  const [season, setSeason] = useState<string>(() =>
    seasonKey(up?.season ?? show.seasons[0]?.season ?? null),
  );
  const current = useMemo(
    () => show.seasons.find((s) => seasonKey(s.season) === season) ?? show.seasons[0],
    [show, season],
  );
  const all = show.seasons.flatMap((s) => s.episodes);
  const allWatched = all.length > 0 && all.every((e) => e.watched);
  const label = up ? playLabelFor(up, epCode(up)) : "Play";

  return (
    <div>
      <Billboard
        art={show.art || show.thumbnail}
        logo={show.logo}
        title={show.name}
        play={up}
        playLabel={label}
        extra={
          <RoundButton
            label={allWatched ? "Mark the show as not watched" : "Mark the show as watched"}
            onClick={() => void toggle(all.map((e) => e.id), !allWatched, show.name)}
          >
            {allWatched ? <Check className="size-5" /> : <Plus className="size-5" />}
          </RoundButton>
        }
      />
      <div className="grid gap-6 px-6 pt-2 sm:grid-cols-[2fr_1fr] sm:px-12">
        <div className="space-y-4">
          <Meta
            items={[
              show.year ? String(show.year) : "",
              show.season_count > 1 ? `${show.season_count} Seasons` : `${show.episode_count} Episodes`,
            ]}
          />
          {up && up.position > 0 && !up.watched && (
            <div className="space-y-1">
              <p className="font-semibold">
                {epCode(up)} “{up.title}”
              </p>
              <div className="flex items-center gap-3 text-sm text-neutral-300">
                <ProgressBar value={progressOf(up)} className="w-48" />
                {fmtLeft(up)}
              </div>
            </div>
          )}
          {show.description && <p className="leading-relaxed text-neutral-200">{show.description}</p>}
        </div>
        <div className="space-y-2 text-sm">
          {show.genres.length > 0 && (
            <p>
              <span className="text-neutral-500">Genres: </span>
              {show.genres.join(", ")}
            </p>
          )}
          <p>
            <span className="text-neutral-500">In the library: </span>
            {show.episode_count} episode{show.episode_count === 1 ? "" : "s"}
          </p>
        </div>
      </div>

      <div className="px-6 pt-8 pb-10 sm:px-12">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h3 className="text-2xl font-bold">Episodes</h3>
          {show.seasons.length > 1 && (
            <Select value={season} onValueChange={(v) => v && setSeason(v)}>
              <SelectTrigger className="h-10 min-w-36 border-neutral-500 bg-neutral-800 text-base font-semibold">
                <SelectValue>
                  {(v: string) => (v === "none" ? "Other" : `Season ${v}`)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {show.seasons.map((s) => (
                  <SelectItem key={seasonKey(s.season)} value={seasonKey(s.season)}>
                    {s.season == null ? "Other" : `Season ${s.season}`}{" "}
                    <span className="text-muted-foreground">({s.episodes.length})</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        <ol className="divide-y divide-white/10 border-y border-white/10">
          {current?.episodes.map((e, i) => (
            <EpisodeRow key={e.id} ep={e} index={i + 1} highlight={e.id === up?.id} onToggle={toggle} />
          ))}
        </ol>
      </div>
    </div>
  );
}

function EpisodeRow(props: {
  ep: Video;
  index: number;
  highlight: boolean;
  onToggle: (ids: string[], watched: boolean, what: string) => Promise<void>;
}) {
  const { ep, index, highlight, onToggle } = props;
  const p = progressOf(ep);
  return (
    <li
      className={cn(
        "group/ep relative flex items-center gap-4 rounded-md px-2 py-4 transition sm:px-4",
        highlight ? "bg-neutral-800" : "hover:bg-neutral-800/60",
      )}
    >
      <span className="hidden w-6 shrink-0 text-center text-2xl text-neutral-400 sm:block">{ep.episode ?? index}</span>
      <Link
        href={`/watch/${ep.id}`}
        className="relative aspect-video w-32 shrink-0 overflow-hidden rounded bg-neutral-800 sm:w-40"
        aria-label={`Play ${ep.title}`}
      >
        <Img src={media(ep.thumbnail)} className="size-full object-cover" />
        <span className="absolute inset-0 grid place-items-center bg-black/40 opacity-0 transition group-hover/ep:opacity-100">
          <span className="grid size-10 place-items-center rounded-full border-2 border-white bg-black/50">
            <Play className="size-5 fill-white" />
          </span>
        </span>
        {p > 0 && <ProgressBar value={p} className="absolute inset-x-0 bottom-0 rounded-none" />}
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="truncate font-semibold">{ep.title}</p>
          <span className="shrink-0 text-sm text-neutral-400">{fmtRuntime(ep.duration)}</span>
        </div>
        {ep.description && (
          <p className="mt-1 line-clamp-2 text-sm leading-snug text-neutral-400">{ep.description}</p>
        )}
      </div>
      <button
        onClick={() => void onToggle([ep.id], !ep.watched, `"${ep.title}"`)}
        aria-label={ep.watched ? "Mark as not watched" : "Mark as watched"}
        title={ep.watched ? "Watched. Click to mark as not watched." : "Mark as watched"}
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-full border transition",
          ep.watched
            ? "border-success bg-success/15 text-success"
            : "border-white/30 text-white/50 opacity-0 group-hover/ep:opacity-100 hover:border-white hover:text-white",
        )}
      >
        <Check className="size-4" />
      </button>
    </li>
  );
}
