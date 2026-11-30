import Link from "next/link";

export type BarItem = {
  key: string;
  label: string;
  value: number;
  /** Tailwind background class for the bar fill (identity colour). */
  barClass: string;
  href: string;
};

/**
 * Single-series horizontal bar list. Every row carries its own text label and
 * value (text colours, not the bar colour), so identity never relies on colour.
 * Bars are scaled to the largest value; rows link to the filtered ticket list.
 */
export function BarList({
  items,
  ariaLabel,
}: {
  items: BarItem[];
  ariaLabel: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  const total = items.reduce((s, i) => s + i.value, 0);

  return (
    <ul aria-label={ariaLabel} className="space-y-1">
      {items.map((item) => {
        const pct = (item.value / max) * 100;
        const share = total ? Math.round((item.value / total) * 100) : 0;
        return (
          <li key={item.key}>
            <Link
              href={item.href}
              title={`${item.label}: ${item.value} (${share}%)`}
              className="group hover:bg-page -mx-2 grid grid-cols-[7.5rem_1fr_2.5rem] items-center gap-3 rounded-lg px-2 py-2"
            >
              <span className="text-ink truncate text-sm">{item.label}</span>
              <span
                className="h-3 overflow-hidden rounded-full bg-slate-100"
                aria-hidden="true"
              >
                {item.value > 0 && (
                  <span
                    className={`block h-full rounded-full ${item.barClass}`}
                    style={{ width: `max(${pct}%, 0.5rem)` }}
                  />
                )}
              </span>
              <span className="text-ink text-right text-sm font-semibold tabular-nums">
                {item.value}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
