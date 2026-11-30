import { Logo } from "@/components/layout/logo";
import { LinkButton } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <Logo size="lg" href="/dashboard" />
      <h1 className="text-ink mt-4 text-xl font-semibold">Page not found</h1>
      <p className="text-muted max-w-sm text-sm">
        The page or ticket you&apos;re looking for doesn&apos;t exist, or you
        don&apos;t have access to it.
      </p>
      <LinkButton href="/dashboard">Go to dashboard</LinkButton>
    </main>
  );
}
