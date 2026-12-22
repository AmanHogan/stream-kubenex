"use client";

import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { CircleCheck, CircleX, Download, FileVideo, Link2, Loader2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, AUDIO_CHOICES, getToken, IMPORT_EXTS } from "@/lib/api";
import { cn } from "@/lib/utils";

interface Upload {
  key: string;
  name: string;
  size: number;
  sent: number;
  /** Language to keep when the file has several. */
  audio: string;
  state: "queued" | "sending" | "done" | "failed";
  error?: string;
  xhr?: XMLHttpRequest;
}

function fmtBytes(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)} GB`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(0)} MB`;
  return `${Math.max(1, Math.round(n / 1e3))} KB`;
}

/** Paste a link, or drop files from this computer. Files go up one at a time. */
export function AddVideos({ onAdded }: { onAdded: () => void }) {
  const [url, setUrl] = useState("");
  const [sending, setSending] = useState(false);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [over, setOver] = useState(false);
  const [audio, setAudio] = useState("eng");
  const picker = useRef<HTMLInputElement>(null);
  const running = useRef(false);
  const queue = useRef<Upload[]>([]);
  const fileFor = useRef(new Map<string, File>()).current;

  const active = uploads.some((u) => u.state === "queued" || u.state === "sending");

  // Closing the tab stops an upload; ask first.
  useEffect(() => {
    if (!active) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active]);

  async function download(e: FormEvent) {
    e.preventDefault();
    const link = url.trim();
    if (!link) return;
    setSending(true);
    try {
      await api("POST", "/api/downloads", { url: link });
      toast.success("Download started", { description: link });
      setUrl("");
      onAdded();
    } catch (err) {
      toast.error("Could not start the download", { description: err instanceof Error ? err.message : String(err) });
    } finally {
      setSending(false);
    }
  }

  const patch = (key: string, change: Partial<Upload>) =>
    setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...change } : u)));

  function sendOne(u: Upload): Promise<void> {
    return new Promise((resolve) => {
      const xhr = new XMLHttpRequest();
      patch(u.key, { state: "sending", xhr });
      xhr.open("POST", `/api/uploads?filename=${encodeURIComponent(u.name)}&audio=${u.audio}`);
      xhr.setRequestHeader("X-Api-Token", getToken());
      xhr.setRequestHeader("Content-Type", "application/octet-stream");
      xhr.upload.onprogress = (e) => patch(u.key, { sent: e.loaded });
      xhr.onload = () => {
        if (xhr.status < 300) {
          patch(u.key, { state: "done", sent: u.size, xhr: undefined });
          onAdded();
        } else {
          let detail = xhr.statusText || `HTTP ${xhr.status}`;
          try {
            detail = (JSON.parse(xhr.responseText) as { detail?: string }).detail ?? detail;
          } catch {
            // not JSON
          }
          patch(u.key, { state: "failed", error: detail, xhr: undefined });
        }
        resolve();
      };
      xhr.onerror = () => {
        patch(u.key, { state: "failed", error: "Network error", xhr: undefined });
        resolve();
      };
      xhr.onabort = () => {
        patch(u.key, { state: "failed", error: "Cancelled", xhr: undefined });
        resolve();
      };
      xhr.send(fileFor.get(u.key)!);
    });
  }

  async function drain() {
    if (running.current) return;
    running.current = true;
    while (queue.current.length) await sendOne(queue.current.shift()!);
    running.current = false;
  }

  function add(files: FileList | File[]) {
    const list = [...files];
    const bad = list.filter((f) => !IMPORT_EXTS.some((x) => f.name.toLowerCase().endsWith(x)));
    if (bad.length) toast.error(`Skipped ${bad.map((f) => f.name).join(", ")}`, { description: "Not a video type the server imports." });
    const fresh = list
      .filter((f) => !bad.includes(f))
      .map((f): Upload => {
        const key = `${f.name}-${f.size}-${Date.now()}-${Math.random()}`;
        fileFor.set(key, f);
        return { key, name: f.name, size: f.size, sent: 0, audio, state: "queued" };
      });
    if (!fresh.length) return;
    setUploads((u) => [...u, ...fresh]);
    queue.current.push(...fresh);
    void drain();
  }

  function cancel(u: Upload) {
    if (u.xhr) u.xhr.abort();
    else {
      queue.current = queue.current.filter((q) => q.key !== u.key);
      patch(u.key, { state: "failed", error: "Cancelled" });
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    if (e.dataTransfer.files.length) add(e.dataTransfer.files);
  }

  return (
    <section className="grid gap-4 lg:grid-cols-2">
      <form onSubmit={download} className="flex flex-col gap-3 rounded-xl border border-white/10 bg-neutral-950 p-5">
        <div className="flex items-center gap-2 font-semibold">
          <Link2 className="size-5 text-primary" /> Download from a link
        </div>
        <p className="text-sm text-neutral-400">
          YouTube, Vimeo and most video sites. The cluster downloads it with yt-dlp as H.264 MP4, so the Roku plays it
          directly.
        </p>
        <div className="mt-auto flex gap-2">
          <Input
            type="url"
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://…"
            className="h-10 flex-1 bg-neutral-900"
          />
          <Button type="submit" disabled={sending} className="h-10 px-4">
            {sending ? <Loader2 className="animate-spin" /> : <Download />} Download
          </Button>
        </div>
      </form>

      <div className="flex flex-col gap-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
          onClick={() => picker.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && picker.current?.click()}
          className={cn(
            "flex flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-5 text-center transition",
            over ? "border-primary bg-primary/10" : "border-white/15 bg-neutral-950 hover:border-white/40",
          )}
        >
          <Upload className={cn("size-8", over ? "text-primary" : "text-neutral-400")} />
          <p className="font-semibold">Drop video files here, or click to choose</p>
          <p className="text-xs text-neutral-500">
            {IMPORT_EXTS.join(" ")}. Big files: convert them on the Mac first with “Convert for Roku”.
          </p>
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            accept={`video/*,${IMPORT_EXTS.join(",")}`}
            onChange={(e) => {
              if (e.target.files) add(e.target.files);
              e.target.value = "";
            }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
          <label htmlFor="audio-language" className="text-neutral-400">
            If a file has several audio languages, keep
          </label>
          <Select value={audio} onValueChange={(v) => v && setAudio(v)}>
            <SelectTrigger id="audio-language" className="min-w-44 bg-neutral-900">
              <SelectValue>{AUDIO_CHOICES[audio]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {Object.entries(AUDIO_CHOICES).map(([code, name]) => (
                <SelectItem key={code} value={code}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {uploads.length > 0 && (
        <ul className="space-y-2 lg:col-span-2">
          {uploads.map((u) => (
            <li key={u.key} className="flex items-center gap-3 rounded-lg bg-neutral-950 px-4 py-3 text-sm">
              <FileVideo className="size-5 shrink-0 text-neutral-400" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex justify-between gap-3">
                  <span className="truncate font-medium">{u.name}</span>
                  <span className="shrink-0 text-neutral-400 tabular-nums">
                    {u.state === "failed"
                      ? u.error
                      : u.state === "done"
                        ? "Uploaded. Converting on the server…"
                        : u.state === "queued"
                          ? `Waiting · ${fmtBytes(u.size)}`
                          : `${fmtBytes(u.sent)} of ${fmtBytes(u.size)} · ${Math.floor((u.sent / u.size) * 100)}%`}
                  </span>
                </div>
                {(u.state === "sending" || u.state === "queued") && <Progress value={(u.sent / u.size) * 100} />}
              </div>
              {u.state === "done" && <CircleCheck className="size-5 text-success" />}
              {u.state === "failed" && <CircleX className="size-5 text-destructive" />}
              {(u.state === "sending" || u.state === "queued") && (
                <Button variant="ghost" size="icon-sm" onClick={() => cancel(u)} aria-label={`Cancel ${u.name}`}>
                  <X />
                </Button>
              )}
            </li>
          ))}
          {!active && (
            <li>
              <Button variant="ghost" size="sm" onClick={() => setUploads([])}>
                Clear the list
              </Button>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
