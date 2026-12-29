import { redirect } from "next/navigation";
import Articles from "@/components/Articles";
import { PRODUCT_OPTIONS } from "@/lib/articles";
import { loginPath } from "@/lib/authRedirect";
import { getCurrentUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ArticlesPage() {
  // Najpierw zweryfikowana sesja (serwer); bez niej – strona logowania.
  if (!(await getCurrentUser())) redirect(loginPath("/artykuly"));
  return <Articles produkty={PRODUCT_OPTIONS} />;
}
