import type { ReactNode } from "react";
import { requireUser } from "@/lib/auth";
import { Logo } from "@/components/layout/logo";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { MobileNav } from "@/components/layout/mobile-nav";
import { UserMenu } from "@/components/layout/user-menu";
import { navForRole } from "@/components/layout/nav-items";

/** Shell for all signed-in pages: sidebar on desktop, top bar + drawer on mobile. */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const sections = navForRole(user.role);
  const userMenu = <UserMenu user={user} />;

  return (
    <div className="flex min-h-full flex-1">
      <aside className="border-line bg-surface sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r lg:flex">
        <div className="flex h-16 items-center px-6">
          <Logo href="/dashboard" />
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <SidebarNav sections={sections} />
        </div>
        <div className="border-line border-t p-3">{userMenu}</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <MobileNav sections={sections} footer={userMenu} />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
