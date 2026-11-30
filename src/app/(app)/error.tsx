"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-ink text-xl font-semibold">Something went wrong</h1>
      <p className="text-muted mt-2 text-sm">
        Please try again. If the problem continues, check that the database
        migrations have been run (see SETUP.md).
      </p>
      {error.digest && (
        <p className="text-muted mt-2 font-mono text-xs">
          Error ID: {error.digest}
        </p>
      )}
      <Button className="mt-6" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
