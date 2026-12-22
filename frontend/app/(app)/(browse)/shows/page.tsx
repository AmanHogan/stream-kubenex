"use client";

import { Hero } from "@/components/browse/hero";
import { ShowPoster } from "@/components/browse/cards";
import { Grid } from "@/components/browse/row";
import { BrowseSkeleton, LoadError, PageTitle } from "@/components/browse/states";
import { useLibrary } from "@/lib/library";

export default function ShowsPage() {
  const { library, error, reload } = useLibrary();
  if (!library) return error ? <LoadError message={error} retry={reload} /> : <BrowseSkeleton />;
  // The billboard: the show you watched last, else the newest one with a background.
  const lastShow = library.continue.find((v) => v.kind === "episode")?.show;
  const featured =
    library.shows.find((s) => s.name === lastShow) ?? library.shows.find((s) => s.art) ?? library.shows[0];
  return (
    <>
      <Hero show={featured} />
      <div className="relative z-10 -mt-[4vw]">
        <PageTitle title="TV Shows" count={library.shows.length} />
        <Grid size="poster">
          {library.shows.map((s) => <ShowPoster key={s.name} show={s} />)}
        </Grid>
      </div>
    </>
  );
}
