import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "bg-surface rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgb(15_23_42/0.04),0_8px_24px_-12px_rgb(37_99_235/0.18)]",
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({
  title,
  description,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "border-line flex flex-wrap items-start justify-between gap-3 rounded-t-2xl border-b bg-gradient-to-r from-blue-50/70 via-white to-white px-5 py-4",
        className,
      )}
    >
      <div className="min-w-0">
        <h2 className="text-ink text-base font-semibold">{title}</h2>
        {description && (
          <p className="text-muted mt-0.5 text-sm">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      )}
    </div>
  );
}

export function CardBody({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("px-5 py-4", className)} {...props} />;
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 gap-3">
        <span
          aria-hidden="true"
          className="mt-1 w-1.5 shrink-0 self-stretch rounded-full bg-gradient-to-b from-blue-500 via-indigo-500 to-rose-500"
        />
        <div className="min-w-0">
          <h1 className="text-ink text-2xl font-bold tracking-tight">
            {title}
          </h1>
          {description && (
            <p className="text-muted mt-1 text-sm">{description}</p>
          )}
        </div>
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </div>
  );
}
