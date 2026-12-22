"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { MoviePoster, ShowPoster, VideoCard } from "@/components/browse/cards";
import { Grid } from "@/components/browse/row";
import { BrowseSkeleton, LoadError, PageTitle } from "@/components/browse/states";
import { useLibrary } from "@/lib/library";

function Results() {
  const { library, error, reload, videos } = useLibrary();
  const q = (useSearchParams().get("q") ?? "").trim().toLowerCase();
  if (!library) return error ? <LoadError message={error} retry={reload} /> : <BrowseSkeleton />;

  const hit = (...texts: (string | null | undefined)[]) => texts.some((t) => t?.toLowerCase().includes(q));
  const shows = library.shows.filter((s) => hit(s.name, s.description, ...s.genres));
  const movies = library.movies.filter((v) => hit(v.title, v.description));
  const clips = library.clips.filter((v) => hit(v.title, v.uploader, v.description));
  const episodes = [...videos.values()].filter((v) => v.kind === "episode" && hit(v.title)).slice(0, 40);
  const none = !shows.length && !movies.length && !clips.length && !episodes.length;

  return (
    <div className="space-y-10 pt-24">
      {none && (
        <p className="px-4 text-neutral-300 sm:px-12">
          Nothing matches “{q}”. Try a show name, a movie title or an episode title.
        </p>
      )}
      {(shows.length > 0 || movies.length > 0) && (
        <section>
          <PageTitle title="Shows and movies" count={shows.length + movies.length} />
          <Grid size="poster">
            {shows.map((s) => <ShowPoster key={s.name} show={s} />)}
            {movies.map((v) => <MoviePoster key={v.id} video={v} />)}
          </Grid>
        </section>
      )}
      {episodes.length > 0 && (
        <section>
          <PageTitle title="Episodes" count={episodes.length} />
          <Grid size="wide">
            {episodes.map((v) => <VideoCard key={v.id} video={v} />)}
          </Grid>
        </section>
      )}
      {clips.length > 0 && (
        <section>
          <PageTitle title="Clips" count={clips.length} />
          <Grid size="wide">
            {clips.map((v) => <VideoCard key={v.id} video={v} />)}
          </Grid>
        </section>
      )}
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<BrowseSkeleton />}>
      <Results />
    </Suspense>
  );
}
