import Link from "next/link";
import { cn } from "@/lib/utils";

/** The red KUBENEX wordmark, the same as on the Roku. */
export function Brand({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link href={href} className={cn("brand-wordmark inline-block text-primary select-none", className)}>
      KUBENEX
    </Link>
  );
}
