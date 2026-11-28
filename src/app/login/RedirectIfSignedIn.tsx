import { redirect } from "next/navigation";
import { getSessionUserId } from "@/server/auth/current-user";

export async function RedirectIfSignedIn() {
  if (await getSessionUserId()) redirect("/documents");
  return null;
}
