import Link from "next/link";
import { redirect } from "next/navigation";
import { blankResume, isRevisionId, parseResumeContent } from "../../../domain/resume";
import { getSessionClient } from "../../../server/supabase";
import { activateBase } from "./actions";
import { ResumeEditor } from "./editor";

export default async function ResumeBasePage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string | string[]; revisao?: string | string[] }>;
}) {
  const supabase = await getSessionClient();
  if (!supabase) redirect("/login");
  const { data: identity, error } = await supabase.auth.getUser();
  if (error || !identity.user || identity.user.is_anonymous) redirect("/login");

  const { estado, revisao } = await searchParams;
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
  const readError = base.error || revisions.error || selectedRevision.error;
  const viewingHistory = Boolean(selected && selected !== active);

  return (
    <main className="intro account resume-page">
      <Link className="brand" href="/painel">Seu painel</Link>
      <h1>Currículo base</h1>
      {estado === "confirmada" && <p role="status">Revisão confirmada e ativada.</p>}
      {estado === "ativada" && <p role="status">Revisão ativada.</p>}
      {estado === "ativacao" && <p role="alert">Não foi possível ativar essa revisão. Escolha uma revisão da sua conta.</p>}
      {readError ? (
        <p role="alert">Não foi possível carregar o currículo base. Verifique a configuração do banco e tente novamente.</p>
      ) : (
        <>
          {active && (
            <section className="resume-section" aria-labelledby="revision-title">
              <h2 id="revision-title">Histórico de revisões</h2>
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
            </section>
          )}
          {viewingHistory ? selectedRevision.data && content ? (
            <section className="resume-section">
              <h2>Revisão {selectedRevision.data.revision_number}</h2>
              <p>{content.name}{content.email && ` · ${content.email}`}</p>
              <div className="resume-history">{[content.summary, content.experience, content.education, content.skills, content.other].filter(Boolean).join("\n\n")}</div>
              <form action={activateBase}>
                <input type="hidden" name="revision" value={selected} />
                <input type="hidden" name="active" value={active} />
                <button className="button" type="submit">Ativar esta revisão</button>
              </form>
            </section>
          ) : <p role="alert">Revisão indisponível.</p> : (
            <ResumeEditor key={active} initial={content ?? blankResume()} active={active} />
          )}
        </>
      )}
    </main>
  );
}
