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
}: {
  sections: NavSection[];
  footer: ReactNode;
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
      <header className="border-line bg-surface sticky top-0 z-30 flex h-14 items-center justify-between border-b px-4 lg:hidden">
        <Logo href="/dashboard" />
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="text-ink hover:bg-page -mr-2 rounded-lg p-2"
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
          <div className="bg-surface absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col shadow-xl">
            <div className="border-line flex h-14 items-center justify-between border-b px-4">
              <Logo href="/dashboard" />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-muted hover:bg-page hover:text-ink -mr-2 rounded-lg p-2"
              >
                <X className="size-5" aria-hidden="true" />
                <span className="sr-only">Close menu</span>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <SidebarNav
                sections={sections}
                onNavigate={() => setOpen(false)}
              />
            </div>
            <div className="border-line border-t p-3">{footer}</div>
          </div>
        </div>
      )}
    </>
  );
}
