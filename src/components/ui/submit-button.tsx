"use client";

import { useFormStatus } from "react-dom";
import type { ComponentProps } from "react";
import { Button } from "./button";

type Props = Omit<ComponentProps<typeof Button>, "type"> & {
  pendingText?: string;
};

/** Submit button that disables itself and shows a pending label while the form action runs. */
export function SubmitButton({
  children,
  pendingText,
  disabled,
  ...props
}: Props) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      disabled={pending || disabled}
      aria-busy={pending}
      {...props}
    >
      {pending && (
        <span
          aria-hidden="true"
          className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
        />
      )}
      {pending && pendingText ? pendingText : children}
    </Button>
  );
}
