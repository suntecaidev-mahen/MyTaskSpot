import { Logo } from "@/components/layout/logo";

// Temporary landing page. Phase 2 replaces this with a redirect to /dashboard or /login.
export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-4 text-center">
      <Logo size="lg" />
      <p className="text-muted max-w-md">
        Issue tickets and work tasks with clear target times.
      </p>
    </main>
  );
}
