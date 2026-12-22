"use client";

import { Hero } from "@/components/browse/hero";
import { MoviePoster, ShowPoster, VideoCard } from "@/components/browse/cards";
import { Row } from "@/components/browse/row";
import { BrowseSkeleton, LoadError } from "@/components/browse/states";
import { useLibrary } from "@/lib/library";

export default function HomePage() {
  const { library, error, reload } = useLibrary();
  if (!library) return error ? <LoadError message={error} retry={reload} /> : <BrowseSkeleton />;

  // One row per genre, like Netflix, for genres with at least two shows.
  const genres = new Map<string, typeof library.shows>();
  for (const s of library.shows) for (const g of s.genres) genres.set(g, [...(genres.get(g) ?? []), s]);
  const genreRows = [...genres.entries()].filter(([, list]) => list.length >= 2).sort((a, b) => b[1].length - a[1].length);

  const empty = !library.recent.length && !library.shows.length && !library.movies.length && !library.clips.length;

  return (
    <>
      <Hero video={library.hero} show={library.shows.find((s) => s.name === library.hero?.show)} />
      <div className="relative z-10 -mt-[6vw] space-y-6 pb-8 sm:space-y-10">
        {empty && (
          <p className="px-4 text-neutral-300 sm:px-12">
            The library is empty. Add a video on the Manage page.
          </p>
        )}
        <Row title="Continue Watching" size="wide">
          {library.continue.map((v) => <VideoCard key={v.id} video={v} play />)}
        </Row>
        <Row title="Recently Added" size="wide">
          {library.recent.map((v) => <VideoCard key={v.id} video={v} />)}
        </Row>
        <Row title="TV Shows" size="poster">
          {library.shows.map((s) => <ShowPoster key={s.name} show={s} />)}
        </Row>
        <Row title="Movies" size="poster">
          {library.movies.map((v) => <MoviePoster key={v.id} video={v} />)}
        </Row>
        {genreRows.map(([g, list]) => (
          <Row key={g} title={g} size="poster">
            {list.map((s) => <ShowPoster key={s.name} show={s} />)}
          </Row>
        ))}
        <Row title="Watch It Again" size="wide">
          {library.recently_watched.map((v) => <VideoCard key={v.id} video={v} />)}
        </Row>
        <Row title="Clips" size="wide">
          {library.clips.map((v) => <VideoCard key={v.id} video={v} />)}
        </Row>
      </div>
    </>
  );
}
