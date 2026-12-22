import { Suspense } from "react";
import { Navbar } from "@/components/browse/navbar";

export default function BrowseLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-black">
      <Suspense>
        <Navbar />
      </Suspense>
      <main className="flex-1">{children}</main>
      <footer className="mx-auto w-full max-w-6xl px-4 pt-16 pb-10 text-xs text-neutral-500 sm:px-12">
        Show and episode data from{" "}
        <a className="underline hover:text-neutral-300" href="https://www.tvmaze.com" target="_blank" rel="noopener">
          TVmaze
        </a>{" "}
        (CC BY-SA). Anime synopses from{" "}
        <a className="underline hover:text-neutral-300" href="https://myanimelist.net" target="_blank" rel="noopener">
          MyAnimeList
        </a>{" "}
        through{" "}
        <a className="underline hover:text-neutral-300" href="https://tenrai.org" target="_blank" rel="noopener">
          Tenrai
        </a>
        . Kubenex runs on the homelab k3s cluster.
      </footer>
    </div>
  );
}
