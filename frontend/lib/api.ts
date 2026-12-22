// Types and calls for the stream-kubenex FastAPI backend (downloader/app/main.py).
// The browser talks to the same origin: nginx sends /api/* to FastAPI and serves
// /media/* from disk, so there is no CORS and no API base URL to configure.

export type Kind = "movie" | "episode" | "clip";

export interface Subtitle {
  id: number;
  url: string;
  language: string;
  label: string;
  forced: boolean;
  sdh: boolean;
  source: string;
}

/** A ready video, as /api/library gives it (the Roku reads the same feed). */
export interface Video {
  id: string;
  title: string;
  uploader: string | null;
  duration: number | null;
  description: string | null;
  kind: Kind;
  show: string | null;
  season: number | null;
  episode: number | null;
  year: number | null;
  position: number;
  watched: boolean;
  last_watched_at: number | null;
  intro_start: number | null;
  intro_end: number | null;
  credits_before_end: number | null;
  url: string;
  thumbnail: string;
  subtitles: Subtitle[];
  credits_at: number | null;
  remaining: number | null;
  next_id: string | null;
  prev_id: string | null;
  art: string;
  boxart: string;
  logo: string;
}

export interface Season {
  season: number | null;
  episodes: Video[];
}

export interface Show {
  name: string;
  thumbnail: string;
  episode_count: number;
  season_count: number;
  seasons: Season[];
  art: string;
  boxart: string;
  logo: string;
  year: number | null;
  description: string | null;
  genres: string[];
}

export interface Library {
  hero: Video | null;
  continue: Video[];
  recently_watched: Video[];
  recent: Video[];
  shows: Show[];
  movies: Video[];
  clips: Video[];
}

export type Status = "queued" | "downloading" | "converting" | "ready" | "failed";

export interface Artwork {
  background?: string;
  boxart?: string;
  logo?: string;
}

/** A video row from /api/videos (token needed): every status, not only ready ones. */
export interface AdminVideo {
  id: string;
  /** The source page until the video is ready; then the video file. */
  url: string;
  status: Status;
  progress: number;
  title: string | null;
  uploader: string | null;
  duration: number | null;
  description: string | null;
  error: string | null;
  size_bytes: number | null;
  created_at: number;
  sniffed: boolean;
  source: "url" | "upload";
  kind: Kind;
  show: string | null;
  season: number | null;
  episode: number | null;
  year: number | null;
  position: number;
  watched: boolean;
  intro_start: number | null;
  intro_end: number | null;
  credits_before_end: number | null;
  /** The audio language kept on import (ISO 639-2), or null when not known. */
  audio_lang?: string | null;
  subtitles: Subtitle[];
  artwork: Artwork;
  thumbnail: string;
}

export interface ShowMeta {
  name: string;
  intro_start: number | null;
  intro_end: number | null;
  credits_before_end: number | null;
  year: number | null;
  description: string | null;
  artwork: Artwork;
  tvmaze: { id: number; name: string; fetched_at: number } | null;
  genres: string[];
  anime: { mal_id: number; title: string } | null;
}

export interface Disk {
  free_gb: number;
  total_gb: number;
  min_free_gb: number;
}

export interface AdminData {
  videos: AdminVideo[];
  shows: Record<string, ShowMeta>;
  disk: Disk;
}

// --- token -----------------------------------------------------------------------

const TOKEN_KEY = "apiToken";

/** The API token, from this browser only ("remember me" or this tab). */
export function getToken(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(TOKEN_KEY) ?? sessionStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setToken(token: string, remember: boolean): void {
  clearToken();
  (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage can be off (private mode); nothing to clear then.
  }
}

// --- requests ----------------------------------------------------------------------

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function errorFrom(res: Response): Promise<ApiError> {
  const body = (await res.json().catch(() => ({}))) as { detail?: unknown };
  const detail = typeof body.detail === "string" ? body.detail : res.statusText;
  return new ApiError(detail || `HTTP ${res.status}`, res.status);
}

/** JSON request with the token. Throws ApiError on any non-2xx answer. */
export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { "X-Api-Token": getToken() };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw await errorFrom(res);
  return (res.status === 204 ? null : await res.json()) as T;
}

/** Sends a file as the raw request body (subtitles, artwork). */
export async function sendFile<T>(method: string, path: string, file: File): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: { "X-Api-Token": getToken(), "Content-Type": file.type || "application/octet-stream" },
    body: file,
  });
  if (!res.ok) throw await errorFrom(res);
  return (await res.json()) as T;
}

/** Checks a token without storing it: 200 good, 401 wrong, 503 server has none. */
export async function checkToken(token: string): Promise<number> {
  const res = await fetch("/api/videos", { headers: { "X-Api-Token": token } });
  return res.status;
}

/** The library feed. No token: the Roku reads it too. */
export async function getLibrary(): Promise<Library> {
  const res = await fetch("/api/library", { cache: "no-store" });
  if (!res.ok) throw await errorFrom(res);
  return (await res.json()) as Library;
}

/** Where the player is. No token (same as the Roku). keepalive lets it finish on page exit. */
export function reportProgress(id: string, position: number): void {
  void fetch(`/api/progress/${id}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ position: Math.max(0, Math.floor(position)) }),
    keepalive: true,
  }).catch(() => undefined);
}

export async function setWatched(ids: string[], watched: boolean): Promise<void> {
  await api("POST", "/api/watched", { ids, watched });
}

// --- media links and formatting ------------------------------------------------------

/**
 * The API gives full links with the LAN address (the Roku needs them). The web app
 * uses only the path, so it works at every address: LAN, Tailscale, stream.amanhogan.com.
 */
export function media(url: string | null | undefined): string {
  if (!url) return "";
  try {
    const u = new URL(url, "http://x");
    return u.pathname.startsWith("/media/") ? u.pathname + u.search : url;
  } catch {
    return url;
  }
}

/** "1h 4m", "45m". */
export function fmtRuntime(seconds: number | null | undefined): string {
  if (!seconds) return "";
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h ? `${h}h ${m}m` : `${Math.max(1, m)}m`;
}

/** "1:02:03", "4:05". */
export function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** "20m left". */
export function fmtLeft(v: Pick<Video, "duration" | "position">): string {
  if (!v.duration || !v.position) return "";
  return `${fmtRuntime(v.duration - v.position)} left`;
}

/** "S2:E5". */
export function epCode(v: Pick<Video, "season" | "episode">): string {
  if (v.season == null && v.episode == null) return "";
  return `S${v.season ?? "?"}:E${v.episode ?? "?"}`;
}

/** The big name on a card: the show for an episode, the title otherwise. */
export function displayName(v: Pick<Video, "kind" | "show" | "title">): string {
  return v.kind === "episode" && v.show ? v.show : v.title;
}

export function progressOf(v: Pick<Video, "duration" | "position" | "watched">): number {
  if (v.watched || !v.duration || !v.position) return 0;
  return Math.min(1, v.position / v.duration);
}

/** Marker times are typed as m:ss or plain seconds. "" means not set. */
export function parseTime(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  const m = /^(?:(\d+):)?(\d+)$/.exec(t);
  if (!m) throw new Error(`"${t}" is not a time. Use m:ss, like 1:30.`);
  return Number(m[1] ?? 0) * 60 + Number(m[2]);
}

export function fmtTime(s: number | null | undefined): string {
  return s == null ? "" : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** File types the server imports (IMPORT_EXTS in main.py). */
export const IMPORT_EXTS = [".mp4", ".m4v", ".mov", ".mkv", ".webm", ".avi", ".ts", ".mts", ".wmv", ".flv", ".mpg", ".mpeg"];

/** Audio languages the import can keep. "first" = the file's own default track. */
export const AUDIO_CHOICES: Record<string, string> = {
  eng: "English",
  jpn: "Japanese",
  spa: "Spanish",
  hin: "Hindi",
  fre: "French",
  ger: "German",
  ita: "Italian",
  por: "Portuguese",
  kor: "Korean",
  chi: "Chinese",
  first: "The file’s default",
};

/** "eng" → "English audio"; "" when the server does not know. */
export function audioLabel(code: string | null | undefined): string {
  if (!code || code === "und") return "";
  return `${AUDIO_CHOICES[code] ?? code.toUpperCase()} audio`;
}
