"use server";

import { redirect } from "next/navigation";
import { registrationEmail, registrationPassword, signupRedirectUrl } from "../../server/auth-registration";
import { getSessionClient } from "../../server/supabase";

export async function register(formData: FormData) {
  const emailRedirectTo = signupRedirectUrl();
  if (!emailRedirectTo) redirect("/cadastro?estado=indisponivel");
  const email = registrationEmail(formData.get("email"));
  const password = formData.get("password");
  if (!email || !registrationPassword(password)) redirect("/cadastro?estado=dados");

  const supabase = await getSessionClient(true);
  if (!supabase) redirect("/cadastro?estado=indisponivel");
  const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo } });
  if (error?.status === 429) redirect("/cadastro?estado=limite");
  if (error?.code === "email_address_not_authorized") redirect("/cadastro?estado=destinatario");
  if (error?.code === "user_already_exists" || error?.code === "email_exists") redirect("/cadastro?estado=email");
  if (error?.code === "weak_password") redirect("/cadastro?estado=dados");
  if (data.session) await supabase.auth.signOut();
  if (error || data.session) redirect("/cadastro?estado=indisponivel");
  redirect("/cadastro?estado=email");
}
