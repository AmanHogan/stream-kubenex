"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A titled row that scrolls sideways, like a Netflix or Roku row. Arrow buttons
 * page it on a desktop; trackpads and touch scroll it natively.
 * size: "poster" for 2:3 box art, "wide" for 16:9 cards.
 */
export function Row({ title, size, children }: { title: string; size: "poster" | "wide"; children: ReactNode[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () =>
      setEdges({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8 });
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, [children.length]);

  if (!children.length) return null;
  const page = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.85, behavior: "smooth" });
  const arrow = "absolute inset-y-0 z-20 hidden w-12 place-items-center bg-black/50 opacity-0 transition group-hover/row:opacity-100 hover:bg-black/70 md:grid";

  return (
    <section className="group/row relative">
      <h2 className="mb-2 px-4 text-lg font-bold text-neutral-100 sm:px-12 sm:text-xl">{title}</h2>
      <div className="relative">
        {!edges.start && (
          <button className={cn(arrow, "left-0")} onClick={() => page(-1)} aria-label={`Scroll ${title} left`}>
            <ChevronLeft className="size-8" />
          </button>
        )}
        <div
          ref={ref}
          className="no-scrollbar flex snap-x snap-mandatory scroll-px-4 gap-2 overflow-x-auto px-4 py-3 sm:scroll-px-12 sm:px-12"
        >
          {children.map((child, i) => (
            <div
              key={i}
              className={cn(
                "shrink-0 snap-start",
                size === "poster"
                  ? "w-[36vw] sm:w-[24vw] md:w-[18vw] lg:w-[14vw] xl:w-[12vw] 2xl:w-[10.5vw]"
                  : "w-[70vw] sm:w-[42vw] md:w-[30vw] lg:w-[23vw] xl:w-[19vw]",
              )}
            >
              {child}
            </div>
          ))}
        </div>
        {!edges.end && (
          <button className={cn(arrow, "right-0")} onClick={() => page(1)} aria-label={`Scroll ${title} right`}>
            <ChevronRight className="size-8" />
          </button>
        )}
      </div>
    </section>
  );
}

/** The same cards as a wrapping grid, for the TV Shows / Movies / Clips / Search pages. */
export function Grid({ size, children }: { size: "poster" | "wide"; children: ReactNode }) {
  return (
    <div
      className={cn(
        "grid gap-x-2 gap-y-6 px-4 sm:px-12",
        size === "poster"
          ? "grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7 2xl:grid-cols-9"
          : "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5",
      )}
    >
      {children}
    </div>
  );
}
