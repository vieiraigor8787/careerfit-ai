import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { presentProposal } from "../../../../../domain/proposal";
import { isRevisionId } from "../../../../../domain/resume";
import { getReviewMaterial, parseApprovedVersion, parseSavedReview, savedReviewFields } from "../../../../../server/proposals/review";
import { getSessionClient } from "../../../../../server/supabase";
import { ReviewPanel } from "./review-panel";

export default async function ProposalReviewPage({ params }: { params: Promise<{ proposalId: string }> }) {
  const db = await getSessionClient();
  if (!db) redirect("/login");
  const { data, error } = await db.auth.getUser();
  if (error || !data.user || data.user.is_anonymous) redirect("/login");
  const { proposalId } = await params;
  if (!isRevisionId(proposalId)) notFound();
  const material = await getReviewMaterial(db, proposalId);
  if (material.status === "unavailable") notFound();
  if (material.status !== "ready") return (
    <main className="intro account resume-page flow-page"><Link href="/painel/vagas">Vagas</Link><h1>Confira seu currículo</h1>
      <p role="alert">Não foi possível carregar a proposta. Tente de novo.</p></main>
  );
  const { proposal } = material;
  const [base, job, approved] = await Promise.all([
    db.from("resume_bases").select("active_revision_id").eq("id", proposal.base_id).maybeSingle(),
    db.from("jobs").select("active_snapshot_id").eq("id", proposal.job_id).maybeSingle(),
    db.from("resume_versions").select("id, version_number, render_status, review_id").eq("proposal_id", proposalId).maybeSingle(),
  ]);
  const lookup = db.from("proposal_reviews").select(savedReviewFields).eq("proposal_id", proposalId);
  const review = approved.data ? await lookup.eq("id", approved.data.review_id).maybeSingle()
    : await lookup.order("revision_number", { ascending: false }).limit(1).maybeSingle();
  const initial = parseSavedReview(review.data);
  const version = parseApprovedVersion(approved.data);
  const failed = review.error || approved.error || base.error || job.error || (review.data && !initial) || (approved.data && (!version || !initial));
  const stale = base.data?.active_revision_id !== proposal.base_revision_id || job.data?.active_snapshot_id !== proposal.job_snapshot_id;
  const preview = presentProposal(material.output, material.input, material.base.summary);
  const choices = preview.changes.map(change => ({ ...change, requirements: material.output.changes
    .find(item => item.id === change.id)?.requirementIds.flatMap(id => preview.requirements.find(item => item.id === id)?.quote ?? []) ?? [] }));

  return (
    <main className="intro account resume-page flow-page">
      <Link className="brand" href={`/painel/vagas?vaga=${proposal.job_id}`}>Voltar à vaga</Link>
      <h1>Confira seu currículo em {material.input.language === "en" ? "inglês" : "português"}</h1>
      <p className="description">{material.jobTitle}</p>
      {failed ? <p role="alert">Não foi possível carregar a revisão. Tente de novo.</p> : (
        <ReviewPanel proposalId={proposalId} choices={choices} requirements={preview.requirements}
          base={material.base} input={material.input} output={material.output}
          initial={initial} initialVersion={version} stale={stale} synthetic={proposal.provider === "synthetic"} />
      )}
      {!version && <p className="flow-secondary">
        <Link href={"/painel/vagas?vaga=" + proposal.job_id + "#adaptacao"}>Ajustar observações e gerar outra proposta</Link>
      </p>}
      {!version && material.observations.facts && !choices.some(choice => "observationAddition" in choice) &&
        <p role="status">Nenhuma das experiências das observações gerou uma sugestão validada para esta vaga.</p>}
      {!version && <p className="flow-secondary"><Link href={"/painel/base?voltar=" + proposal.job_id}>Adicionar uma experiência à base</Link></p>}
    </main>
  );
}
