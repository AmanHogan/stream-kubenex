"use client";

import { Info } from "lucide-react";
import { Img } from "@/components/browse/img";
import { PlayButton, useDetails } from "@/components/browse/details";
import { ProgressBar } from "@/components/browse/progress-bar";
import { epCode, fmtLeft, fmtRuntime, media, progressOf, type Show, type Video } from "@/lib/api";
import { nextUp } from "@/lib/library";

/**
 * The billboard at the top of a page: a big picture, the logo or title, a short
 * synopsis, and Play / More Info. Give it a video (Home) or a show (TV Shows page).
 */
export function Hero({ video, show }: { video?: Video | null; show?: Show | null }) {
  const open = useDetails();
  const play = video ?? (show ? nextUp(show) : null);
  if (!play && !show) return <div className="h-24" />;

  const name = show?.name ?? (play?.kind === "episode" && play.show ? play.show : (play?.title ?? ""));
  const art = show?.art || play?.art || show?.thumbnail || play?.thumbnail || "";
  const logo = show?.logo || play?.logo || "";
  const about = show?.description || play?.description || "";
  const p = play ? progressOf(play) : 0;
  const meta = [
    show?.year || play?.year ? String(show?.year ?? play?.year) : "",
    play?.kind === "episode" ? epCode(play) : fmtRuntime(play?.duration),
    show?.genres.slice(0, 3).join(" · ") ?? "",
  ].filter(Boolean);

  return (
    <section className="relative h-[56.25vw] max-h-[85dvh] min-h-[600px] w-full overflow-hidden sm:min-h-[420px]">
      {art && <Img src={media(art)} className="absolute inset-0 size-full object-cover object-top" loading="eager" />}
      <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/35 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black to-transparent" />

      <div className="absolute bottom-[18%] left-4 max-w-xl space-y-4 sm:left-12 lg:max-w-2xl">
        {logo ? (
          <Img
            src={media(logo)}
            alt={name}
            className="max-h-40 max-w-[80%] object-contain object-left drop-shadow-2xl"
            loading="eager"
          />
        ) : (
          <h1 className="text-shadow text-4xl font-black tracking-tight sm:text-6xl lg:text-7xl">{name}</h1>
        )}
        {meta.length > 0 && <p className="text-shadow text-sm font-semibold text-neutral-200">{meta.join("  ·  ")}</p>}
        {play && play.kind === "episode" && p > 0 && (
          <div className="flex items-center gap-3 text-sm text-neutral-200">
            <span className="font-semibold">{play.title}</span>
            <ProgressBar value={p} className="w-32" />
            <span className="text-neutral-400">{fmtLeft(play)}</span>
          </div>
        )}
        {about && <p className="text-shadow line-clamp-2 text-base text-neutral-100 sm:line-clamp-3 sm:text-lg">{about}</p>}
        <div className="flex gap-3 pt-1">
          {play && <PlayButton video={play} label={p > 0 ? "Resume" : "Play"} />}
          <button
            onClick={() => open(show ? { type: "show", name: show.name } : { type: "video", id: play!.id })}
            className="inline-flex h-11 items-center gap-2 rounded-md bg-neutral-500/70 px-6 text-base font-bold transition hover:bg-neutral-500/50"
          >
            <Info className="size-6" /> More Info
          </button>
        </div>
      </div>
    </section>
  );
}
