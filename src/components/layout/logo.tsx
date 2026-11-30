import Link from "next/link";
import { clsx } from "clsx";

type LogoProps = {
  href?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
};

const sizes = {
  sm: "text-lg",
  md: "text-xl",
  lg: "text-3xl",
} as const;

/** Text logo: "My" in brand blue, "TaskSpot" in ink, with a small red dot accent. */
export function Logo({ href = "/", size = "md", className }: LogoProps) {
  return (
    <Link
      href={href}
      aria-label="MyTaskSpot home"
      className={clsx(
        "inline-flex items-baseline font-bold tracking-tight",
        sizes[size],
        className,
      )}
    >
      <span className="text-brand-600">My</span>
      <span className="text-ink">TaskSpot</span>
      <span
        aria-hidden="true"
        className="bg-danger-600 ml-0.5 inline-block size-1.5 rounded-full"
      />
    </Link>
  );
}
