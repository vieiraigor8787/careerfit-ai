import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { resumeHistoryCursor } from "../../../domain/export";
import { canonicalJobUrl } from "../../../domain/job";
import { parseObservations } from "../../../domain/proposal-observations";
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

  const { vaga, versao, antes } = await searchParams;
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
  const latestProposal = job && selected && base?.data?.active_revision_id ? await supabase.from("adaptation_proposals").select("id, language, observations")
    .eq("job_id", job.id).eq("job_snapshot_id", selected).eq("base_revision_id", base.data.active_revision_id)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle() : null;
  const versions = await history;

  const editor = (!vaga || (saved && !past)) && (
    <JobEditor key={selected ?? "new"} job={job?.id ?? randomUUID()} active={selected ?? ""}
      initial={{ title: saved?.title ?? "", company: saved?.company ?? "", description: saved?.description_text ?? "" }}
      initialSource={source} importedSource={saved?.source_kind === "url" ? source : ""}
      canImport={process.env.JOB_URL_IMPORT_ENABLED === "true"} />
  );
  const reviewHref = latestProposal?.data && `/painel/vagas/propostas/${latestProposal.data.id}`;
  const initialLanguage = latestProposal?.data?.language === "en" ? "en" : "pt-BR";
  const adapt = job && selected && base?.data?.active_revision_id && (
    <ProposalPanel key={`${selected}:${base.data.active_revision_id}`} jobId={job.id} snapshotId={selected}
      baseRevisionId={base.data.active_revision_id} external={process.env.AI_PROVIDER?.trim() === "openrouter"} initialLanguage={initialLanguage}
      initialObservations={parseObservations(latestProposal?.data?.observations) ?? {}} />
  );

  return (
    <main className="intro account resume-page flow-page">
      <nav className="flow-nav" aria-label="Navegação">
        <Link href="/painel">Início</Link>
        <Link href="/painel/base">Meu currículo base</Link>
        {job && <Link href="/painel/vagas">Outra vaga</Link>}
      </nav>
      <h1>{saved?.title || "Adaptar para uma vaga"}</h1>
      {saved?.company && <p className="description">{saved.company}</p>}
      {jobs.error || revisions?.error || revision?.error ? (
        <p role="alert">Não foi possível carregar as vagas. Tente novamente.</p>
      ) : (
        <>
          {vaga && (!job || !saved) && <p role="alert">Vaga ou versão indisponível.</p>}
          {!vaga && <section className="resume-section flow-card" aria-labelledby="new-job-title">
            <h2 id="new-job-title">Descrição da vaga</h2>
            {editor}
          </section>}
          {job && saved && selected && !past && (adapt ? (
            <>
              {adapt}
              {reviewHref && <p className="flow-secondary"><Link href={reviewHref}>Abrir a última proposta em {initialLanguage === "en" ? "inglês" : "português"}</Link></p>}
            </>
          ) : base?.error ? <p role="alert">Não foi possível carregar seu currículo base.</p> : (
            <section className="resume-section flow-card" aria-label="Primeiro acesso">
              <p>Salve seu currículo base uma vez para começar a adaptar suas candidaturas.</p>
              <Link className="button" href={`/painel/base?voltar=${job.id}`}>Preparar meu currículo base</Link>
            </section>
          ))}
          {job && saved && (
            <details className="resume-section flow-secondary">
              <summary>Descrição da vaga{past ? ` · versão ${saved.snapshot_number}` : ""}</summary>
              {source && <p><a href={source} rel="noreferrer">Anúncio original</a></p>}
              {past ? <div className="resume-history">{saved.description_text}</div> : editor}
              {Boolean(revisions?.data?.length && revisions.data.length > 1) && (
                <ul>{revisions?.data?.map(item => <li key={item.id}>
                  <Link href={`/painel/vagas?vaga=${job.id}${item.id === job.active_snapshot_id ? "" : `&versao=${item.id}`}`}>
                    Versão {item.snapshot_number}
                  </Link>{item.id === job.active_snapshot_id && " · ativa"}
                </li>)}</ul>
              )}
            </details>
          )}
          {job && saved && versions && <details className="resume-section flow-secondary" open={before !== null || undefined}>
            <summary>Histórico de currículos para esta vaga</summary>
            <ResumeVersionHistory history={versions} jobId={job.id}
              snapshotId={past ? selected ?? undefined : undefined} currentId={job.current_version_id} before={before} />
          </details>}
          {Boolean(jobs.data?.length) && (
            <section className="resume-section" aria-label="Vagas salvas">
              <h2>Vagas salvas</h2>
              <ul className="flow-jobs">{jobs.data?.map(item => <li key={item.id}>
                <Link href={`/painel/vagas?vaga=${item.id}`} aria-current={job?.id === item.id ? "page" : undefined}>{item.title}</Link>
                {item.company && <span>{item.company}</span>}
              </li>)}</ul>
            </section>
          )}
        </>
      )}
    </main>
  );
}
