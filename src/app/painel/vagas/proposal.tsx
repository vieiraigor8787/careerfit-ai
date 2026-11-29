"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { isRevisionId } from "../../../domain/resume";
import type { ProposalPreview } from "../../../domain/proposal";

const messages: Record<string, string> = {
  unconfigured: "Confira a configuração do provedor e a chave do servidor Supabase.",
  unavailable: "Confirme a vaga e o currículo base para gerar uma proposta.",
  conflict: "A vaga ou o currículo base mudou. Recarregue a página para usar as versões ativas.",
  limited: "Você atingiu o limite diário de 10 propostas de teste.",
  too_long: "A descrição tem mais de 20 mil caracteres. Confirme uma versão mais curta da vaga.",
  no_facts: "Adicione experiências ou competências à revisão do currículo base.",
  no_description: "Confirme uma descrição que contenha os requisitos da vaga.",
  input_budget: "Os trechos da vaga e da base excedem o limite de envio. Confirme versões mais curtas.",
  consent_required: "Confirme o envio dos trechos ao OpenRouter para gerar a proposta.",
  invalid_output: "A proposta não passou na validação. Confira se a descrição contém requisitos em linhas separadas.",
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

  async function generate() {
    setBusy(true);
    setPending(false);
    setError("");
    key.current ??= crypto.randomUUID();
    try {
      const response = await fetch(`/api/jobs/${jobId}/proposals`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshotId, baseRevisionId, idempotencyKey: key.current, language: "pt-BR", externalConsent: consent }),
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

  return (
    <section className="resume-section" aria-labelledby="proposal-heading">
      <h2 id="proposal-heading">{external ? "Proposta de adaptação" : "Proposta de teste"}</h2>
      {external && !preview && <label className="resume-confirm">
        <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} disabled={busy} />
        Autorizo o envio ao OpenRouter dos trechos profissionais do currículo e da descrição da vaga.
      </label>}
      {!preview && <button className="button" type="button" onClick={generate} disabled={busy || (external && !consent)}>
        {busy ? "Gerando…" : pending ? "Consultar proposta" : external ? "Gerar proposta" : "Gerar proposta de teste"}
      </button>}
      {error && <p role="alert">{error}</p>}
      {pending && <p role="status">Proposta em andamento.</p>}
      {preview && (
        <>
          <h3>Requisitos e evidências</h3>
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
          <h3>Alterações sugeridas</h3>
          {preview.changes.length ? <ul>{preview.changes.map(change => <li key={change.id}>
            <p>{change.section} · mover trecho da posição {change.before} para {change.after} entre os trechos analisados</p>
            <blockquote>{change.text}</blockquote>
          </li>)}</ul> : <p>Nenhuma mudança de ordem sugerida.</p>}
          {proposalId && <Link className="button" href={`/painel/vagas/propostas/${proposalId}`}>Revisar proposta</Link>}
        </>
      )}
    </section>
  );
}
