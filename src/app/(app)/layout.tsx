import type { ReactNode } from "react";
import { isStaff, requireUser } from "@/lib/auth";
import { countTeamUnread, countUnreadChats } from "@/lib/data/chats";
import { Logo } from "@/components/layout/logo";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { MobileNav } from "@/components/layout/mobile-nav";
import { UserMenu } from "@/components/layout/user-menu";
import { NotificationPopups } from "@/components/layout/notification-popups";
import { navForRole } from "@/components/layout/nav-items";

/** Shell for all signed-in pages: sidebar on desktop, top bar + drawer on mobile. */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const sections = navForRole(user.role);
  const userMenu = <UserMenu user={user} />;
  const [liveUnread, teamUnread] = await Promise.all([
    isStaff(user.role) ? countUnreadChats() : Promise.resolve(0),
    countTeamUnread(),
  ]);
  const badges: Record<string, number> = {
    "/chats": liveUnread,
    "/team-chat": teamUnread,
  };

  return (
    <div className="flex min-h-full flex-1">
      <aside className="bg-sidebar sticky top-0 hidden h-screen w-64 shrink-0 flex-col overflow-hidden shadow-xl lg:flex">
        {/* decorative glows */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -right-20 size-56 rounded-full bg-blue-500/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-20 -left-16 size-56 rounded-full bg-fuchsia-500/20 blur-3xl"
        />
        <div className="relative flex h-16 items-center px-5">
          <Logo href="/dashboard" tone="light" />
        </div>
        <div className="relative flex-1 overflow-y-auto px-3 py-4">
          <SidebarNav sections={sections} badges={badges} />
        </div>
        <div className="relative border-t border-white/10 p-3">{userMenu}</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <MobileNav sections={sections} footer={userMenu} badges={badges} />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
        <NotificationPopups userId={user.id} />
      </div>
    </div>
  );
}
