"use server";

import { redirect } from "next/navigation";
import { getSessionClient } from "../../server/supabase";

export async function signOut() {
  const supabase = await getSessionClient(true);
  const result = await supabase?.auth.signOut({ scope: "local" });
  redirect(result?.error ? "/painel?estado=saida" : "/login");
}
