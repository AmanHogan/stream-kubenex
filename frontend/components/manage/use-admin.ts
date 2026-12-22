"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, clearToken, type AdminData } from "@/lib/api";
import { useLibrary } from "@/lib/library";

/**
 * /api/videos, polled: every 2 s while something is downloading or converting,
 * every 15 s otherwise. A 401 signs out. reload() also refreshes the browse rows.
 */
export function useAdmin(): {
  data: AdminData | null;
  error: string | null;
  reload: () => Promise<void>;
} {
  const router = useRouter();
  const { reload: reloadLibrary } = useLibrary();
  const [data, setData] = useState<AdminData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const fetchOnce = useCallback(
    () =>
      api<AdminData>("GET", "/api/videos").then(
        (d) => {
          setData(d);
          setError(null);
          busy.current = d.videos.some((v) => v.status !== "ready" && v.status !== "failed");
        },
        (e: unknown) => {
          if (e instanceof ApiError && e.status === 401) {
            clearToken();
            router.replace("/login?next=/manage");
            return;
          }
          setError(e instanceof Error ? e.message : String(e));
        },
      ),
    [router],
  );

  const reload = useCallback(async () => {
    await Promise.all([fetchOnce(), reloadLibrary()]);
  }, [fetchOnce, reloadLibrary]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let live = true;
    const tick = () => {
      void fetchOnce().finally(() => {
        if (live) timer = setTimeout(tick, busy.current ? 2000 : 15000);
      });
    };
    tick();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [fetchOnce]);

  return { data, error, reload };
}
