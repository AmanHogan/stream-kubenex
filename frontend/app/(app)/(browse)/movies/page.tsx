"use client";

import { MoviePoster } from "@/components/browse/cards";
import { Grid } from "@/components/browse/row";
import { BrowseSkeleton, LoadError, PageTitle } from "@/components/browse/states";
import { useLibrary } from "@/lib/library";

export default function MoviesPage() {
  const { library, error, reload } = useLibrary();
  if (!library) return error ? <LoadError message={error} retry={reload} /> : <BrowseSkeleton />;
  const movies = [...library.movies].sort((a, b) => a.title.localeCompare(b.title));
  return (
    <div className="pt-24">
      <PageTitle title="Movies" count={movies.length} />
      <Grid size="poster">
        {movies.map((v) => <MoviePoster key={v.id} video={v} />)}
      </Grid>
    </div>
  );
}
