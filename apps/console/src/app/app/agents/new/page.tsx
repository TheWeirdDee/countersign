import { redirect } from "next/navigation";

/** Stable PRD entry point; wallet sign-in and setup share the owner page. */
export default function NewAgentPage() {
  redirect("/app/owner");
}
