"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Copy, Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { checkToken, getLibrary, media, setToken } from "@/lib/api";

const KUBECTL =
  "kubectl get secret stream-api -n stream -o jsonpath='{.data.token}' | base64 -d | pbcopy";

/** Posters from the library, for the wall behind the sign-in card. */
function usePosterWall(): string[] {
  const [posters, setPosters] = useState<string[]>([]);
  useEffect(() => {
    getLibrary()
      .then((lib) => {
        const pics = [
          ...lib.shows.map((s) => s.boxart || s.art || s.thumbnail),
          ...lib.movies.map((m) => m.boxart || m.art || m.thumbnail),
          ...lib.recent.map((v) => v.art || v.thumbnail),
        ].filter(Boolean);
        setPosters([...new Set(pics)].map(media));
      })
      .catch(() => setPosters([]));
  }, []);
  return posters;
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const posters = usePosterWall();
  const [token, setTokenText] = useState("");
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const next = params.get("next");
  const target = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";

  async function submit(e: FormEvent) {
    e.preventDefault();
    const t = token.trim();
    if (!t) return;
    setBusy(true);
    setError("");
    try {
      const status = await checkToken(t);
      if (status === 200) {
        setToken(t, remember);
        router.replace(target);
        return;
      }
      setError(
        status === 401
          ? "That token is not right. Copy it again with the command below."
          : status === 503
            ? "The server has no token set (API_TOKEN). Create the stream-api Secret first."
            : `The server answered ${status}. Try again in a minute.`,
      );
    } catch {
      setError("Cannot reach the server. Check that you are on the home Wi-Fi or Tailscale.");
    } finally {
      setBusy(false);
    }
  }

  async function copyCommand() {
    await navigator.clipboard.writeText(KUBECTL);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  // Repeat the posters so the wall is always full.
  const wall = posters.length ? Array.from({ length: 48 }, (_, i) => posters[i % posters.length]) : [];

  return (
    <div className="relative min-h-dvh overflow-hidden bg-black">
      <div aria-hidden className="absolute inset-0 -rotate-6 scale-125">
        <div className="grid grid-cols-4 gap-3 opacity-50 sm:grid-cols-6 lg:grid-cols-8">
          {wall.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={src} alt="" className="aspect-[2/3] w-full rounded-md object-cover" />
          ))}
        </div>
      </div>
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/90 via-black/60 to-black/90" />

      <header className="relative z-10 px-6 py-6 sm:px-12">
        <Brand className="text-3xl sm:text-4xl" />
      </header>

      <main className="relative z-10 flex justify-center px-4 pb-16 pt-4 sm:pt-12">
        <form
          onSubmit={submit}
          className="w-full max-w-md rounded-xl bg-black/75 px-8 py-10 backdrop-blur-sm sm:px-14 sm:py-14"
        >
          <h1 className="text-3xl font-bold">Sign in</h1>
          <p className="mt-3 text-sm text-neutral-300">
            Hey, you need a token. Kubenex uses the API token from the cluster, so only you can manage the library.
          </p>

          <div className="mt-8 space-y-2">
            <Label htmlFor="token" className="text-neutral-300">
              API token
            </Label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-neutral-500" />
              <Input
                id="token"
                type={show ? "text" : "password"}
                autoComplete="current-password"
                autoFocus
                spellCheck={false}
                value={token}
                onChange={(e) => setTokenText(e.target.value)}
                placeholder="Paste the token"
                className="h-12 border-neutral-600 bg-neutral-900/80 pr-11 pl-9 font-mono text-base"
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                className="absolute top-1/2 right-3 -translate-y-1/2 text-neutral-400 hover:text-white"
                aria-label={show ? "Hide token" : "Show token"}
              >
                {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p role="alert" className="mt-4 rounded-md bg-[#e87c03] px-4 py-3 text-sm text-white">
              {error}
            </p>
          )}

          <Button type="submit" disabled={busy || !token.trim()} className="mt-6 h-12 w-full text-base font-semibold">
            {busy && <Loader2 className="animate-spin" />}
            Sign in
          </Button>

          <label className="mt-4 flex cursor-pointer items-center gap-2 text-sm text-neutral-300">
            <Checkbox checked={remember} onCheckedChange={(v) => setRemember(v === true)} />
            Remember me on this browser
          </label>

          <div className="mt-10 text-sm text-neutral-400">
            <p>
              Get the token on your Mac. This copies it without printing it:
            </p>
            <div className="mt-2 flex items-start gap-2 rounded-md bg-neutral-900 p-3">
              <code className="flex-1 font-mono text-xs leading-relaxed break-all text-neutral-200">{KUBECTL}</code>
              <Button type="button" variant="ghost" size="icon-sm" onClick={copyCommand} aria-label="Copy command">
                {copied ? <Check className="text-success" /> : <Copy />}
              </Button>
            </div>
          </div>
        </form>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-black" />}>
      <LoginForm />
    </Suspense>
  );
}
