"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { updateMyAvatar } from "@/actions/profile";
import { Avatar } from "@/components/layout/user-menu";
import { cn } from "@/lib/utils";
import type { AvatarStyle } from "@/types/database";

const CHOICES: [AvatarStyle, string][] = [
  ["man", "Man"],
  ["woman", "Woman"],
  ["initials", "Initials"],
];

export function AvatarPicker({ name, current }: { name: string; current: AvatarStyle }) {
  const router = useRouter();
  const [value, setValue] = useState<AvatarStyle>(current);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const pick = (v: AvatarStyle) => {
    const before = value;
    setValue(v);
    setMsg(null);
    start(async () => {
      const res = await updateMyAvatar(v);
      if (res.error) {
        setValue(before);
        setMsg({ ok: false, text: res.error });
      } else {
        setMsg({ ok: true, text: res.success ?? "Saved." });
        router.refresh();
      }
    });
  };

  return (
    <div>
      <div role="radiogroup" aria-label="Profile picture" className="flex flex-wrap gap-3">
        {CHOICES.map(([v, label]) => {
          const selected = value === v;
          return (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={pending}
              onClick={() => pick(v)}
              className={cn(
                "relative flex w-28 flex-col items-center gap-2 rounded-2xl border-2 p-3 text-sm font-medium transition",
                selected
                  ? "border-brand-600 bg-brand-50 text-brand-700"
                  : "border-line text-ink hover:border-blue-200",
              )}
            >
              <Avatar name={name} avatar={v} className="size-16 text-xl" />
              {label}
              {selected && (
                <span className="bg-brand-600 absolute top-2 right-2 flex size-5 items-center justify-center rounded-full text-white">
                  <Check className="size-3.5" aria-hidden="true" />
                </span>
              )}
            </button>
          );
        })}
      </div>
      {msg && (
        <p
          role={msg.ok ? "status" : "alert"}
          className={cn("mt-3 text-sm", msg.ok ? "text-green-700" : "text-danger-600")}
        >
          {msg.text}
        </p>
      )}
    </div>
  );
}
