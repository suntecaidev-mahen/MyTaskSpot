import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { SetPasswordForm } from "@/components/auth/set-password-form";

export const metadata: Metadata = { title: "Set your password" };

/**
 * Reached from an invite or password-reset email link (via /auth/confirm),
 * which signs the user in first.
 */
export default async function SetPasswordPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?error=link");

  return (
    <>
      <h1 className="text-ink text-xl font-semibold">Choose a password</h1>
      <p className="text-muted mt-1 text-sm">
        Signed in as <span className="text-ink font-medium">{user.email}</span>.
        Choose a password to use next time you sign in.
      </p>
      <SetPasswordForm next="/dashboard" />
    </>
  );
}
