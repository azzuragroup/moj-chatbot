import { redirect } from "next/navigation";
import Missions from "@/components/Missions";
import { loginPath } from "@/lib/authRedirect";
import { publicMissions } from "@/lib/missionsCore";
import { getCurrentUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function MisjePage() {
  // Najpierw zweryfikowana sesja (serwer); bez niej – strona logowania.
  if (!(await getCurrentUser())) redirect(loginPath("/misje"));
  // Przeglądarka dostaje tylko nazwy, opisy i pola misji – instrukcje dla modelu zostają na serwerze.
  return <Missions missions={publicMissions()} />;
}
