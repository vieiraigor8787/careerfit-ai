"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canonicalJobUrl, jobLimits, parseJobContent } from "../../../domain/job";
import { isRevisionId } from "../../../domain/resume";
import { getSessionClient } from "../../../server/supabase";

export async function confirmJob(_previous: string | null, form: FormData): Promise<string | null> {
  const job = form.get("job");
  const expected = form.get("active");
  if (!isRevisionId(job) || (expected !== "" && !isRevisionId(expected))) return "Atualize a página e tente novamente.";
  const title = form.get("title");
  const description = form.get("description");
  const firstLine = typeof description === "string" ? description.trim().split(/\r?\n/, 1)[0] : "";
  const defaultTitle = firstLine && firstLine.length <= jobLimits.title ? firstLine : "Vaga sem título";
  const content = parseJobContent({ title: typeof title === "string" && title.trim() ? title : defaultTitle,
    company: form.get("company"), description });
  if (!content) return "Confira a descrição da vaga e tente novamente.";
  const source = canonicalJobUrl(form.get("source"));
  const supabase = await getSessionClient(true);
  if (!supabase) redirect("/login");
  const { data, error: identityError } = await supabase.auth.getUser();
  if (identityError || !data.user || data.user.is_anonymous) redirect("/login");

  const { error } = await supabase.rpc("confirm_job_snapshot", {
    p_job_id: job, p_expected_snapshot: expected || null,
    p_title: content.title, p_company: content.company, p_description: content.description,
    p_source_kind: source && source === form.get("importedSource") ? "url" : "manual", p_source_url: source,
  });
  if (error?.code === "40001") return "A versão ativa mudou. Copie suas edições antes de recarregar a página.";
  if (error) return "Não foi possível salvar a vaga. Tente novamente.";
  revalidatePath("/painel/vagas");
  redirect(`/painel/vagas?vaga=${job}&estado=confirmada`);
}
