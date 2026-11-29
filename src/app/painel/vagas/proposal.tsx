"use client";

import { useRef, useState } from "react";
import type { ProposalPreview } from "../../../domain/proposal";

const messages: Record<string, string> = {
  unconfigured: "Configure o modo sintético e a chave do servidor Supabase para gerar a proposta.",
  unavailable: "Confirme a vaga e o currículo base para gerar uma proposta.",
  conflict: "A vaga ou o currículo base mudou. Recarregue a página para usar as versões ativas.",
  limited: "Você atingiu o limite diário de 10 propostas de teste.",
  too_long: "A descrição tem mais de 20 mil caracteres. Confirme uma versão mais curta da vaga.",
  no_facts: "Adicione experiências ou competências à revisão do currículo base.",
  invalid_output: "A proposta não passou na validação. Confira se a descrição contém requisitos em linhas separadas.",
};

export function ProposalPanel({ jobId, snapshotId, baseRevisionId }: {
  jobId: string; snapshotId: string; baseRevisionId: string;
}) {
  const key = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<ProposalPreview | null>(null);

  async function generate() {
    setBusy(true);
    setPending(false);
    setError("");
    key.current ??= crypto.randomUUID();
    try {
      const response = await fetch(`/api/jobs/${jobId}/proposals`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshotId, baseRevisionId, idempotencyKey: key.current, language: "pt-BR" }),
      });
      const result = await response.json();
      if (response.status === 202) {
        setPending(true);
      } else if (response.ok && result.status === "ready") {
        setPreview(result.preview);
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
      <h2 id="proposal-heading">Proposta de teste</h2>
      {!preview && <button className="button" type="button" onClick={generate} disabled={busy}>
        {busy ? "Gerando…" : pending ? "Consultar proposta" : "Gerar proposta de teste"}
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
          </li>)}</ul>
          <h3>Alterações sugeridas</h3>
          {preview.changes.length ? <ul>{preview.changes.map(change => <li key={change.id}>
            <p>{change.section} · mover trecho da posição {change.before} para {change.after} entre os trechos analisados</p>
            <blockquote>{change.text}</blockquote>
          </li>)}</ul> : <p>Nenhuma mudança de ordem sugerida.</p>}
        </>
      )}
    </section>
  );
}
