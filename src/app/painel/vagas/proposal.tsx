"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { isRevisionId } from "../../../domain/resume";
import type { ProposalLanguage, ProposalPreview } from "../../../domain/proposal";
import { ChangeDetails } from "./change-details";

const messages: Record<string, string> = {
  unconfigured: "Confira a configuração do provedor e a chave do servidor Supabase.",
  unavailable: "Confirme a vaga e o currículo base para gerar uma proposta.",
  conflict: "A vaga ou o currículo base mudou. Recarregue a página para usar as versões ativas.",
  limited: "Você atingiu o limite diário de 10 propostas.",
  too_long: "A descrição tem mais de 20 mil caracteres. Confirme uma versão mais curta da vaga.",
  no_facts: "Adicione experiências ou competências à revisão do currículo base.",
  no_description: "Confirme uma descrição que contenha os requisitos da vaga.",
  input_budget: "Os trechos da vaga e da base excedem o limite de envio. Confirme versões mais curtas.",
  consent_required: "Confirme o envio dos trechos ao OpenRouter para gerar a proposta.",
  invalid_output: "A resposta do provedor não passou na validação. Tente gerar novamente.",
  generation_failed: "O provedor não conseguiu gerar a adaptação. Tente novamente em instantes.",
};

export function ProposalPanel({ jobId, snapshotId, baseRevisionId, external }: {
  jobId: string; snapshotId: string; baseRevisionId: string; external: boolean;
}) {
  const key = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<ProposalPreview | null>(null);
  const [proposalId, setProposalId] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [language, setLanguage] = useState<ProposalLanguage>("pt-BR");

  async function generate() {
    setBusy(true);
    setPending(false);
    setError("");
    key.current ??= crypto.randomUUID();
    try {
      const response = await fetch(`/api/jobs/${jobId}/proposals`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshotId, baseRevisionId, idempotencyKey: key.current, language, externalConsent: consent }),
      });
      const result = await response.json();
      if (response.status === 202) {
        setPending(true);
      } else if (response.ok && result.status === "ready" && isRevisionId(result.proposalId)) {
        setPreview(result.preview);
        setProposalId(result.proposalId);
      } else {
        if (["expired", "invalid_output", "generation_failed"].includes(result.status)) key.current = null;
        setError(messages[result.status] ?? "Não foi possível gerar a proposta. Tente novamente.");
      }
    } catch {
      setError("Não foi possível consultar a proposta. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  function startAgain() {
    key.current = null;
    setPreview(null);
    setProposalId(null);
    setConsent(false);
  }

  return (
    <section className="resume-section" aria-labelledby="proposal-heading">
      <h2 id="proposal-heading">Adaptação do currículo</h2>
      {!external && <p>Modo local. Usa regras de correspondência entre a vaga e os trechos da base.</p>}
      {!preview && <>
        <label className="resume-field" htmlFor="document-language">Idioma do documento
          <select id="document-language" value={language} disabled={busy || pending} aria-describedby="document-language-help"
            onChange={event => {
              key.current = null;
              setError("");
              setLanguage(event.target.value === "en" ? "en" : "pt-BR");
            }}>
            <option value="pt-BR">Português (Brasil)</option>
            <option value="en">Inglês</option>
          </select>
        </label>
        <p id="document-language-help">Use a base confirmada no idioma escolhido. Os textos da base mantêm o idioma de origem.</p>
      </>}
      {external && !preview && <label className="resume-confirm">
        <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} disabled={busy} />
        Autorizo o envio ao OpenRouter dos trechos profissionais do currículo e da descrição da vaga.
      </label>}
      {!preview && <button className="button" type="button" onClick={generate} disabled={busy || (external && !consent)}>
        {busy ? "Gerando…" : pending ? "Consultar proposta" : "Gerar adaptação para esta vaga"}
      </button>}
      {error && <p role="alert">{error}</p>}
      {pending && <p role="status">Proposta em andamento.</p>}
      {preview && (
        <>
          <h3>Alterações sugeridas</h3>
          {preview.changes.length ? <ul className="review-choices">{preview.changes.map(change => <li key={change.id}>
            <h4>{change.section}</h4>
            <ChangeDetails change={change} />
          </li>)}</ul> : <p>Nenhuma alteração sustentada pela base. Confira os requisitos e as lacunas.</p>}
          <details>
            <summary>Requisitos, evidências e lacunas</summary>
            <ul>{preview.requirements.map(requirement => <li key={requirement.id}>
            <p><strong>{requirement.state === "gap" ? "Lacuna" : "Evidência na base"}</strong> · {requirement.quote}
              {requirement.priority === "required" && " · obrigatório"}
              {requirement.priority === "preferred" && " · desejável"}
            </p>
            {requirement.evidence.map((text, index) => <blockquote key={index}>{text}</blockquote>)}
            {requirement.relatedEvidence?.length ? <>
              <p>Experiência relacionada</p>
              {requirement.relatedEvidence.map((text, index) => <blockquote key={index}>{text}</blockquote>)}
            </> : null}
            </li>)}</ul>
          </details>
          {proposalId && <Link className="button" href={`/painel/vagas/propostas/${proposalId}`}>
            {preview.changes.length ? "Revisar proposta" : "Revisar currículo sem alterações"}
          </Link>}
          <p><button type="button" onClick={startAgain}>Gerar outra proposta</button></p>
        </>
      )}
    </section>
  );
}
