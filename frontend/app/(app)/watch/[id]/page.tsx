"use client";

import { Suspense, useCallback } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { NotFound, Player } from "@/components/player/player";
import { useLibrary } from "@/lib/library";

function Watch() {
  const { id } = useParams<{ id: string }>();
  const fromStart = useSearchParams().get("from") === "start";
  const { library, videos, reload } = useLibrary();
  const onExit = useCallback(() => void reload(), [reload]);

  if (!library) return <div className="fixed inset-0 bg-black" />;
  const video = videos.get(id);
  if (!video) return <NotFound />;
  const next = video.next_id ? (videos.get(video.next_id) ?? null) : null;
  const startAt = fromStart || video.watched ? 0 : video.position;

  // key: a new id (Up Next) mounts a fresh player.
  return <Player key={video.id} video={video} next={next} startAt={startAt} onExit={onExit} />;
}

export default function WatchPage() {
  return (
    <Suspense fallback={<div className="fixed inset-0 bg-black" />}>
      <Watch />
    </Suspense>
  );
}
