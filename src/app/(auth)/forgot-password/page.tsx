import type { Metadata } from "next";
import Link from "next/link";
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-ink text-xl font-semibold">Reset your password</h1>
      <p className="text-muted mt-1 text-sm">
        Enter your email and we&apos;ll send you a link to choose a new
        password.
      </p>
      <ForgotPasswordForm />
      <p className="mt-6 text-center text-sm">
        <Link
          href="/login"
          className="text-brand-600 hover:text-brand-700 font-medium"
        >
          Back to sign in
        </Link>
      </p>
    </>
  );
}
