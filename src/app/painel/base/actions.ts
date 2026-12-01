"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isRevisionId, parseResumeContent, parseResumeExamples, storedResumeFields } from "../../../domain/resume";
import { getSessionClient } from "../../../server/supabase";

async function signedInClient() {
  const supabase = await getSessionClient(true);
  if (!supabase) redirect("/login");
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user || data.user.is_anonymous) redirect("/login");
  return supabase;
}

export async function confirmBase(_previous: string | null, form: FormData): Promise<string | null> {
  const stored = Object.fromEntries(storedResumeFields.map(({ key }) => [key, form.get(key)]));
  const content = parseResumeContent({ ...stored, ...(form.get("modelVersion") === "1" ? { modelVersion: 1 } : {}) });
  if (!content) return "Confira o nome, o e-mail e o texto do currículo. O limite total do texto é de 30 mil caracteres.";
  if (form.get("confirmed") !== "yes") return "Confirme que revisou o conteúdo antes de salvar.";
  const expected = form.get("active");
  const back = form.get("back");
  const rawExamples = form.get("examples");
  const examples = parseResumeExamples(rawExamples);
  if (typeof rawExamples === "string" && rawExamples.trim() && !examples) return "As experiências adicionais podem ter até 4 mil caracteres.";
  if (expected !== "" && !isRevisionId(expected)) return "Atualize a página e tente novamente.";

  const supabase = await signedInClient();
  const { error } = await supabase.rpc("confirm_resume_base", {
    p_content: { ...content, ...(examples ? { examples } : {}) },
    p_expected_revision: expected || null,
  });
  if (error?.code === "40001") return "A revisão ativa mudou. Copie suas edições antes de recarregar a página.";
  if (error) return "Não foi possível salvar a revisão. Tente novamente.";

  revalidatePath("/painel/base");
  if (back === "vagas") redirect("/painel/vagas");
  if (isRevisionId(back)) redirect("/painel/vagas?vaga=" + back);
  redirect("/painel/base?estado=confirmada");
}

export async function activateBase(form: FormData) {
  const revision = form.get("revision");
  const expected = form.get("active");
  if (!isRevisionId(revision) || (expected !== "" && !isRevisionId(expected))) {
    redirect("/painel/base?estado=ativacao");
  }

  const supabase = await signedInClient();
  const { data, error } = await supabase.rpc("activate_resume_revision", {
    p_revision: revision,
    p_expected_revision: expected || null,
  });
  if (error || !data) redirect("/painel/base?estado=ativacao");
  revalidatePath("/painel/base");
  redirect("/painel/base?estado=ativada");
}
