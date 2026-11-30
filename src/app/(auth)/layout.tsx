import type { ReactNode } from "react";
import Image from "next/image";
import { BellRing, Mail, Timer } from "lucide-react";
import { Logo } from "@/components/layout/logo";

const FEATURES = [
  { icon: Timer, text: "Clear SLA targets with live countdowns" },
  { icon: Mail, text: "Emails from clients become tickets automatically" },
  { icon: BellRing, text: "Everyone stays updated on every change" },
];

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex flex-1">
      {/* Colourful picture panel (large screens) */}
      <section className="bg-hero relative hidden w-1/2 flex-col justify-between overflow-hidden p-10 text-white lg:flex xl:p-14">
        <div
          aria-hidden="true"
          className="absolute -top-24 -left-24 size-96 rounded-full bg-sky-400/30 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="absolute -right-24 -bottom-32 size-96 rounded-full bg-fuchsia-500/30 blur-3xl"
        />
        <Logo size="lg" href="/login" tone="light" className="relative" />
        <div className="relative">
          <Image
            src="/illustrations/login-hero.svg"
            alt=""
            width={400}
            height={320}
            priority
            unoptimized
            className="mx-auto w-full max-w-md drop-shadow-2xl"
          />
          <h2 className="mt-8 text-3xl font-bold tracking-tight">
            Every issue, on time.
          </h2>
          <ul className="mt-5 space-y-3">
            {FEATURES.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-blue-50">
                <span className="flex size-8 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/25">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-blue-100/70">
          © MyTaskSpot · Issue tickets &amp; work tasks
        </p>
      </section>

      {/* Form side */}
      <section className="flex flex-1 flex-col items-center justify-center px-4 py-12">
        <div className="mb-8 lg:hidden">
          <Logo size="lg" href="/login" />
        </div>
        <div className="relative w-full max-w-sm">
          <div
            aria-hidden="true"
            className="absolute -inset-1 rounded-3xl bg-gradient-to-br from-blue-500 via-indigo-500 to-rose-500 opacity-25 blur-lg"
          />
          <div className="bg-surface relative rounded-2xl border border-white p-6 shadow-xl sm:p-8">
            {children}
          </div>
        </div>
        <p className="text-muted mt-6 max-w-sm text-center text-xs">
          Access is by invitation. Ask your administrator if you need an
          account.
        </p>
      </section>
    </main>
  );
}
