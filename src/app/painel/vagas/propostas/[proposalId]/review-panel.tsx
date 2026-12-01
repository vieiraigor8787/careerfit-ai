"use client";

import { useRef, useState } from "react";
import { resumeDocument, reviewTemplateForLanguage } from "../../../../../domain/export";
import { externalProposalSchemaVersion, type ProposalInput, type ProposalOutput, type ProposalPreview } from "../../../../../domain/proposal";
import { resumeFields, type ResumeContent } from "../../../../../domain/resume";
import { consolidateReview, type ApprovedVersion, type SavedReview } from "../../../../../domain/review";
import { ChangeDetails } from "../../change-details";
import { RequirementDetails } from "../../requirement-details";

type Choice = ProposalPreview["changes"][number] & { requirements: string[] };

export function ReviewPanel({ proposalId, choices, requirements, base, input, output, initial, initialVersion, stale, synthetic }: {
  proposalId: string;
  choices: Choice[];
  requirements: ProposalPreview["requirements"];
  base: ResumeContent;
  input: ProposalInput;
  output: ProposalOutput;
  initial: SavedReview | null;
  initialVersion: ApprovedVersion | null;
  stale: boolean;
  synthetic: boolean;
}) {
  const [acceptedIds, setAcceptedIds] = useState(initial?.acceptedIds ?? choices.filter(choice => !("importedAddition" in choice)).map(choice => choice.id));
  const [review, setReview] = useState(initial);
  const [version, setVersion] = useState(initialVersion);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState("");
  const approval = useRef<{ reviewId: string; key: string } | null>(null);

  const locked = stale || Boolean(version);
  const content = locked && review ? review.content : consolidateReview(base, input, output, acceptedIds)?.content;
  const template = review?.templateVersion ?? reviewTemplateForLanguage(input.language);
  const document = content && resumeDocument(content, template, input.language, output.schemaVersion);

  async function prepareFiles(target: ApprovedVersion) {
    setRendering(true);
    setRenderError("");
    try {
      const response = await fetch("/api/versions/" + target.id + "/render", { method: "POST" });
      const result = await response.json();
      if (response.ok && result.status === "ok" && result.version) setVersion(result.version);
      else setRenderError("Não foi possível preparar os arquivos. Tente novamente.");
    } catch {
      setRenderError("Não foi possível consultar a geração. Tente novamente.");
    } finally {
      setRendering(false);
    }
  }

  async function approve() {
    if (locked || busy || !content || !document) return;
    setBusy(true);
    setFeedback("");
    const post = (operation: "review" | "approve", payload: object) => fetch("/api/proposals/" + proposalId + "/" + operation, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    const conflict = "A base, a vaga ou a revisão mudou. Recarregue a página para conferir o currículo.";
    try {
      let current = review;
      if (!current || acceptedIds.length !== current.acceptedIds.length || acceptedIds.some(id => !current?.acceptedIds.includes(id))) {
        const response = await post("review", { acceptedIds, expectedReviewId: current?.id ?? null });
        const result = await response.json();
        if (!response.ok || result.status !== "saved" || !result.review) {
          setFeedback(response.status === 409 ? conflict : "Não foi possível salvar o currículo. Tente novamente.");
          return;
        }
        current = result.review as SavedReview;
        setReview(current);
      }
      if (current.templateVersion !== template || !resumeFields.every(({ key }) => current.content[key] === content[key])) {
        setFeedback("O currículo salvo foi atualizado. Confira o conteúdo e tente aprovar novamente.");
        return;
      }
      if (approval.current?.reviewId !== current.id) approval.current = { reviewId: current.id, key: crypto.randomUUID() };
      const response = await post("approve", { reviewId: current.id, reviewHash: current.hash, idempotencyKey: approval.current.key });
      const result = await response.json();
      if (!response.ok || result.status !== "approved" || !result.version) {
        setFeedback(response.status === 409 ? conflict : "Não foi possível aprovar o currículo. Tente novamente.");
        return;
      }
      setVersion(result.version);
      await prepareFiles(result.version);
    } catch {
      setFeedback("Não foi possível concluir a aprovação. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {stale && !version && <p role="alert">A base ou a descrição mudou. Volte à vaga e gere um novo rascunho.</p>}
      {document && <section className="resume-section flow-document" aria-label="Currículo que será exportado">
        <div className="review-preview" lang={document.language}>
          <h2>{document.name}</h2>
          {[document.email, ...document.contact].filter(Boolean).map((line, index) => <p className="resume-contact" key={index}>{line}</p>)}
          {document.sections.map(section => (
            <section key={section.title}>
              <h3>{section.title}</h3>
              {section.blocks ? section.blocks.map((block, index) => {
                if (block.kind === "list") return <ul className="resume-points" key={index}>{block.items.map((text, item) =>
                  <li key={item}>{text}</li>)}</ul>;
                if (block.kind === "heading") return <h4 key={index}>{block.text}</h4>;
                if (block.kind === "space") return <div className="resume-gap" key={index} aria-hidden="true" />;
                return <p key={index}>{block.text}</p>;
              }) : <p className="resume-history">{section.lines.join("\n")}</p>}
            </section>
          ))}
        </div>
      </section>}
      {output.schemaVersion === externalProposalSchemaVersion && !output.changes.some(change => change.replacement) &&
        <p role="status">Nenhuma nova redação passou pela conferência de fatos. Confira o currículo antes de aprovar.</p>}
      {choices.length > 0 && <details className="resume-section flow-secondary"
        open={choices.some(choice => "importedAddition" in choice) || undefined}>
        <summary>Ver e escolher as alterações</summary>
        <ul className="review-choices">{choices.map(choice => <li key={choice.id}>
          <label className="resume-confirm">
            <input type="checkbox" checked={acceptedIds.includes(choice.id)} disabled={locked || busy}
              onChange={event => {
                const checked = event.target.checked;
                setAcceptedIds(current => checked ? [...current, choice.id] : current.filter(id => id !== choice.id));
                setFeedback("");
              }} />
            {"exampleAddition" in choice ? "Incluir este projeto" :
              ("importedAddition" in choice ? "Incluir trecho em " : "Manter alteração em ") + choice.section}
          </label>
          <ChangeDetails change={choice} />
          <p>Requisitos relacionados · {choice.requirements.join(" · ")}</p>
        </li>)}</ul>
      </details>}
      <div className="resume-section flow-action" aria-label="Gerar arquivos">
        {version ? <>
          <p role="status">{rendering ? "Gerando o PDF e o Word…" :
            version.status === "ready" ? "Seu currículo está pronto para baixar." :
              version.status === "rendering" ? "Geração em andamento." : "O currículo foi aprovado. Gere os arquivos para baixar."}</p>
          {version.status === "ready" ? <div className="version-actions">
            <a className="button" href={"/api/versions/" + version.id + "/download/pdf"}>Baixar PDF</a>
            <a className="button" href={"/api/versions/" + version.id + "/download/docx"}>Baixar Word</a>
          </div> : <button className="button" type="button" disabled={rendering} onClick={() => void prepareFiles(version)}>
            {rendering ? "Gerando…" : version.status === "rendering" ? "Verificar geração" : "Gerar PDF e Word"}
          </button>}
          {renderError && <p role="alert">{renderError}</p>}
        </> : !stale && <>
          <button className="button" type="button" disabled={!document || busy} onClick={() => void approve()}>
            {busy ? "Preparando arquivos…" : "Aprovar e gerar PDF e Word"}
          </button>
          {feedback && <p role="alert">{feedback}</p>}
        </>}
      </div>
      <RequirementDetails requirements={requirements} synthetic={synthetic} className="resume-section flow-secondary" />
    </>
  );
}
