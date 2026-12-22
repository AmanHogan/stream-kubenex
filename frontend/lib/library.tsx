"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getLibrary, type Library, type Show, type Video } from "@/lib/api";

interface LibraryState {
  library: Library | null;
  error: string | null;
  /** Every ready video by id: movies, clips and every episode. */
  videos: Map<string, Video>;
  shows: Map<string, Show>;
  reload: () => Promise<void>;
}

const LibraryContext = createContext<LibraryState | null>(null);

/** Loads /api/library once and again when the tab comes back into view. */
export function LibraryProvider({ children }: { children: ReactNode }) {
  const [library, setLibrary] = useState<Library | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(
    () =>
      getLibrary().then(
        (lib) => {
          setLibrary(lib);
          setError(null);
        },
        (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
      ),
    [],
  );

  useEffect(() => {
    getLibrary().then(setLibrary, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    const onVisible = () => {
      if (document.visibilityState === "visible") void reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [reload]);

  const value = useMemo<LibraryState>(() => {
    const videos = new Map<string, Video>();
    const shows = new Map<string, Show>();
    if (library) {
      const lists = [library.continue, library.recently_watched, library.recent, library.movies, library.clips];
      for (const list of lists) for (const v of list) videos.set(v.id, v);
      for (const s of library.shows) {
        shows.set(s.name, s);
        // The show's own episode list is the full one; let it win.
        for (const season of s.seasons) for (const v of season.episodes) videos.set(v.id, v);
      }
      if (library.hero) videos.set(library.hero.id, videos.get(library.hero.id) ?? library.hero);
    }
    return { library, error, videos, shows, reload };
  }, [library, error, reload]);

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary(): LibraryState {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error("useLibrary must be used inside LibraryProvider");
  return ctx;
}

/** The episode to play next for a show: the one in progress, else the first unwatched. */
export function nextUp(show: Show): Video | null {
  const eps = show.seasons.flatMap((s) => s.episodes);
  const started = eps.filter((e) => e.position > 0 && !e.watched);
  if (started.length) return started.reduce((a, b) => ((a.last_watched_at ?? 0) >= (b.last_watched_at ?? 0) ? a : b));
  return eps.find((e) => !e.watched) ?? eps[0] ?? null;
}
