# stream-kubenex

Download videos with yt-dlp on the k3s cluster and stream them on the LAN to a private Roku channel.

![Where stream-kubenex runs: Rokus and the Mac on the LAN call 192.168.4.247; one pod (nginx + FastAPI app) on k3s-agent-2 keeps the videos on a USB SSD](docs/diagrams/architecture.drawio.svg)

- One pod on k3s-agent-2 has two containers. **nginx** serves `/media/*` from disk with range
  requests (so the Roku can seek) and sends `/api/*` to the **app** (FastAPI, yt-dlp, ffmpeg,
  SQLite).
- The **web app** (`frontend/`: Next.js, React, TypeScript, Tailwind, shadcn/ui) runs in its own
  Deployment, `stream-web`. nginx sends every other path to it. It looks like the Roku channel,
  made for a computer: browse rows, details, a player, and a Manage page.
- Videos are H.264 + AAC MP4, max 1080p, with `+faststart`. The Roku plays them directly.
- If a site has no H.264 format, the app downloads the best format and converts it once
  with ffmpeg (status `converting`). Streams that already fit are copied, not re-encoded.
  One conversion runs at a time.
- HDR video (HDR10, HLG) is tone-mapped to SDR BT.709. Without this, it looks grey and washed out.
- Audio with more than 6 channels (7.1 TrueHD, DTS-HD) is mixed down to 5.1 AAC. A Roku plays
  8-channel AAC as silence.
- Two lanes, one download each. Page URLs from the web app wait in a queue. Media URLs from
  the browser extension start at once, because signed URLs expire in minutes.
- New downloads fail when the disk has less than `MIN_FREE_GB` (15) free.
- The Roku cannot use Tailscale, so every URL uses the LAN IP `192.168.4.247` (MetalLB).

## Use it

| What | Where |
|---|---|
| Web app (home Wi-Fi) | http://192.168.4.247 |
| Web app (anywhere on Tailscale) | https://stream.amanhogan.com or https://stream.tail2ba360.ts.net |
| Sign in | The web app asks for the API token once per browser (command below) |
| Import your own files | Web app → **Manage** → drop files on **Drop video files here** |
| Browser extension | `extension/` (see below) |
| Add by curl | `curl -X POST http://192.168.4.247/api/downloads -H "X-Api-Token: $TOKEN" -H 'Content-Type: application/json' -d '{"url":"<url>"}'` |
| Roku library | http://192.168.4.247/api/library (no token). `/api/feed` is the old flat list, kept for older channel builds. |

## How a video gets in

![How a video gets into the library: three lanes, yt-dlp or file import, ffmpeg convert, files on /data](docs/diagrams/video-pipeline.drawio.svg)

## Library: movies, TV shows, clips

Each video is a **movie**, a **TV episode** (show, season, episode) or a **clip**.

- Imported files are guessed from the file name: `Show.Name.S02E05.Title.mkv`, `Show 2x05`,
  `Show Season 2 Episode 5` become episodes; `Movie Name (2010).mp4` or `Movie.Name.2010.1080p.mkv`
  become movies; anything else becomes a movie with the file name as title.
- Downloads become episodes when the site gives yt-dlp series data, otherwise clips.
- Fix anything on **Manage**: **⋯** on a video → **Edit details**. The **TV shows** tab groups
  by show and season.

Copy the token on the Mac (it is not printed):

```bash
kubectl get secret stream-api -n stream -o jsonpath='{.data.token}' | base64 -d | pbcopy
```

## Web app (`frontend/`)

Next.js 16 (App Router) + React + TypeScript + Tailwind v4 + shadcn/ui. It only shows pages: the
browser calls `/api` and loads `/media` on the same address, so there is no CORS and no API
URL to set.

| Page | What it does |
|---|---|
| `/login` | Asks for the API token and checks it against `/api/videos`. "Remember me" keeps it in `localStorage`, otherwise only for this tab. |
| `/` | Billboard, Continue Watching, Recently Added, TV Shows, Movies, a row per genre, Watch It Again, Clips. |
| `/shows`, `/movies`, `/clips`, `/search` | Grids of the same cards. Press `/` to search. |
| Details popup | Play or Resume, Start over, watched marks, seasons and episodes. |
| `/watch/<id>` | Player: resume, subtitles (remembered per browser), Skip Intro, Up Next, progress to the server every 10 s. Asks "Are you still watching?" before the next episode after 3 episodes in a row, or 90 minutes, with no input (`lib/still-watching.ts`). Keys: space/k, ←/→ (10 s), ↑/↓, m, f, c, Esc. |
| `/manage` | Download a link, drop files to import (one at a time, with progress), In progress, and per video: watched, Edit, Subtitles, Artwork, Delete, Retry. Per show: Details, Intro & credits, Artwork, Match (TVmaze, MyAnimeList), season watched. |

Run it on the Mac against the live server (writes go to the real library):

```bash
cd frontend && npm install && npm run dev
```

`next.config.ts` sends `/api` and `/media` to `http://192.168.4.247` in dev only. Set
`STREAM_API=http://localhost:8000` for a local FastAPI. Check before a push:

```bash
cd frontend && npx tsc --noEmit && npm run lint && npm run build
```

## Import your own video files

On **Manage**, drop one or more files on **Drop video files here**, or click it to pick them
(mp4, mov, mkv, webm, avi, ts and more). Files from a USB drive or a network share work the
same way. Keep the page open until the upload reaches 100%; the page asks before you close it.

The title is the file name. H.264/AAC files up to 1080p are only copied, which takes seconds.
Other codecs are converted with ffmpeg, which takes a while on the Mini PCs.

**Audio language.** A video keeps one audio track, because browsers cannot switch tracks inside
an MP4. If a file has several languages, the import keeps English. To keep another one, change
**If a file has several audio languages, keep** before you drop the file. If the file does not
have that language, the import keeps the file's default track. Commentary and audio description
tracks are skipped. Each row on Manage shows the language that was kept. The other tracks are
gone after the import; to change the language, import the file again.

By curl (streams the file, any size). Add `&audio=jpn` for another language, or `&audio=first`
for the file's default track:

```bash
curl -X POST "http://192.168.4.247/api/uploads?filename=my-video.mp4" -H "X-Api-Token: $TOKEN" -T ~/Downloads/my-video.mp4
```

### Big files: convert on the Mac first ("Convert for Roku" app)

A 1080p HEVC/HDR Blu-ray rip converts slowly on the Mini PCs (about 40 minutes for one
Game of Thrones episode). The Mac's hardware encoder did the same episode at about 9× real
time. The **Convert for Roku** app does that conversion on the Mac, so the server only copies
the result (seconds).

Set up once, on the **Mac** (needs Homebrew `ffmpeg`):

```bash
scripts/make-mac-app.sh
```

This builds `~/Applications/Convert for Roku.app`. Drag it to the Dock. Then:

1. **Drop** video files or folders on the icon, or **click** it to pick files.
2. Choose **Convert only** or **Convert and upload**.
3. If a file has more than one audio language, the Terminal window asks which one to keep.
   Press Enter for English. It asks everything before the first conversion, and only once for
   files with the same tracks (a season).
4. A Terminal window shows the progress. A notification says when it is done.

The first run asks to let the app control Terminal: allow it. Run `make-mac-app.sh` again if
you move the repo; the app calls `scripts/mac-convert.py` by its full path.

The same converter runs without the app:

```bash
scripts/mac-convert.py ~/Downloads/*.mkv
```
```bash
scripts/mac-convert.py --upload ~/Downloads/Naruto
```

Without the app it does not ask; it keeps English. Add `--ask` to be asked, or `--audio jpn` to
keep another language.

What it does (the same rules as the server, so the server never re-encodes):

| Part | Rule |
|---|---|
| Video | Copies H.264 8-bit up to 1080p. Otherwise encodes with `h264_videotoolbox` (8 Mb/s at 1080p), scaled to max 1080p. |
| HDR | HDR10 and HLG are converted to SDR BT.709 on the GPU (`scale_vt`). Homebrew's ffmpeg has no `zscale`, so the server's tone-map filter does not work on the Mac. |
| Audio | One track: English if the file has it, else the file's default track (`downloader/app/audio.py`, shared with the server). Copies AAC with 6 channels or fewer. Otherwise AAC, 5.1 at most (384k) or stereo (160k). |
| Subtitles | Text tracks (SRT, ASS, WebVTT) go into the MP4 with their language and Forced/SDH flags; the server extracts them on import. Picture tracks (PGS, VobSub) cannot be kept. |
| Output | `<name>.mp4` next to the input (`<name> (Roku).mp4` if that is taken). An MP4 that already fits is not touched. |
| Upload | `--upload` sends each result to `/api/uploads` as `<name>.mp4`, so the library guesses the show and episode from the original name. It reads the token with `kubectl` (Tailscale must be on) and never prints it. |

The app container's memory limit is 3 GiB. ffmpeg needs more than 1 GiB to decode and
tone-map 10-bit HEVC; at the old 1 GiB limit the kernel killed it, and the import failed with
an empty `ffmpeg failed:` message.

## Browser extension (one-click download)

The extension watches the current tab for video streams (HLS `.m3u8`, DASH `.mpd`, and video
files of 5 MB or more). Its popup sends one to the downloader with a click.

Set up once, on the Mac:

1. Create a new Chrome profile only for this. Never sign in to any site in it, and turn sync off.
2. In that profile, open `chrome://extensions`, turn on Developer mode, click **Load unpacked**,
   and pick the `extension/` folder.
3. Open the extension's **Settings**. Enter `http://192.168.4.247` and the API token.

Use: open the video page in that profile and press play. Click the extension icon, then
**Download** next to the stream (HLS first), or **Send page** for sites yt-dlp supports.
When the extension can read an HLS master playlist, it shows only the master (for example
"5 qualities, up to 1080p") and hides the per-quality playlists. yt-dlp picks the quality.

## Security

| Rule | How |
|---|---|
| No cookies, ever | The extension has no `cookies` permission and never asks for `extraHeaders`, so Chrome never shows it Cookie headers. Its only own request is a cookie-free (`credentials: "omit"`) read of each HLS playlist, to hide variants of a master. The API rejects any field except `url`, `referer`, `origin`, `user_agent` and `sniffed`. |
| Nothing to steal in the browser | The extension runs only in a profile with no logins. It is loaded unpacked, so it never auto-updates. |
| Only you can add or delete videos | Writes and `/api/videos` need the `X-Api-Token` header (Secret `stream-api`). Without `API_TOKEN` set, the API refuses them. `/api/feed` and `/media/` stay open for the Roku. |
| The downloader cannot reach the LAN | The app refuses URLs that resolve to private, LAN, cluster or Tailscale addresses. The NetworkPolicy `stream-egress` blocks the same ranges at the network level, which also covers redirects. |
| LAN only | Do not route this service through the Cloudflare tunnel. |

Known limits: traffic is plain HTTP, so a device on the LAN could read the token. Sites that
need a login do not work (by design). DRM sites (Netflix, Disney+, Prime) cannot work.

## Build and deploy (CI/CD)

![Build and deploy: git push, Jenkins polls, kaniko builds and pushes to the registry, a commit to kubernetes-homelab, ArgoCD syncs namespace stream](docs/diagrams/cicd.drawio.svg)

A push to `main` is live in 5 to 8 minutes: up to 3 minutes for Jenkins to poll, about
2 minutes to build, then up to 3 minutes for ArgoCD to poll the infra repo.

Jenkins builds only what changed since the last good build:

| Folder changed | Image | Deployment | Restart |
|---|---|---|---|
| `downloader/` | `stream-kubenex` | `stream` | `Recreate`: the old pod stops first. **Do not push during an upload or a conversion.** |
| `frontend/` | `stream-kubenex-web` | `stream-web` | Rolling update. Uploads and playback keep running. |

- The Kubernetes manifests live in `kubernetes-homelab/apps/stream-kubenex/`, not here.
  The ArgoCD Application is `kubernetes-homelab/argocd-apps/stream-kubenex.yaml`.
- Jenkins job: Pipeline from SCM, `https://github.com/AmanHogan/stream-kubenex.git`, branch
  `main`, credential `github-pat`, script path `Jenkinsfile`. The `Jenkinsfile` sets the
  polling trigger itself after the first run.
- The API token Secret is made by hand once, never in git:
  `kubectl create secret generic stream-api -n stream --from-literal=token="$(openssl rand -hex 32)"`
- YouTube changes break old yt-dlp versions. The kaniko cache reuses the pip layer while
  `requirements.txt` is unchanged, so to get a newer yt-dlp, raise its minimum version there
  and push.
- The Roku channel and the browser extension are not built by CI; sideload or reload them by hand.

## Roku channel (Mac, same LAN as the Roku)

1. Enable Developer Mode on the Roku: Home ×3, Up ×2, Right, Left, Right, Left, Right. Set a password.
2. `ROKU_IP=<roku ip> scripts/roku-sideload.sh` (it prompts for the dev password)
   (or run `scripts/roku-package.sh` and upload `build/stream-kubenex-roku.zip` at `http://<roku ip>`).
   Sideload every TV after each channel change: living room `192.168.4.20`, bedroom
   `192.168.4.72`. A TV can drop a dev channel (for example after a firmware update); sideload
   it again.
3. Home opens on the **hero card** (most of the screen, rounded): the last watched video, with
   its logo, episode, synopsis, progress, **Resume** and **Go to show**. After 15 seconds it
   plays in the card behind the text with sound, from where you stopped (it never changes your
   progress). Down goes to the rows; Up on the first row comes back. Back from the rows
   returns to the hero.
   Rows of cards on a black page: Recently Watched (one card per show or movie, newest first),
   TV Shows, Movies, Clips. Cards show the **box art** of their show or movie (without box art: the
   picture, cropped, with the name on it). The selected card of the selected row grows sideways
   to the **background** picture at the same height, with three lines under it: the show (or
   title), the episode in grey, and the time left. After 10 seconds on a video card, the video
   plays inside the card with sound, from where you stopped (it never changes your progress).
   Up/Down move between rows, Left/Right along a row. Back on the hero leaves the channel.
   **Play** plays the selected video at once.
   OK on a video opens its **details screen**: the logo, year, seasons, the episode, the
   synopsis, and Resume, Play from beginning, Go to show (stacked). OK on a show opens its
   **show page**: logo, year and seasons (with episode counts) on the left, that season's
   episodes with their synopses on the right.
4. `*` opens a menu: on a video, resume / play from beginning / mark watched or not; on a show
   or a season, mark all watched or not; on the home screen, Refresh library. While playing:
   next episode, previous episode, play from beginning, subtitles.
5. In the player, the channel draws its own controls (so one OK press pauses):
   - Playing: OK or Play pauses. Left/Right (10 s), Rewind/Fast-forward (30 s) and Replay
     (10 s back) pause and start a seek: the bar moves to the target and nothing jumps until
     **OK or Play**, which plays from there. Back cancels the seek. Up/Down show the bar.
   - A centre icon shows the state: pause, fast-forward or rewind with the jump ("+1:30"),
     and a play icon that fades out when playback starts again.
   - Paused: the logo (or title) and the episode at the bottom left, then icons for Play from
     beginning, Previous episode, Next episode and Subtitles. Focus starts on the progress bar.
     Up goes to the icons (the highlighted one shows its name), Down back to the bar.
   - **Skip intro** appears during the intro (OK skips it). At the credits the
   episode counts as watched and **Up next** counts down 10 s (OK plays now, Back keeps watching).
6. Debug output: `nc <roku ip> 8085`.

## Subtitles

Subtitles are WebVTT files next to each video (`media/<id>.sub<n>.vtt`), listed per video in
`/api/library`. They come from three places:

- **Imported files:** every text track is kept (SRT, ASS, mov_text, WebVTT), with its
  language and Forced/SDH flags. Image tracks (Blu-ray PGS, DVD VobSub) are pictures, not text,
  and are skipped.
- **Downloads:** yt-dlp also fetches the site's own subtitles in `SUB_LANGS` (default English;
  never auto-generated captions). Best effort: a site without subtitles still downloads.
- **By hand:** Manage → **⋯** on a video → **Subtitles** → **Choose a subtitle file** (.srt,
  .vtt, .ass, .ssa; any encoding). The language comes from the Language box or the file name
  (`Show S01E05.en.srt`, `Movie.eng.forced.srt`). Use this for videos imported before subtitles
  existed, whose original files are gone.

On the TV: **Subtitles** in the pause bar or the `*` menu (Off, or a track). The choice is
remembered on the Roku for the next video. With subtitles off, a **Forced** track still shows
(foreign-language lines only, like the Dothraki scenes in Game of Thrones).

## Watch progress

The Roku reports the position to the server every 15 seconds and on stop, and the web player
every 10 seconds and on pause (`POST /api/progress/{id}`), so progress, Continue Watching and
Watched marks are the same on every device. A video counts as **watched** when it reaches the credits:

- the show's **credits** marker (Manage → TV shows → **Intro & credits**), or the episode's
  own override (Edit), given as time before the end;
- otherwise the last 2 minutes (10% for videos under 20 minutes).

The **intro** marker (start and end) drives the Skip intro button. Set it once per show; an
episode's Edit can override it. Stopping in the first 30 seconds leaves nothing to resume.
`POST /api/progress` and `/api/watched` need no token, like the feed: the Roku cannot keep a
secret, and they change watch state only.

## Show and episode data from TVmaze

Manage → TV shows → **Match** on a show: search TVmaze (free, no key), pick the right show,
and the server copies the show and **all its episodes** into its own database
(`tvmaze_shows`, `tvmaze_episodes`). That is 3 calls per show; nothing calls TVmaze again
until you press **Refresh**. It fills in only what is missing:

- the show's year, synopsis and genres;
- each episode's title (only auto names like "Episode 19") and synopsis;
- box art (TVmaze's poster) and a background picture, where you uploaded none.

Episodes imported later get their title and synopsis from the local copy at once. Files
numbered straight through (S01E37 where TVmaze's season 1 is shorter) use TVmaze's running
episode number. TVmaze has few synopses for some anime (13 of original Naruto's 220
episodes). For those, the same panel has a **MyAnimeList (anime)** section: link the show to
its MyAnimeList entry (through [Tenrai](https://tenrai.org), the successor of the Jikan API,
free and keyless) and the server copies every episode's synopsis (`anime_shows`,
`anime_episodes`; about 1 call per 100 episodes). It fills only what TVmaze left empty. Data is CC BY-SA, credited in the web app footer. Movies are not covered (TVmaze is
TV only).

## Artwork and show details

Each show and each movie can have three pictures (Manage → TV shows → **Artwork**, or
**⋯** → **Artwork** on a movie). The server crops or fits each one, so any size works:

| Picture | Shape | Used for |
|---|---|---|
| Box art | Tall 2:3, like a DVD cover (e.g. 1000×1500) | Cards that are not selected |
| Background | Wide 16:9 (e.g. 1920×1080) | The selected card, the details and show screens |
| Logo | The title as a **transparent PNG** | Details screen, show page, pause screen |

Episodes use their show's pictures. Without a logo, the title shows as text.

The details screen shows a year and a synopsis when they exist: TV shows → **Details** (the
show's year and synopsis), and **Edit** → Description on any video (an episode's own synopsis
wins over the show's). Downloads keep the site's description. There is no metadata service and
no API key; a later import (for example from free datasets) can fill the same fields:
`shows.year`, `shows.description`, `videos.description`.

Check the code without a Roku: `npx -p brighterscript bsc --rootDir roku --createPackage false`.

## Storage

Videos live on an external **SanDisk Extreme 1 TB USB SSD** (916 GB ext4; 178 GB used on
2026-12-04):

| Layer | What |
|---|---|
| pve3 (Proxmox) | The SSD is passed through to the VM as `scsi1` (`discard=on`). |
| k3s-agent-2 (VM) | `/dev/sdb1`, ext4 label `stream-media`, mounted at `/mnt/stream-media` (fstab, `nofail`). |
| Kubernetes | Static local PV `stream-media` at `/mnt/stream-media/stream`, reclaim policy **Retain**, and PVC `stream-media` in namespace `stream`. The pod mounts it at `/data`. |
| Files | `/data/media/<id>.mp4`, `.jpg`, `.sub<n>.vtt`, `art/`, and the database `/data/stream.db`. |

Safety:

- The `stream` folder exists only on the drive. If the drive does not mount, the PV path is
  missing, the kubelet refuses to start the pod, and videos can never fill the VM disk.
- Retain: deleting the PVC or the PV in Kubernetes never deletes the videos. ArgoCD also
  carries `Prune=false,Delete=false` on both.
- **Do not `lvextend` the VM root volume.** k3s-agent-2 shows about 118 GB of free LVM space,
  but it is not real: on pve3 the VM disk is thin-provisioned on a 141 GB thin pool. Filling
  the VM can overflow the pool.
- The old local-path PVC `stream-data` (on the VM disk) is a backup copy from before the move
  and is not mounted. Its reclaim policy is Delete: deleting it deletes that copy. To retire it,
  remove `pvc.yaml` from the infra repo's kustomization, then
  `kubectl delete pvc stream-data -n stream`.

Check free space (on the Mac, over Tailscale):

```bash
ssh aman@100.89.108.57 df -h /mnt/stream-media
```

New downloads and imports fail when less than `MIN_FREE_GB` (15 GB) is free.

## Diagrams

The diagrams in `docs/diagrams/` are `.drawio.svg` files: GitHub shows them as pictures, and
draw.io (desktop, web, or the VS Code extension `hediet.vscode-drawio`) opens them for editing,
because each file carries its draw.io source.
