"use server";

import { redirect } from "next/navigation";
import { getSessionClient } from "../../server/supabase";

export async function signIn(formData: FormData) {
  const address = formData.get("email");
  const password = formData.get("password");
  if (typeof address !== "string" || typeof password !== "string") redirect("/login?estado=credenciais");

  const email = address.trim();
  if (!email || email.length > 254 || !password || password.length > 1024) redirect("/login?estado=credenciais");

  const supabase = await getSessionClient(true);
  if (!supabase) redirect("/login?estado=configuracao");
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error?.status === 429) redirect("/login?estado=limite");
  if (error && (!error.status || error.status >= 500)) redirect("/login?estado=indisponivel");
  if (error || !data.session || data.user?.is_anonymous) redirect("/login?estado=credenciais");

  redirect("/painel");
}
