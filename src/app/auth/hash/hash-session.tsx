"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/utils";

/** Reads #access_token / #refresh_token from the URL and stores the session in cookies. */
export function HashSession() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = hash.get("access_token");
    const refreshToken = hash.get("refresh_token");
    const next = safeNextPath(searchParams.get("next"), "/set-password");

    if (!accessToken || !refreshToken) {
      router.replace("/login?error=link");
      return;
    }

    createClient()
      .auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      })
      .then(({ error }) => {
        if (error) {
          setFailed(true);
          return;
        }
        // Remove tokens from the address bar / history before moving on.
        window.history.replaceState(null, "", window.location.pathname);
        router.replace(next);
        router.refresh();
      });
  }, [router, searchParams]);

  return failed ? (
    <p className="text-danger-600 text-sm">
      This link is invalid or has expired.{" "}
      <a href="/forgot-password" className="font-medium underline">
        Request a new one
      </a>
      .
    </p>
  ) : (
    <p className="text-muted text-sm">Signing you in…</p>
  );
}
