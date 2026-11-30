"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { Button } from "./button";
import type { ActionState } from "@/actions/types";

type Props = {
  /** Server action to run after confirming. */
  action: () => Promise<ActionState | void>;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  children: ReactNode;
  variant?: "danger" | "secondary" | "primary";
  size?: "sm" | "md";
};

/** Button that opens a native <dialog> to confirm a destructive action. */
export function ConfirmButton({
  action,
  title,
  description,
  confirmLabel,
  children,
  variant = "danger",
  size = "md",
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  return (
    <>
      <Button
        variant={variant === "danger" ? "secondary" : variant}
        size={size}
        onClick={() => dialog.current?.showModal()}
      >
        {children}
      </Button>
      <dialog
        ref={dialog}
        className="border-line bg-surface text-ink backdrop:bg-ink/40 m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border p-0 shadow-xl"
        onClose={() => setError(undefined)}
      >
        <div className="p-6">
          <h2 className="text-lg font-semibold">{title}</h2>
          <div className="text-muted mt-2 text-sm">{description}</div>
          {error && <p className="text-danger-600 mt-3 text-sm">{error}</p>}
          <div className="mt-6 flex justify-end gap-3">
            <Button
              variant="secondary"
              onClick={() => dialog.current?.close()}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              variant={variant}
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const res = await action();
                  if (res && res.error) setError(res.error);
                  else dialog.current?.close();
                })
              }
            >
              {pending ? "Working…" : confirmLabel}
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
