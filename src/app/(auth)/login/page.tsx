import type { Metadata } from "next";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  link: "That link is invalid or has expired. Please request a new one.",
  inactive:
    "Your account has been deactivated. Please contact an administrator.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const error =
    typeof params.error === "string" ? ERRORS[params.error] : undefined;
  const next = typeof params.next === "string" ? params.next : "";

  return (
    <>
      <h1 className="text-ink text-xl font-semibold">Sign in</h1>
      <p className="text-muted mt-1 text-sm">Welcome back to MyTaskSpot.</p>
      {error && (
        <Alert tone="error" className="mt-4">
          {error}
        </Alert>
      )}
      <LoginForm next={next} />
      <p className="mt-6 text-center text-sm">
        <Link
          href="/forgot-password"
          className="text-brand-600 hover:text-brand-700 font-medium"
        >
          Forgot your password?
        </Link>
      </p>
    </>
  );
}
