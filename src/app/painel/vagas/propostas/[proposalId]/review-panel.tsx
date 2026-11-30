"use client";

import { useRef, useState } from "react";
import { resumeDocument } from "../../../../../domain/export";
import type { ProposalLanguage, ProposalPreview } from "../../../../../domain/proposal";
import type { ApprovedVersion, SavedReview } from "../../../../../domain/review";
import { ChangeDetails } from "../../change-details";

type Choice = ProposalPreview["changes"][number] & { requirements: string[] };
type Operation = "review" | "approve";

export function ReviewPanel({ proposalId, choices, requirements, initial, initialVersion, stale, language }: {
  proposalId: string; choices: Choice[]; requirements: ProposalPreview["requirements"];
  initial: SavedReview | null; initialVersion: ApprovedVersion | null; stale: boolean; language: ProposalLanguage;
}) {
  const [acceptedIds, setAcceptedIds] = useState(initial?.acceptedIds ?? []);
  const [review, setReview] = useState(initial);
  const [version, setVersion] = useState(initialVersion);
  const [busy, setBusy] = useState<Operation | null>(null);
  const [feedback, setFeedback] = useState("");
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState("");
  const document = review && resumeDocument(review.content, review.templateVersion, language);
  const key = useRef<string | null>(null);
  const savedIds = review?.acceptedIds ?? [];
  const clean = Boolean(review && acceptedIds.length === savedIds.length && acceptedIds.every(id => savedIds.includes(id)));
  const locked = stale || Boolean(version);

  function toggle(id: string, checked: boolean) {
    setAcceptedIds(current => checked ? [...current, id] : current.filter(item => item !== id));
    setFeedback("");
  }

  async function prepareFiles(target: ApprovedVersion) {
    setRendering(true);
    setRenderError("");
    try {
      const response = await fetch(`/api/versions/${target.id}/render`, { method: "POST" });
      const result = await response.json();
      if (response.ok && result.status === "ok" && result.version) setVersion(result.version);
      else setRenderError("Não foi possível preparar os arquivos. Tente novamente.");
    } catch {
      setRenderError("Não foi possível consultar a geração. Tente novamente.");
    } finally {
      setRendering(false);
    }
  }

  async function mutate(operation: Operation) {
    if (locked || busy || (operation === "approve" && (!review || !clean))) return;
    setBusy(operation);
    setFeedback("");
    if (operation === "approve") key.current ??= crypto.randomUUID();
    const payload = operation === "approve" && review ? { reviewId: review.id, reviewHash: review.hash, idempotencyKey: key.current }
      : { acceptedIds, expectedReviewId: review?.id ?? null };
    try {
      const response = await fetch(`/api/proposals/${proposalId}/${operation}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (response.ok && result.status === "saved") {
        setReview(result.review);
        key.current = null;
      } else if (response.ok && result.status === "approved") {
        setVersion(result.version);
        await prepareFiles(result.version);
      } else {
        setFeedback(response.status === 409 ? "A base, a vaga ou a revisão mudou. Recarregue a página para conferir o estado atual."
          : "Não foi possível concluir a operação. Tente de novo.");
      }
    } catch {
      setFeedback("Não foi possível concluir a operação. Tente de novo.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      {stale && !version && <p role="alert">A base ou a vaga mudou. Gere uma proposta com as versões ativas para aprovar.</p>}
      <section className="resume-section" aria-labelledby="changes-heading">
        <h2 id="changes-heading">Alterações sugeridas</h2>
        {choices.length ? <ul className="review-choices">{choices.map(choice => <li key={choice.id}>
          <label className="resume-confirm">
            <input type="checkbox" checked={acceptedIds.includes(choice.id)} disabled={locked || Boolean(busy)}
              onChange={event => toggle(choice.id, event.target.checked)} />
            Aceitar alteração em {choice.section}
          </label>
          <ChangeDetails change={choice} />
          <p>Requisitos atendidos · {choice.requirements.join(" · ")}</p>
        </li>)}</ul> : <p>O preview mantém o conteúdo da base. Nenhuma alteração foi validada para esta vaga.</p>}
        {!locked && <button className="button" type="button" disabled={Boolean(busy) || clean} onClick={() => void mutate("review")}>
          {busy === "review" ? "Salvando…" : "Salvar revisão e gerar preview"}
        </button>}
        {feedback && <p role="alert">{feedback}</p>}
      </section>
      {requirements.some(item => item.state === "gap") && <details className="resume-section">
        <summary>Lacunas da vaga</summary>
        <ul>{requirements.filter(item => item.state === "gap").map(item => <li key={item.id}>{item.quote}</li>)}</ul>
      </details>}
      {review && document && <section className="resume-section" aria-labelledby="preview-heading">
        <h2 id="preview-heading">Preview do currículo · revisão {review.number}</h2>
        {!clean && <p role="status">Salve a seleção atual para atualizar o preview.</p>}
        <div className="review-preview" lang={document.language}>
          <h3>{document.name}</h3>
          {document.email && <p>{document.email}</p>}
          {document.sections.map(section => (
            <section key={section.title}>
              <h4>{section.title}</h4>
              <p className="resume-history">{section.lines.join("\n")}</p>
            </section>
          ))}
        </div>
        {version ? <div id="geracao">
          <p role="status">Versão {version.number} aprovada. {rendering ? "Gerando os arquivos…" :
            version.status === "ready" ? "PDF e Word prontos para download." :
              version.status === "rendering" ? "Geração em andamento." :
                version.status === "failed" ? "A geração falhou. Você pode tentar novamente." : "PDF e Word aguardam geração."}</p>
          {version.status === "ready" ? <p>
            <a className="button" href={`/api/versions/${version.id}/download/pdf`}>Baixar PDF</a>
            {" "}<a className="button" href={`/api/versions/${version.id}/download/docx`}>Baixar Word</a>
          </p> : <button className="button" type="button" disabled={rendering} onClick={() => void prepareFiles(version)}>
            {version.status === "rendering" ? "Verificar geração" : version.status === "failed" ? "Tentar novamente" : "Gerar PDF e Word"}
          </button>}
          {renderError && <p role="alert">{renderError}</p>}
        </div> : !stale && (
          <button className="button" type="button" disabled={!clean || Boolean(busy)} onClick={() => void mutate("approve")}>
            {busy === "approve" ? "Aprovando…" : "Aprovar esta revisão"}
          </button>
        )}
      </section>}
    </>
  );
}
