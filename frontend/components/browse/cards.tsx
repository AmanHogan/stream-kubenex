"use client";

import Link from "next/link";
import { Play } from "lucide-react";
import { Img } from "@/components/browse/img";
import { ProgressBar } from "@/components/browse/progress-bar";
import { useDetails } from "@/components/browse/details";
import { displayName, epCode, fmtLeft, fmtRuntime, media, progressOf, type Show, type Video } from "@/lib/api";
import { cn } from "@/lib/utils";

const lift =
  "transition duration-200 hover:z-10 hover:scale-[1.04] hover:ring-2 hover:ring-white/80 focus-visible:scale-[1.04] focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none";

/** Tall 2:3 box art for a show or movie. Without box art: the wide picture with the name on it. */
function Poster(props: { boxart: string; fallback: string; logo: string; name: string; onClick: () => void; badge?: string }) {
  const { boxart, fallback, logo, name, onClick, badge } = props;
  return (
    <button
      onClick={onClick}
      title={name}
      className={cn("group/poster relative aspect-[2/3] w-full overflow-hidden rounded-md bg-neutral-800 text-left", lift)}
    >
      {boxart ? (
        <Img src={media(boxart)} alt={name} className="size-full object-cover" />
      ) : (
        <>
          <Img src={media(fallback)} className="size-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-3">
            {logo ? (
              <Img src={media(logo)} alt={name} className="max-h-16 w-full object-contain object-left" />
            ) : (
              <p className="text-shadow line-clamp-3 text-lg leading-tight font-black">{name}</p>
            )}
          </div>
        </>
      )}
      {badge && (
        <span className="absolute top-2 left-2 rounded-sm bg-primary px-1.5 py-0.5 text-[10px] font-bold tracking-wide uppercase">
          {badge}
        </span>
      )}
    </button>
  );
}

export function ShowPoster({ show }: { show: Show }) {
  const open = useDetails();
  // "New" when nothing in the show has been started yet.
  const untouched = show.seasons.every((s) => s.episodes.every((e) => !e.watched && !e.position));
  return (
    <Poster
      boxart={show.boxart}
      fallback={show.art || show.thumbnail}
      logo={show.logo}
      name={show.name}
      onClick={() => open({ type: "show", name: show.name })}
      badge={untouched ? "New" : undefined}
    />
  );
}

export function MoviePoster({ video }: { video: Video }) {
  const open = useDetails();
  const p = progressOf(video);
  return (
    <div className="space-y-1.5">
      <Poster
        boxart={video.boxart}
        fallback={video.art || video.thumbnail}
        logo={video.logo}
        name={video.title}
        onClick={() => open({ type: "video", id: video.id })}
      />
      {p > 0 && <ProgressBar value={p} />}
    </div>
  );
}

/**
 * Wide 16:9 card for one video: Continue Watching, Recently Added, clips.
 * play=true starts the video on click (Continue Watching); otherwise it opens details.
 */
export function VideoCard({ video, play = false }: { video: Video; play?: boolean }) {
  const open = useDetails();
  const p = progressOf(video);
  const name = displayName(video);
  const sub = video.kind === "episode" ? [epCode(video), video.title].filter(Boolean).join(" · ") : fmtRuntime(video.duration);
  const picture = (
    <>
      <Img src={media(video.thumbnail || video.art)} alt="" className="size-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/10 to-transparent" />
      {play && (
        <span className="absolute inset-0 grid place-items-center opacity-0 transition group-hover/card:opacity-100">
          <span className="grid size-12 place-items-center rounded-full border-2 border-white bg-black/50">
            <Play className="size-6 fill-white" />
          </span>
        </span>
      )}
      <div className="absolute inset-x-0 bottom-0 space-y-1.5 p-3">
        <p className="text-shadow truncate text-sm font-bold">{name}</p>
        {p > 0 && <ProgressBar value={p} />}
      </div>
    </>
  );
  const cls = cn("group/card relative block aspect-video w-full overflow-hidden rounded-md bg-neutral-800 text-left", lift);
  return (
    <div className="space-y-1">
      {play ? (
        <Link href={`/watch/${video.id}`} className={cls} title={`${name} — ${sub}`}>
          {picture}
        </Link>
      ) : (
        <button className={cls} onClick={() => open({ type: "video", id: video.id })} title={`${name} — ${sub}`}>
          {picture}
        </button>
      )}
      <p className="truncate px-0.5 text-xs text-neutral-400">
        {sub}
        {play && p > 0 && <span className="text-neutral-500"> · {fmtLeft(video)}</span>}
      </p>
    </div>
  );
}
