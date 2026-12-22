"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LogOut, Search, Settings2, X } from "lucide-react";
import { Brand } from "@/components/brand";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { clearToken } from "@/lib/api";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/shows", label: "TV Shows" },
  { href: "/movies", label: "Movies" },
  { href: "/clips", label: "Clips" },
  { href: "/manage", label: "Manage" },
];

/** The top bar: clear over the billboard, solid black once you scroll. */
export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const [solid, setSolid] = useState(false);
  const [searching, setSearching] = useState(pathname === "/search");
  const [q, setQ] = useState(pathname === "/search" ? (params.get("q") ?? "") : "");
  const input = useRef<HTMLInputElement>(null);
  const before = useRef("/");

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 10);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (pathname !== "/search") before.current = pathname;
  }, [pathname]);

  useEffect(() => {
    if (searching) input.current?.focus();
  }, [searching]);

  // "/" focuses search, like most sites.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        setSearching(true);
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function onSearch(text: string) {
    setQ(text);
    if (text.trim()) router.replace(`/search?q=${encodeURIComponent(text)}`);
    else router.replace(before.current);
  }

  function closeSearch() {
    setSearching(false);
    if (pathname === "/search") router.replace(before.current);
    setQ("");
  }

  function signOut() {
    clearToken();
    router.replace("/login");
  }

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-40 transition-colors duration-500",
        solid ? "bg-black" : "bg-gradient-to-b from-black/80 to-transparent",
      )}
    >
      <nav className="flex h-16 items-center gap-6 px-4 sm:px-12 lg:h-[68px]">
        <Brand className="text-2xl lg:text-[28px]" />
        <ul className="hidden items-center gap-5 text-sm md:flex">
          {LINKS.map((l) => {
            const on = l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
            return (
              <li key={l.href}>
                <Link
                  href={l.href}
                  className={cn("transition hover:text-neutral-300", on ? "font-semibold text-white" : "text-neutral-200")}
                >
                  {l.label}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="ml-auto flex items-center gap-4">
          <div
            className={cn(
              "flex items-center gap-2 border transition-all duration-300",
              searching ? "w-56 border-white bg-black/80 px-2 sm:w-72" : "w-8 border-transparent",
            )}
          >
            <button
              onClick={() => (searching ? input.current?.focus() : setSearching(true))}
              aria-label="Search"
              className="shrink-0 py-1"
            >
              <Search className="size-5" />
            </button>
            <input
              ref={input}
              value={q}
              onChange={(e) => onSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && closeSearch()}
              onBlur={() => !q && setSearching(false)}
              placeholder="Titles, shows, episodes"
              className={cn("min-w-0 flex-1 bg-transparent py-1.5 text-sm outline-none", !searching && "hidden")}
            />
            {searching && q && (
              <button onClick={closeSearch} aria-label="Clear search">
                <X className="size-4" />
              </button>
            )}
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger
              className="grid size-8 place-items-center rounded bg-gradient-to-br from-primary to-[#831010] text-sm font-black"
              aria-label="Account menu"
            >
              K
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {LINKS.map((l) => (
                <DropdownMenuItem key={l.href} className="md:hidden" onClick={() => router.push(l.href)}>
                  {l.label}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator className="md:hidden" />
              <DropdownMenuItem onClick={() => router.push("/manage")}>
                <Settings2 /> Manage library
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={signOut}>
                <LogOut /> Sign out of Kubenex
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </nav>
    </header>
  );
}
