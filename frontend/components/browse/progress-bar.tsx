import { cn } from "@/lib/utils";

/** The thin red "how far you got" bar under a card, as on the Roku. */
export function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn("h-1 overflow-hidden rounded-full bg-neutral-600/80", className)}>
      <div className="h-full bg-primary" style={{ width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%` }} />
    </div>
  );
}
