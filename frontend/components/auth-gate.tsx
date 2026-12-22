"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { checkToken, clearToken, getToken } from "@/lib/api";

/**
 * Shows the app only with a working API token. No token, or a token the server
 * rejects, goes to /login. The check runs once per page load.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ok, setOk] = useState(false);

  useEffect(() => {
    const token = getToken();
    const toLogin = () => router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    if (!token) {
      toLogin();
      return;
    }
    let live = true;
    checkToken(token)
      .then((status) => {
        if (!live) return;
        if (status === 401) {
          clearToken();
          toLogin();
        } else {
          // 200, or a server/network problem: let the pages show their own errors.
          setOk(true);
        }
      })
      .catch(() => live && setOk(true));
    return () => {
      live = false;
    };
    // Only on first load: a later 401 from an action shows a toast instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!ok) return <div className="min-h-dvh bg-black" />;
  return <>{children}</>;
}
