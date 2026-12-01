"use client";

import { useEffect } from "react";
import { RefreshCw } from "lucide-react";

/** Shown instead of a blank page if the member chat crashes. */
export default function ChatError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Live chat error:", error);
  }, [error]);

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-8">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 text-center shadow-2xl ring-1 ring-slate-200">
        <p className="text-ink text-lg font-bold">Sorry, the chat hit a problem</p>
        <p className="text-muted mt-2 text-sm">
          Please try again. If it keeps happening, start a new chat.
        </p>
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-left font-mono text-xs break-words text-slate-600">
          {error.message || "Unknown error"}
          {error.digest ? ` (ref ${error.digest})` : ""}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => reset()}
            className="from-brand-600 inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r to-indigo-600 px-4 text-sm font-semibold text-white shadow-md"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Try again
          </button>
          <button
            type="button"
            onClick={() => {
              try {
                window.localStorage.removeItem("mytaskspot-chat");
              } catch {
                /* ignore */
              }
              window.location.reload();
            }}
            className="text-ink h-10 rounded-xl px-4 text-sm font-semibold ring-1 ring-slate-200 hover:bg-slate-50"
          >
            Start a new chat
          </button>
        </div>
      </div>
    </main>
  );
}
