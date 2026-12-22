"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

/** Placeholder shaped like the home page. Shows only if loading takes over 150 ms. */
export function BrowseSkeleton() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(true), 150);
    return () => clearTimeout(t);
  }, []);
  if (!show) return <div className="h-dvh" />;
  return (
    <div>
      <Skeleton className="h-[56.25vw] max-h-[85dvh] min-h-[420px] w-full rounded-none bg-neutral-900" />
      <div className="space-y-10 px-4 py-8 sm:px-12">
        {[0, 1].map((r) => (
          <div key={r} className="space-y-3">
            <Skeleton className="h-5 w-48 bg-neutral-900" />
            <div className="flex gap-2 overflow-hidden">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className="aspect-video w-[19vw] shrink-0 bg-neutral-900" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function LoadError({ message, retry }: { message: string; retry: () => Promise<void> }) {
  return (
    <div className="grid min-h-dvh place-items-center px-6 text-center">
      <div className="max-w-md space-y-4">
        <h1 className="text-2xl font-bold">Cannot load the library</h1>
        <p className="text-neutral-400">{message}</p>
        <p className="text-sm text-neutral-500">Check that you are on the home Wi-Fi or Tailscale.</p>
        <Button variant="secondary" onClick={() => void retry()}>
          <RefreshCw /> Try again
        </Button>
      </div>
    </div>
  );
}

export function PageTitle({ title, count }: { title: string; count?: number }) {
  return (
    <h1 className="mb-4 flex items-baseline gap-3 px-4 text-2xl font-bold sm:px-12 sm:text-3xl">
      {title}
      {count !== undefined && <span className="text-base font-normal text-neutral-500">{count}</span>}
    </h1>
  );
}
