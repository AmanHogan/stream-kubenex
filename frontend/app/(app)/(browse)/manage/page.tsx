"use client";

import { useMemo, useState } from "react";
import { HardDrive, Search } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AddVideos } from "@/components/manage/add-videos";
import {
  ArtworkDialog,
  ConfirmDialog,
  EditVideoDialog,
  MarkersDialog,
  MatchDialog,
  ShowInfoDialog,
  SubtitlesDialog,
} from "@/components/manage/dialogs";
import { ShowGroup, VideoRow, type Action } from "@/components/manage/library-list";
import { useAdmin } from "@/components/manage/use-admin";
import { api, type AdminVideo } from "@/lib/api";

type View = "all" | "shows" | "movies" | "clips";

function sortEpisodes(a: AdminVideo, b: AdminVideo): number {
  return (a.season ?? 1e4) - (b.season ?? 1e4) || (a.episode ?? 1e4) - (b.episode ?? 1e4) || (a.title ?? "").localeCompare(b.title ?? "");
}

export default function ManagePage() {
  const { data, error, reload } = useAdmin();
  const [view, setView] = useState<View>("all");
  const [filter, setFilter] = useState("");
  const [action, setAction] = useState<Action | null>(null);
  const refresh = () => void reload();

  const q = filter.trim().toLowerCase();
  const videos = useMemo(() => {
    const all = data?.videos ?? [];
    if (!q) return all;
    return all.filter((v) => [v.title, v.show, v.url, v.uploader].some((t) => t?.toLowerCase().includes(q)));
  }, [data, q]);

  // Downloads and failures show once, under "In progress"; the tabs list the library.
  const working = videos.filter((v) => v.status !== "ready");
  const ready = useMemo(() => videos.filter((v) => v.status === "ready"), [videos]);
  const shows = useMemo(() => {
    const m = new Map<string, AdminVideo[]>();
    for (const v of ready) if (v.kind === "episode") m.set(v.show || "No show", [...(m.get(v.show || "No show") ?? []), v]);
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, eps]) => ({ name, eps: eps.sort(sortEpisodes) }));
  }, [ready]);
  const movies = ready.filter((v) => v.kind === "movie").sort((a, b) => (a.title ?? "").localeCompare(b.title ?? ""));
  const clips = ready.filter((v) => v.kind === "clip");
  const showNames = useMemo(
    () => [...new Set((data?.videos ?? []).map((v) => v.show).filter((s): s is string => Boolean(s)))].sort(),
    [data],
  );

  async function retry(id: string) {
    try {
      await api("POST", `/api/videos/${id}/retry`);
      toast.success("Trying again");
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }

  const close = (o: boolean) => !o && setAction(null);
  const byId = (id: string) => data?.videos.find((v) => v.id === id);
  const dialog = (() => {
    if (!action || !data) return null;
    if ("id" in action) {
      const v = byId(action.id);
      if (!v) return null;
      switch (action.kind) {
        case "edit":
          return (
            <EditVideoDialog
              open
              onOpenChange={close}
              video={v}
              show={v.show ? data.shows[v.show] : undefined}
              showNames={showNames}
              onSaved={refresh}
            />
          );
        case "subs":
          return <SubtitlesDialog open onOpenChange={close} video={v} onChanged={refresh} />;
        case "art":
          return (
            <ArtworkDialog
              open
              onOpenChange={close}
              path={`/api/videos/${v.id}/art`}
              label={v.title ?? v.id}
              artwork={v.artwork}
              onChanged={refresh}
            />
          );
        case "delete":
          return (
            <ConfirmDialog
              open
              onOpenChange={close}
              title={`Delete “${v.title ?? v.url}”?`}
              description="This removes the video file, its subtitles and its watch history from the server. It cannot be undone."
              confirmLabel="Delete"
              onConfirm={async () => {
                await api("DELETE", `/api/videos/${v.id}`);
                toast.success("Deleted");
                refresh();
              }}
            />
          );
      }
    }
    const meta = data.shows[action.name];
    switch (action.kind) {
      case "show-info":
        return <ShowInfoDialog open onOpenChange={close} name={action.name} meta={meta} onSaved={refresh} />;
      case "markers":
        return <MarkersDialog open onOpenChange={close} name={action.name} meta={meta} onSaved={refresh} />;
      case "show-art":
        return (
          <ArtworkDialog
            open
            onOpenChange={close}
            path={`/api/shows/${encodeURIComponent(action.name)}/art`}
            label={action.name}
            artwork={meta?.artwork ?? {}}
            onChanged={refresh}
          />
        );
      case "match":
        return <MatchDialog open onOpenChange={close} name={action.name} meta={meta} onChanged={refresh} />;
    }
  })();

  const disk = data?.disk;
  const used = disk ? ((disk.total_gb - disk.free_gb) / disk.total_gb) * 100 : 0;
  const rowProps = { act: setAction, retry: (id: string) => void retry(id), changed: refresh };

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 pt-24 pb-10 sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="text-3xl font-bold">Manage library</h1>
          <p className="mt-1 text-neutral-400">Add videos, fix titles, subtitles and artwork. Changes show on the Roku right away.</p>
        </div>
        {disk && (
          <div className="w-72 space-y-1.5" title={`The server stops new downloads below ${disk.min_free_gb} GB free.`}>
            <div className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 text-neutral-300">
                <HardDrive className="size-4" /> Video disk
              </span>
              <span className="text-neutral-400 tabular-nums">
                {disk.free_gb.toFixed(0)} GB free of {disk.total_gb.toFixed(0)} GB
              </span>
            </div>
            <Progress value={used} />
          </div>
        )}
      </header>

      <AddVideos onAdded={refresh} />

      {error && <p className="rounded-lg bg-destructive/15 px-4 py-3 text-sm text-destructive">{error}</p>}

      {working.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xl font-bold">In progress</h2>
          <ul className="rounded-xl border border-white/10 bg-neutral-950 p-1">
            {working.map((v) => (
              <VideoRow key={v.id} v={v} {...rowProps} />
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Tabs value={view} onValueChange={(v) => setView(v as View)}>
            <TabsList>
              <TabsTrigger value="all">All {data && <Count n={ready.length} />}</TabsTrigger>
              <TabsTrigger value="shows">TV shows {data && <Count n={shows.length} />}</TabsTrigger>
              <TabsTrigger value="movies">Movies {data && <Count n={movies.length} />}</TabsTrigger>
              <TabsTrigger value="clips">Clips {data && <Count n={clips.length} />}</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="relative w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-neutral-500" />
            <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by title, show or link" className="pl-9" />
          </div>
        </div>

        {!data && !error && (
          <div className="space-y-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-16 w-full bg-neutral-900" />
            ))}
          </div>
        )}

        {data && view === "shows" && (
          <ul className="space-y-3">
            {shows.map((s) => (
              <ShowGroup key={s.name} name={s.name} episodes={s.eps} meta={data.shows[s.name]} defaultOpen={Boolean(q)} {...rowProps} />
            ))}
          </ul>
        )}
        {data && view !== "shows" && (
          <ul className="rounded-xl border border-white/10 bg-neutral-950 p-1">
            {(view === "movies" ? movies : view === "clips" ? clips : ready).map((v) => (
              <VideoRow key={v.id} v={v} {...rowProps} />
            ))}
          </ul>
        )}
        {data && !ready.length && <p className="text-neutral-500">Nothing here{q ? ` matches “${filter}”` : " yet"}.</p>}
      </section>

      {dialog}
    </div>
  );
}

function Count({ n }: { n: number }) {
  return <span className="ml-1 text-xs text-neutral-500 tabular-nums">{n}</span>;
}
