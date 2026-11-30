"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { Logo } from "./logo";
import { SidebarNav } from "./sidebar-nav";
import type { NavSection } from "./nav-items";

/** Top bar + slide-in drawer for small screens. */
export function MobileNav({
  sections,
  footer,
  badges,
}: {
  sections: NavSection[];
  footer: ReactNode;
  badges?: Record<string, number>;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // Close the drawer whenever the route changes.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      <header className="bg-hero sticky top-0 z-30 flex h-14 items-center justify-between px-4 shadow-md lg:hidden">
        <Logo href="/dashboard" tone="light" />
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="-mr-2 rounded-lg p-2 text-white hover:bg-white/15"
          aria-expanded={open}
          aria-controls="mobile-drawer"
        >
          <Menu className="size-5" aria-hidden="true" />
          <span className="sr-only">Open menu</span>
        </button>
      </header>

      {open && (
        <div
          className="fixed inset-0 z-40 lg:hidden"
          role="dialog"
          aria-modal="true"
          id="mobile-drawer"
        >
          <div
            className="bg-ink/40 absolute inset-0"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div className="bg-sidebar absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col shadow-xl">
            <div className="flex h-14 items-center justify-between border-b border-white/10 px-4">
              <Logo href="/dashboard" tone="light" />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="-mr-2 rounded-lg p-2 text-blue-200 hover:bg-white/10 hover:text-white"
              >
                <X className="size-5" aria-hidden="true" />
                <span className="sr-only">Close menu</span>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <SidebarNav
                sections={sections}
                badges={badges}
                onNavigate={() => setOpen(false)}
              />
            </div>
            <div className="border-t border-white/10 p-3">{footer}</div>
          </div>
        </div>
      )}
    </>
  );
}
