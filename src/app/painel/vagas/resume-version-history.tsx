import Link from "next/link";
import type { ApprovedVersion } from "../../../domain/review";
import type { loadResumeHistory } from "../../../server/exports/history";

const statusLabels: Record<ApprovedVersion["status"], string> = {
  pending: "Aguardando geração",
  rendering: "Geração em andamento",
  ready: "Pronta para download",
  failed: "Falha na geração",
};

const approvedDate = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo",
});

type History = Awaited<ReturnType<typeof loadResumeHistory>>;

export function ResumeVersionHistory({ history, jobId, snapshotId, currentId, before }: {
  history: History; jobId: string; snapshotId?: string; currentId: string | null; before: number | null;
}) {
  const jobHref = `/painel/vagas?vaga=${jobId}`;
  const historyHref = `${jobHref}${snapshotId ? `&versao=${snapshotId}` : ""}`;

  return (
    <section className="resume-section" id="historico-de-curriculos" aria-labelledby="resume-history-heading">
      <h2 id="resume-history-heading">Histórico de currículos</h2>
      {currentId && <p className="version-actions">
        <a href={`/api/versions/${currentId}/download/pdf`}>PDF da versão atual</a>
        <a href={`/api/versions/${currentId}/download/docx`}>Word da versão atual</a>
      </p>}
      {history.status === "unavailable" ? <p role="alert">Não foi possível carregar o histórico. Recarregue a página para tentar novamente.</p> : (
        <>
          {history.items.length ? <ol className="resume-versions">{history.items.map(item => {
            const snapshot = item.proposal?.snapshot;
            const base = item.proposal?.base;
            const label = `v${item.version_number}`;
            const versionPath = `/api/versions/${item.id}/download`;
            const reviewPath = `/painel/vagas/propostas/${item.proposal_id}`;
            return (
              <li key={item.id}>
                <h3>Versão {label}{item.id === currentId && " · atual"}</h3>
                <p>{statusLabels[item.render_status]} · Aprovada em {" "}
                  <time dateTime={item.approved_at}>{approvedDate.format(new Date(item.approved_at))}</time>
                </p>
                {(base || snapshot || item.review) && <p className="version-actions">
                  {base && <span>Base r{base.revision_number}</span>}
                  {snapshot && <Link href={`${jobHref}&versao=${snapshot.id}`}>Descrição v{snapshot.snapshot_number}</Link>}
                  {item.review && <span>Revisão {item.review.revision_number} · {item.review.template_version}</span>}
                </p>}
                {item.render_status === "ready" ? <p className="version-actions">
                  <a href={`${versionPath}/pdf`} aria-label={`Baixar PDF da ${label}`}>Baixar PDF</a>
                  <a href={`${versionPath}/docx`} aria-label={`Baixar Word da ${label}`}>Baixar Word</a>
                  <Link href={`${reviewPath}#preview-heading`} aria-label={`Ver revisão aprovada da ${label}`}>Ver revisão aprovada</Link>
                </p> : <p>
                  <Link href={`${reviewPath}#geracao`} aria-label={`Retomar geração da ${label}`}>Retomar geração</Link>
                </p>}
              </li>
            );
          })}</ol> : <p>{before === null ? "O histórico aparece depois que você aprova a primeira revisão." : "Nenhuma versão anterior neste trecho do histórico."}</p>}
          {(before !== null || history.nextCursor !== undefined) && <nav aria-label="Páginas do histórico" className="version-actions">
            {before !== null && <Link href={`${historyHref}#historico-de-curriculos`}>Versões mais recentes</Link>}
            {history.nextCursor !== undefined && <Link href={`${historyHref}&antes=${history.nextCursor}#historico-de-curriculos`}>Versões anteriores</Link>}
          </nav>}
        </>
      )}
    </section>
  );
}
