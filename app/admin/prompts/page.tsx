import { redirect } from "next/navigation";

export default function OldPromptsPage() {
  redirect("/admin?tab=prompts");
}
