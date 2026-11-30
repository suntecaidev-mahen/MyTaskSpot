import { redirect } from "next/navigation";

// proxy.ts sends signed-out visitors to /login; everyone else lands on the dashboard.
export default function Home() {
  redirect("/dashboard");
}
