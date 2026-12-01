import Link from "next/link";
import { redirect } from "next/navigation";
import { blankResume, isRevisionId, parseResumeContent, parseResumeExamples } from "../../../domain/resume";
import { getSessionClient } from "../../../server/supabase";
import { activateBase } from "./actions";
import { ResumeEditor } from "./editor";

export default async function ResumeBasePage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string | string[]; revisao?: string | string[]; voltar?: string | string[] }>;
}) {
  const supabase = await getSessionClient();
  if (!supabase) redirect("/login");
  const { data: identity, error } = await supabase.auth.getUser();
  if (error || !identity.user || identity.user.is_anonymous) redirect("/login");

  const { estado, revisao, voltar } = await searchParams;
  const base = await supabase.from("resume_bases").select("id, active_revision_id").maybeSingle();
  const active = base.data?.active_revision_id ?? "";
  const selected = isRevisionId(revisao) ? revisao : active;
  const revisions = base.data ? await supabase.from("resume_base_revisions")
    .select("id, revision_number").eq("base_id", base.data.id)
    .order("revision_number", { ascending: false }) : { data: [], error: null };
  const selectedRevision = selected && base.data ? await supabase.from("resume_base_revisions")
    .select("id, revision_number, content_json").eq("base_id", base.data.id).eq("id", selected)
    .maybeSingle() : { data: null, error: null };
  const content = selectedRevision.data ? parseResumeContent(selectedRevision.data.content_json) : null;
  const examples = parseResumeExamples(selectedRevision.data?.content_json?.examples);
  const back = voltar === "vagas" || isRevisionId(voltar) ? voltar : "";
  const readError = base.error || revisions.error || selectedRevision.error;
  const viewingHistory = Boolean(selected && selected !== active);

  return (
    <main className="intro account resume-page flow-page careerfit-base-page">
      <Link className="brand" href="/painel">Seu painel</Link>
      <h1>Meu currículo base</h1>
      <p className="description">O mesmo currículo serve de base para todas as vagas.</p>
      {estado === "confirmada" && <p role="status">Seu currículo base foi salvo.</p>}
      {estado === "ativada" && <p role="status">Revisão ativada.</p>}
      {estado === "ativacao" && <p role="alert">Não foi possível ativar essa revisão. Escolha uma revisão da sua conta.</p>}
      {readError ? (
        <p role="alert">Não foi possível carregar o currículo base. Verifique a configuração do banco e tente novamente.</p>
      ) : (
        <>
          {active && (
            <details className="resume-section flow-secondary" open={viewingHistory || undefined}>
              <summary>Histórico de alterações da base</summary>
              <ul>
                {revisions.data?.map(revision => (
                  <li key={revision.id}>
                    <Link href={revision.id === active ? "/painel/base" : `/painel/base?revisao=${revision.id}`}>
                      Revisão {revision.revision_number}
                    </Link>
                    {revision.id === active && " · ativa"}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {viewingHistory ? selectedRevision.data && content ? (
            <section className="resume-section">
              <h2>Revisão {selectedRevision.data.revision_number}</h2>
              <p>{content.name}{content.email && ` · ${content.email}`}</p>
              <div className="resume-history">{[content.professionalTitle, content.city, content.phone, content.linkedin, content.github, content.portfolio, content.summary, content.skills, content.experience, content.projects, content.education, content.languages, content.certifications, content.other, examples].filter(Boolean).join("\n\n")}</div>
              <form action={activateBase}>
                <input type="hidden" name="revision" value={selected} />
                <input type="hidden" name="active" value={active} />
                <button className="button" type="submit">Ativar esta revisão</button>
              </form>
            </section>
          ) : <p role="alert">Revisão indisponível.</p> : (
            <ResumeEditor key={active} initial={content ?? blankResume()} initialExamples={examples} active={active} back={back} />
          )}
        </>
      )}
    </main>
  );
}
