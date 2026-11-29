import { redirect } from "next/navigation";
import EmailTriage from "@/components/EmailTriage";
import { loginPath } from "@/lib/authRedirect";
import { getCurrentUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function EmailTriagePage() {
  // Najpierw zweryfikowana sesja (serwer); bez niej – strona logowania.
  if (!(await getCurrentUser())) redirect(loginPath("/email-triage"));
  return <EmailTriage />;
}
