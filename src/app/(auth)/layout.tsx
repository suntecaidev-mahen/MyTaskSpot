import type { ReactNode } from "react";
import { Logo } from "@/components/layout/logo";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-4 py-12">
      <div className="mb-8">
        <Logo size="lg" href="/login" />
      </div>
      <div className="border-line bg-surface w-full max-w-sm rounded-xl border p-6 shadow-sm sm:p-8">
        {children}
      </div>
      <p className="text-muted mt-6 text-center text-xs">
        Access is by invitation. Ask your administrator if you need an account.
      </p>
    </main>
  );
}
