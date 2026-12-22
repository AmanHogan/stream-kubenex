"use client";

import { VideoCard } from "@/components/browse/cards";
import { Grid } from "@/components/browse/row";
import { BrowseSkeleton, LoadError, PageTitle } from "@/components/browse/states";
import { useLibrary } from "@/lib/library";

export default function ClipsPage() {
  const { library, error, reload } = useLibrary();
  if (!library) return error ? <LoadError message={error} retry={reload} /> : <BrowseSkeleton />;
  return (
    <div className="pt-24">
      <PageTitle title="Clips" count={library.clips.length} />
      {library.clips.length ? (
        <Grid size="wide">
          {library.clips.map((v) => <VideoCard key={v.id} video={v} />)}
        </Grid>
      ) : (
        <p className="px-4 text-neutral-400 sm:px-12">
          No clips yet. Paste a YouTube or other link on the Manage page; short videos land here.
        </p>
      )}
    </div>
  );
}
