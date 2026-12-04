"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { isRevisionId } from "../../../domain/resume";
import type { ProposalLanguage } from "../../../domain/proposal";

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
  translation_unavailable: "A tradução está indisponível neste ambiente. Para gerar em inglês aqui, confirme uma base já escrita em inglês.",
  generation_failed: "O provedor não conseguiu gerar a adaptação. Tente novamente em instantes.",
};

export function ProposalPanel({ jobId, snapshotId, baseRevisionId, external, initialLanguage }: {
  jobId: string; snapshotId: string; baseRevisionId: string; external: boolean; initialLanguage: ProposalLanguage;
}) {
  const router = useRouter();
  const key = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [consent, setConsent] = useState(false);
  const [language, setLanguage] = useState<ProposalLanguage>(initialLanguage);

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
      } else if (response.ok && result.status === "ready" && isRevisionId(result.proposalId) && result.language === language) {
        key.current = null;
        router.push("/painel/vagas/propostas/" + result.proposalId);
      } else {
        if (["ready", "expired", "invalid_output", "generation_failed"].includes(result.status)) key.current = null;
        setError(messages[result.status] ?? "Não foi possível gerar a proposta. Tente novamente.");
      }
    } catch {
      setError("Não foi possível consultar a proposta. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="resume-section flow-card" aria-labelledby="proposal-heading">
      <h2 id="proposal-heading">Seu currículo para esta vaga</h2>
      <p>Vamos destacar as experiências que respondem ao anúncio. Você confere o currículo antes de gerar os arquivos.</p>
      <label className="resume-field">
        Idioma do currículo
        <select value={language} disabled={busy || pending} onChange={event => {
          key.current = null;
          setError("");
          setLanguage(event.target.value === "en" ? "en" : "pt-BR");
        }}>
          <option value="pt-BR">Português (Brasil)</option>
          <option value="en">Inglês</option>
        </select>
      </label>
      {external && <label className="resume-confirm">
        <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} disabled={busy || pending} />
        Autorizo o envio ao OpenRouter dos trechos profissionais do currículo e da descrição da vaga.
      </label>}
      <button className="button" type="button" onClick={generate} disabled={busy || (external && !consent)}>
        {busy ? "Preparando seu currículo…" : pending ? "Consultar rascunho" : language === "en" ? "Adaptar em inglês" : "Adaptar em português"}
      </button>
      {error && <p role="alert">{error}</p>}
      {pending && <p role="status">Seu rascunho ainda está sendo preparado.</p>}
    </section>
  );
}
