import type { Metadata } from "next";
import { Suspense } from "react";
import { Logo } from "@/components/layout/logo";
import { HashSession } from "./hash-session";

export const metadata: Metadata = { title: "Signing you in" };

export default function HashPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-12 text-center">
      <Logo size="lg" href="/login" />
      <Suspense
        fallback={<p className="text-muted text-sm">Signing you in…</p>}
      >
        <HashSession />
      </Suspense>
    </main>
  );
}
