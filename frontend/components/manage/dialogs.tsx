"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Loader2, Search, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { Img } from "@/components/browse/img";
import {
  api,
  fmtTime,
  media,
  parseTime,
  sendFile,
  type AdminVideo,
  type Artwork,
  type Kind,
  type ShowMeta,
} from "@/lib/api";
import { cn } from "@/lib/utils";

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** A dialog with a form: Save runs `save`; an error shows above the buttons. */
function FormDialog(props: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: ReactNode;
  save?: () => Promise<void>;
  saveLabel?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  const { open, onOpenChange, title, description, save, saveLabel = "Save", wide, children } = props;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!save) return;
    setBusy(true);
    setError("");
    try {
      await save();
      onOpenChange(false);
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn("max-h-[90dvh] overflow-y-auto", wide ? "sm:max-w-3xl" : "sm:max-w-lg")}>
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle className="text-lg">{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          {children}
          {error && <p className="rounded-md bg-destructive/15 px-3 py-2 text-sm text-destructive">{error}</p>}
          {save && (
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy && <Loader2 className="animate-spin" />}
                {saveLabel}
              </Button>
            </DialogFooter>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, hint, className, children }: { label: string; hint?: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label className="text-xs text-neutral-400">{label}</Label>
      {children}
      {hint && <p className="text-xs text-neutral-500">{hint}</p>}
    </div>
  );
}

const int = (s: string): number | null => (s.trim() === "" ? null : Number(s));

// --- Edit a video -----------------------------------------------------------------------

const KINDS: { value: Kind; label: string }[] = [
  { value: "movie", label: "Movie" },
  { value: "episode", label: "TV episode" },
  { value: "clip", label: "Clip" },
];

export function EditVideoDialog(props: {
  video: AdminVideo;
  show?: ShowMeta;
  showNames: string[];
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSaved: () => void;
}) {
  const { video: v, show: sm, showNames, open, onOpenChange, onSaved } = props;
  const [kind, setKind] = useState<Kind>(v.kind);
  const [title, setTitle] = useState(v.title ?? "");
  const [show, setShow] = useState(v.show ?? "");
  const [season, setSeason] = useState(v.season?.toString() ?? "");
  const [episode, setEpisode] = useState(v.episode?.toString() ?? "");
  const [year, setYear] = useState(v.year?.toString() ?? "");
  const [description, setDescription] = useState(v.description ?? "");
  const [introStart, setIntroStart] = useState(fmtTime(v.intro_start));
  const [introEnd, setIntroEnd] = useState(fmtTime(v.intro_end));
  const [credits, setCredits] = useState(fmtTime(v.credits_before_end));

  const showHint = (s: number | null | undefined) => (s == null ? "m:ss" : `show: ${fmtTime(s)}`);

  async function save() {
    await api("PATCH", `/api/videos/${v.id}`, {
      kind,
      title,
      show: show.trim() || null,
      season: int(season),
      episode: int(episode),
      year: int(year),
      description,
      intro_start: parseTime(introStart),
      intro_end: parseTime(introEnd),
      credits_before_end: parseTime(credits),
    });
    toast.success(`Saved “${title}”`);
    onSaved();
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Edit video"
      description="What the Roku and this site show. Episodes need a show name to group into a show."
      save={save}
      wide
    >
      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="Type">
          <Select items={KINDS} value={kind} onValueChange={(k) => k && setKind(k as Kind)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {KINDS.map((k) => (
                <SelectItem key={k.value} value={k.value}>
                  {k.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Title" className="sm:col-span-3">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} />
        </Field>
        {kind === "episode" && (
          <>
            <Field label="Show" className="sm:col-span-2">
              <Input value={show} onChange={(e) => setShow(e.target.value)} list="show-names" maxLength={200} />
              <datalist id="show-names">
                {showNames.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </Field>
            <Field label="Season">
              <Input type="number" min={0} value={season} onChange={(e) => setSeason(e.target.value)} />
            </Field>
            <Field label="Episode">
              <Input type="number" min={0} value={episode} onChange={(e) => setEpisode(e.target.value)} />
            </Field>
            <Field label="Intro starts">
              <Input value={introStart} onChange={(e) => setIntroStart(e.target.value)} placeholder={showHint(sm?.intro_start)} />
            </Field>
            <Field label="Intro ends">
              <Input value={introEnd} onChange={(e) => setIntroEnd(e.target.value)} placeholder={showHint(sm?.intro_end)} />
            </Field>
            <Field label="Credits (before end)" className="sm:col-span-2">
              <Input
                value={credits}
                onChange={(e) => setCredits(e.target.value)}
                placeholder={showHint(sm?.credits_before_end)}
              />
            </Field>
          </>
        )}
        {kind === "movie" && (
          <Field label="Year">
            <Input type="number" min={1880} max={2100} value={year} onChange={(e) => setYear(e.target.value)} />
          </Field>
        )}
        <Field label="Description" className="sm:col-span-4">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} maxLength={5000} />
        </Field>
      </div>
      {kind === "episode" && (
        <p className="text-xs text-neutral-500">
          Empty marker fields use the show’s markers. Type times as m:ss, like 1:30.
        </p>
      )}
    </FormDialog>
  );
}

// --- Subtitles ---------------------------------------------------------------------------

export function SubtitlesDialog(props: {
  video: AdminVideo;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onChanged: () => void;
}) {
  const { video: v, open, onOpenChange, onChanged } = props;
  const [lang, setLang] = useState("");
  const [forced, setForced] = useState(false);
  const [sdh, setSdh] = useState(false);
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  async function remove(id: number) {
    try {
      await api("DELETE", `/api/videos/${v.id}/subtitles/${id}`);
      onChanged();
    } catch (e) {
      toast.error(errText(e));
    }
  }

  async function upload(file: File) {
    const q = new URLSearchParams({ filename: file.name });
    if (lang.trim()) q.set("language", lang.trim());
    if (forced) q.set("forced", "true");
    if (sdh) q.set("sdh", "true");
    setBusy(true);
    try {
      await sendFile("POST", `/api/videos/${v.id}/subtitles?${q}`, file);
      toast.success(`Added ${file.name}`);
      onChanged();
    } catch (e) {
      toast.error("Upload failed", { description: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Subtitles · ${v.title ?? v.id}`}
      description="Text subtitles the Roku and the web player can show."
    >
      <ul className="divide-y divide-white/10 rounded-lg border border-white/10">
        {v.subtitles.length === 0 && <li className="px-3 py-3 text-sm text-neutral-500">No subtitles yet.</li>}
        {v.subtitles.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-3 py-2 text-sm">
            <span className="flex-1">
              {s.label}
              <span className="ml-2 text-xs text-neutral-500">{s.source}</span>
            </span>
            <Button variant="ghost" size="icon-sm" onClick={() => void remove(s.id)} aria-label={`Delete ${s.label}`}>
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      <Separator />
      <div className="grid gap-3">
        <p className="text-sm font-medium">Add a file (.srt, .vtt, .ass, .ssa)</p>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <Input
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            placeholder="Language (en, es…), or from the file name"
            className="w-72"
          />
          <label className="flex items-center gap-2">
            <Checkbox checked={forced} onCheckedChange={(c) => setForced(c === true)} /> Forced
          </label>
          <label className="flex items-center gap-2">
            <Checkbox checked={sdh} onCheckedChange={(c) => setSdh(c === true)} /> SDH
          </label>
        </div>
        <Button type="button" variant="secondary" disabled={busy} onClick={() => picker.current?.click()} className="w-fit">
          {busy ? <Loader2 className="animate-spin" /> : <Upload />} Choose a subtitle file
        </Button>
        <input
          ref={picker}
          type="file"
          hidden
          accept=".srt,.vtt,.ass,.ssa"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void upload(f);
          }}
        />
      </div>
    </FormDialog>
  );
}

// --- Artwork -----------------------------------------------------------------------------

const SLOTS: { slot: keyof Artwork; name: string; hint: string; box: string }[] = [
  { slot: "boxart", name: "Box art", hint: "Tall, like a DVD cover (2:3). Cards that are not selected.", box: "aspect-[2/3] w-28" },
  { slot: "background", name: "Background", hint: "Wide (16:9). Billboards and details screens.", box: "aspect-video w-56" },
  { slot: "logo", name: "Logo", hint: "The title as a transparent PNG.", box: "aspect-[5/2] w-56" },
];

/** path: /api/shows/<name>/art or /api/videos/<id>/art */
export function ArtworkDialog(props: {
  path: string;
  label: string;
  artwork: Artwork;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onChanged: () => void;
}) {
  const { path, label, artwork, open, onOpenChange, onChanged } = props;
  const [busy, setBusy] = useState<string | null>(null);

  async function upload(slot: string, file: File) {
    setBusy(slot);
    try {
      await sendFile("PUT", `${path}?slot=${slot}`, file);
      toast.success(`Saved the ${slot} for ${label}`);
      onChanged();
    } catch (e) {
      toast.error("Upload failed", { description: errText(e) });
    } finally {
      setBusy(null);
    }
  }

  async function remove(slot: string) {
    try {
      await api("DELETE", `${path}?slot=${slot}`);
      onChanged();
    } catch (e) {
      toast.error(errText(e));
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Artwork · ${label}`}
      description="The server crops each picture to its shape. Pictures you upload win over TVmaze's."
      wide
    >
      <div className="flex flex-wrap gap-6">
        {SLOTS.map(({ slot, name, hint, box }) => {
          const url = artwork[slot];
          return (
            <div key={slot} className="flex w-56 flex-col gap-2 text-sm">
              <p className="font-semibold">{name}</p>
              <div className={cn("grid place-items-center overflow-hidden rounded-lg bg-black ring-1 ring-white/10", box)}>
                {url ? (
                  <Img src={media(url)} alt={name} className="size-full object-contain" />
                ) : (
                  <span className="text-xs text-neutral-600">None</span>
                )}
              </div>
              <p className="text-xs text-neutral-500">{hint}</p>
              <div className="flex gap-2">
                <label
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center gap-1 rounded-md bg-secondary px-2.5 text-xs font-medium hover:bg-secondary/80",
                    busy === slot && "pointer-events-none opacity-60",
                  )}
                >
                  {busy === slot ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
                  {url ? "Replace" : "Upload"}
                  <input
                    type="file"
                    hidden
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) void upload(slot, f);
                    }}
                  />
                </label>
                {url && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => void remove(slot)}>
                    Remove
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </FormDialog>
  );
}

// --- Show details and markers -----------------------------------------------------------------

export function ShowInfoDialog(props: {
  name: string;
  meta?: ShowMeta;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSaved: () => void;
}) {
  const { name, meta, open, onOpenChange, onSaved } = props;
  const [year, setYear] = useState(meta?.year?.toString() ?? "");
  const [description, setDescription] = useState(meta?.description ?? "");
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Details · ${name}`}
      description="The year and synopsis on the show's details screen."
      save={async () => {
        await api("PATCH", `/api/shows/${encodeURIComponent(name)}`, { year: int(year), description });
        toast.success(`Saved ${name}`);
        onSaved();
      }}
    >
      <Field label="First aired (year)">
        <Input type="number" min={1880} max={2100} value={year} onChange={(e) => setYear(e.target.value)} className="w-32" />
      </Field>
      <Field label="Synopsis">
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={6} maxLength={5000} />
      </Field>
    </FormDialog>
  );
}

export function MarkersDialog(props: {
  name: string;
  meta?: ShowMeta;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSaved: () => void;
}) {
  const { name, meta, open, onOpenChange, onSaved } = props;
  const [start, setStart] = useState(fmtTime(meta?.intro_start));
  const [end, setEnd] = useState(fmtTime(meta?.intro_end));
  const [credits, setCredits] = useState(fmtTime(meta?.credits_before_end));
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Intro & credits · ${name}`}
      description="For every episode of the show. An episode's own markers (Edit) win over these."
      save={async () => {
        await api("PUT", `/api/shows/${encodeURIComponent(name)}/markers`, {
          intro_start: parseTime(start),
          intro_end: parseTime(end),
          credits_before_end: parseTime(credits),
        });
        toast.success(`Saved markers for ${name}`);
        onSaved();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Intro starts" hint="m:ss">
          <Input value={start} onChange={(e) => setStart(e.target.value)} placeholder="e.g. 1:30" />
        </Field>
        <Field label="Intro ends" hint="m:ss">
          <Input value={end} onChange={(e) => setEnd(e.target.value)} placeholder="e.g. 3:00" />
        </Field>
        <Field label="Credits before end" hint="Up Next shows here">
          <Input value={credits} onChange={(e) => setCredits(e.target.value)} placeholder="default 2:00" />
        </Field>
      </div>
    </FormDialog>
  );
}

// --- Match: TVmaze and MyAnimeList ---------------------------------------------------------------

interface TvmazeHit {
  tvmaze_id: number;
  name: string;
  premiered: string;
  network: string;
  language: string;
  image: string;
  summary: string;
}
interface TvmazeResult {
  tvmaze_name: string;
  episodes_matched: number;
  episodes_total: number;
  tvmaze_episodes: number;
  pictures_added: string[];
}
interface AnimeHit {
  mal_id: number;
  title: string;
  title_english: string;
  type: string;
  year: number | null;
  episodes: number | null;
  image: string;
  synopsis: string;
}
interface AnimeResult {
  title: string;
  anime_synopses: number;
  anime_episodes: number;
  synopses_added: number;
}

function Hit(props: { image: string; title: string; meta: string; text: string; onUse: () => void; busy: boolean }) {
  return (
    <li className="flex gap-3 py-3">
      <div className="h-[68px] w-12 shrink-0 overflow-hidden rounded bg-neutral-800">
        {props.image && <Img src={props.image} className="size-full object-cover" />}
      </div>
      <div className="min-w-0 flex-1 text-sm">
        <p>
          <span className="font-semibold">{props.title}</span>{" "}
          <span className="text-neutral-500">{props.meta}</span>
        </p>
        <p className="mt-1 line-clamp-2 text-neutral-400">{props.text}</p>
      </div>
      <Button type="button" size="sm" onClick={props.onUse} disabled={props.busy} className="self-center">
        Use this
      </Button>
    </li>
  );
}

function MatchSection<H>(props: {
  heading: string;
  intro: string;
  linked: ReactNode | null;
  initialQuery: string;
  placeholder: string;
  search: (q: string) => Promise<H[]>;
  render: (hit: H, use: () => void, busy: boolean) => ReactNode;
  use: (hit: H) => Promise<void>;
  refresh: () => Promise<void>;
  unlink: () => Promise<void>;
}) {
  const [q, setQ] = useState(props.initialQuery);
  const [hits, setHits] = useState<H[] | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(true);
    setNote(label);
    try {
      await fn();
      setNote("");
    } catch (e) {
      setNote(errText(e));
    } finally {
      setBusy(false);
    }
  }

  const doSearch = () =>
    run("Searching…", async () => {
      const r = await props.search(q);
      setHits(r);
      if (!r.length) throw new Error("No match. Try another spelling.");
    });

  return (
    <div className="space-y-3">
      <h3 className="font-semibold">{props.heading}</h3>
      {props.linked ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {props.linked}
          <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => void run("Refreshing…", props.refresh)}>
            Refresh
          </Button>
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void run("", props.unlink)}>
            Unlink
          </Button>
        </div>
      ) : (
        <p className="text-sm text-neutral-400">{props.intro}</p>
      )}
      <div className="flex gap-2">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={props.placeholder}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void doSearch();
            }
          }}
        />
        <Button type="button" variant="secondary" disabled={busy} onClick={() => void doSearch()}>
          {busy ? <Loader2 className="animate-spin" /> : <Search />} Search
        </Button>
      </div>
      {note && <p className="text-sm text-neutral-400">{note}</p>}
      {hits && hits.length > 0 && (
        <ul className="divide-y divide-white/10">
          {hits.map((h) => props.render(h, () => void run("Copying…", () => props.use(h)), busy))}
        </ul>
      )}
    </div>
  );
}

export function MatchDialog(props: {
  name: string;
  meta?: ShowMeta;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onChanged: () => void;
}) {
  const { name, meta, open, onOpenChange, onChanged } = props;
  const tv = `/api/shows/${encodeURIComponent(name)}/tvmaze`;
  const mal = `/api/shows/${encodeURIComponent(name)}/anime`;

  const tvDone = (r: TvmazeResult) => {
    const pics = r.pictures_added.length ? ` Added ${r.pictures_added.join(" and ")}.` : "";
    toast.success(`${name}: matched to ${r.tvmaze_name}`, {
      description: `${r.episodes_matched} of ${r.episodes_total} episodes found on TVmaze (it lists ${r.tvmaze_episodes}).${pics}`,
    });
    onChanged();
  };
  const malDone = (r: AnimeResult) => {
    toast.success(`${name}: linked to ${r.title} on MyAnimeList`, {
      description: `${r.anime_synopses} of ${r.anime_episodes} episodes have a synopsis. Added ${r.synopses_added}.`,
    });
    onChanged();
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Match · ${name}`}
      description="Fills in what is missing: year, synopsis, episode titles and synopses, box art and background. Text you typed and pictures you uploaded stay."
      wide
    >
      <MatchSection<TvmazeHit>
        heading="TVmaze"
        intro="Pick the show on TVmaze."
        linked={meta?.tvmaze ? <span>Matched to <strong>{meta.tvmaze.name}</strong>.</span> : null}
        initialQuery={meta?.tvmaze?.name ?? name}
        placeholder="Show name on TVmaze"
        search={async (q) => (await api<{ results: TvmazeHit[] }>("GET", `${tv}/search?q=${encodeURIComponent(q)}`)).results}
        render={(h, use, busy) => (
          <Hit
            key={h.tvmaze_id}
            image={h.image}
            title={h.name}
            meta={[h.premiered.slice(0, 4), h.network, h.language].filter(Boolean).join(" · ")}
            text={h.summary}
            onUse={use}
            busy={busy}
          />
        )}
        use={async (h) => tvDone(await api<TvmazeResult>("PUT", tv, { tvmaze_id: h.tvmaze_id }))}
        refresh={async () => tvDone(await api<TvmazeResult>("POST", `${tv}/refresh`))}
        unlink={async () => {
          await api("DELETE", tv);
          onChanged();
        }}
      />
      <Separator />
      <MatchSection<AnimeHit>
        heading="MyAnimeList (anime only)"
        intro="Fills the episode synopses TVmaze does not have. Pick the series, not a movie or special."
        linked={meta?.anime ? <span>Linked to <strong>{meta.anime.title}</strong>.</span> : null}
        initialQuery={meta?.anime?.title ?? name}
        placeholder="Anime name on MyAnimeList"
        search={async (q) => (await api<{ results: AnimeHit[] }>("GET", `${mal}/search?q=${encodeURIComponent(q)}`)).results}
        render={(h, use, busy) => (
          <Hit
            key={h.mal_id}
            image={h.image}
            title={h.title_english || h.title}
            meta={[h.type, h.year, h.episodes ? `${h.episodes} episodes` : ""].filter(Boolean).join(" · ")}
            text={h.synopsis}
            onUse={use}
            busy={busy}
          />
        )}
        use={async (h) => malDone(await api<AnimeResult>("PUT", mal, { mal_id: h.mal_id }))}
        refresh={async () => malDone(await api<AnimeResult>("POST", `${mal}/refresh`))}
        unlink={async () => {
          await api("DELETE", mal);
          onChanged();
        }}
      />
    </FormDialog>
  );
}

// --- Confirm -----------------------------------------------------------------------------------

export function ConfirmDialog(props: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}) {
  return (
    <FormDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.title}
      description={props.description}
      save={props.onConfirm}
      saveLabel={props.confirmLabel}
    >
      {null}
    </FormDialog>
  );
}
