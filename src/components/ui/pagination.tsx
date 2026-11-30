import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

type Props = {
  page: number;
  pageSize: number;
  total: number;
  /** Current search params; "page" is replaced per link. */
  params: Record<string, string | string[] | undefined>;
  basePath: string;
};

export function Pagination({ page, pageSize, total, params, basePath }: Props) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;

  const href = (p: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (k === "page" || v === undefined) continue;
      sp.set(k, Array.isArray(v) ? v[0] : v);
    }
    if (p > 1) sp.set("page", String(p));
    const qs = sp.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };

  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const link =
    "inline-flex h-9 items-center gap-1 rounded-lg border border-line bg-surface px-3 text-sm font-medium";

  return (
    <nav
      aria-label="Pagination"
      className="text-muted mt-4 flex items-center justify-between gap-3 text-sm"
    >
      <p>
        {from}–{to} of {total}
      </p>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link
            href={href(page - 1)}
            className={cn(link, "text-ink hover:bg-page")}
          >
            <ChevronLeft className="size-4" aria-hidden="true" /> Previous
          </Link>
        ) : (
          <span className={cn(link, "opacity-50")}>
            <ChevronLeft className="size-4" aria-hidden="true" /> Previous
          </span>
        )}
        {page < pages ? (
          <Link
            href={href(page + 1)}
            className={cn(link, "text-ink hover:bg-page")}
          >
            Next <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        ) : (
          <span className={cn(link, "opacity-50")}>
            Next <ChevronRight className="size-4" aria-hidden="true" />
          </span>
        )}
      </div>
    </nav>
  );
}
