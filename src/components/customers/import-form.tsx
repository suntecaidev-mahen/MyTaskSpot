"use client";

import { useActionState } from "react";
import Link from "next/link";
import { CheckCircle2, FileSpreadsheet } from "lucide-react";
import { importCustomers, type ImportResult } from "@/actions/customers";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/ui/submit-button";

const initial: ImportResult = {};

export function ImportForm() {
  const [state, action] = useActionState(importCustomers, initial);
  const r = state.result;

  return (
    <div className="space-y-4">
      <form action={action} className="space-y-4">
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-blue-200 bg-white px-6 py-8 text-center hover:bg-blue-50/50">
          <FileSpreadsheet className="size-10 text-emerald-600" aria-hidden="true" />
          <span className="text-ink font-semibold">Choose an Excel or CSV file</span>
          <span className="text-muted text-xs">.xlsx or .csv · max 5 MB</span>
          <input
            type="file"
            name="file"
            accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            required
            className="mt-2 text-sm"
          />
        </label>
        {state.error && <Alert tone="error">{state.error}</Alert>}
        <SubmitButton pendingText="Importing…">Import customers</SubmitButton>
      </form>

      {r && (
        <div className="rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200">
          <p className="inline-flex items-center gap-2 font-semibold text-emerald-800">
            <CheckCircle2 className="size-5" aria-hidden="true" /> Import finished
          </p>
          <div className="mt-3 grid grid-cols-3 gap-3 text-center">
            {[
              ["Added", r.added, "text-emerald-700"],
              ["Updated", r.updated, "text-blue-700"],
              ["Skipped", r.skipped, r.skipped ? "text-red-600" : "text-slate-500"],
            ].map(([label, n, cls]) => (
              <div key={label as string} className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
                <p className={`text-2xl font-bold tabular-nums ${cls}`}>{n as number}</p>
                <p className="text-muted text-xs">{label as string}</p>
              </div>
            ))}
          </div>
          {r.problems.length > 0 && (
            <div className="mt-3 text-sm">
              <p className="text-ink font-semibold">Skipped rows</p>
              <ul className="text-muted mt-1 max-h-40 space-y-0.5 overflow-y-auto text-xs">
                {r.problems.map((p) => (
                  <li key={p.row}>
                    Row {p.row + 1}: {p.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Link href="/customers" className="text-brand-700 mt-3 inline-block text-sm font-semibold underline">
            View customers
          </Link>
        </div>
      )}
    </div>
  );
}
