import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { resumeHistoryCursor } from "../../../domain/export";
import { canonicalJobUrl } from "../../../domain/job";
import { isRevisionId } from "../../../domain/resume";
import { loadResumeHistory } from "../../../server/exports/history";
import { getSessionClient } from "../../../server/supabase";
import { JobEditor } from "./editor";
import { ProposalPanel } from "./proposal";
import { ResumeVersionHistory } from "./resume-version-history";

export default async function JobsPage({ searchParams }: {
  searchParams: Promise<{ vaga?: string; versao?: string; estado?: string; antes?: string }>;
}) {
  const supabase = await getSessionClient();
  if (!supabase) redirect("/login");
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user || data.user.is_anonymous) redirect("/login");

  const { vaga, versao, estado, antes } = await searchParams;
  const jobs = await supabase.from("jobs").select("id, title, company, active_snapshot_id, current_version_id").order("updated_at", { ascending: false });
  const job = jobs.data?.find(item => item.id === vaga);
  const before = resumeHistoryCursor(antes);
  const history = job ? loadResumeHistory(supabase, job.id, before) : null;
  const revisions = job ? await supabase.from("job_snapshots").select("id, snapshot_number").eq("job_id", job.id)
    .order("snapshot_number", { ascending: false }) : null;
  const selected = isRevisionId(versao) ? versao : job?.active_snapshot_id;
  const revision = job && selected ? await supabase.from("job_snapshots")
    .select("title, company, description_text, source_kind, source_url, snapshot_number")
    .eq("job_id", job.id).eq("id", selected).maybeSingle() : null;
  const saved = revision?.data;
  const source = canonicalJobUrl(saved?.source_url) ?? "";
  const past = job && selected !== job.active_snapshot_id;
  const base = saved && !past ? await supabase.from("resume_bases").select("active_revision_id").maybeSingle() : null;
  const latestProposal = job && selected && base?.data?.active_revision_id ? await supabase.from("adaptation_proposals").select("id, schema_version")
    .eq("job_id", job.id).eq("job_snapshot_id", selected).eq("base_revision_id", base.data.active_revision_id)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle() : null;
  const versions = await history;

  return (
    <main className="intro account resume-page">
      <Link className="brand" href="/painel">Seu painel</Link>
      <h1>Vagas</h1>
      {estado === "confirmada" && saved && <p role="status">Descrição confirmada.</p>}
      {jobs.error || revisions?.error || revision?.error ? (
        <p role="alert">Não foi possível carregar as vagas. Verifique a configuração do banco e tente novamente.</p>
      ) : (
        <>
          {Boolean(jobs.data?.length) && (
            <section className="resume-section">
              <h2>Suas vagas</h2>
              <ul>{jobs.data?.map(item => <li key={item.id}>
                <Link href={`/painel/vagas?vaga=${item.id}`}>{item.title}</Link>{item.company && ` · ${item.company}`}
              </li>)}</ul>
              {vaga && <Link href="/painel/vagas">Cadastrar outra vaga</Link>}
            </section>
          )}
          {job && saved && selected && !past && (base?.data?.active_revision_id ? (
            <>
              <ProposalPanel key={`${selected}:${base.data.active_revision_id}`} jobId={job.id} snapshotId={selected}
                baseRevisionId={base.data.active_revision_id} external={process.env.AI_PROVIDER?.trim() === "openrouter"} />
              {latestProposal?.data && <p><Link href={`/painel/vagas/propostas/${latestProposal.data.id}`}>
                {latestProposal.data.schema_version === 1 ? "Abrir proposta anterior de ordenação" : "Abrir última proposta salva"}
              </Link></p>}
            </>
          ) : base?.error ? <p role="alert">Não foi possível carregar a revisão do currículo base.</p>
            : <p><Link href="/painel/base">Confirme o currículo base</Link> para gerar a proposta.</p>)}
          {job && Boolean(revisions?.data?.length) && (
            <section className="resume-section">
              <h2>Versões da descrição da vaga</h2>
              <ul>{revisions?.data?.map(item => <li key={item.id}>
                <Link href={`/painel/vagas?vaga=${job.id}${item.id === job.active_snapshot_id ? "" : `&versao=${item.id}`}`}>
                  Versão {item.snapshot_number}
                </Link>{item.id === job.active_snapshot_id && " · ativa"}
              </li>)}</ul>
            </section>
          )}
          {job && saved && versions && <ResumeVersionHistory history={versions} jobId={job.id}
            snapshotId={past ? selected : undefined} currentId={job.current_version_id} before={before} />}
          {(vaga && (!job || !saved)) ? <p role="alert">Vaga ou versão indisponível.</p> : past && saved ? (
            <section className="resume-section">
              <h2>{saved.title}</h2>
              {saved.company && <p>{saved.company}</p>}
              {source && <p><a href={source} rel="noreferrer">Anúncio original</a></p>}
              <div className="resume-history">{saved.description_text}</div>
            </section>
          ) : (
            <JobEditor key={selected ?? "new"} job={job?.id ?? randomUUID()} active={selected ?? ""}
              initial={{ title: saved?.title ?? "", company: saved?.company ?? "", description: saved?.description_text ?? "" }}
              initialSource={source} importedSource={saved?.source_kind === "url" ? source : ""} />
          )}
        </>
      )}
    </main>
  );
}
