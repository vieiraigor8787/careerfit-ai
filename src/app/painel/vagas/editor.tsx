"use client";

import { useActionState, useRef, useState } from "react";
import { jobLimits, type JobContent } from "../../../domain/job";
import { confirmJob } from "./actions";

export function JobEditor({ job, active, initial, initialSource, importedSource }: {
  job: string; active: string; initial: JobContent; initialSource: string; importedSource: string;
}) {
  const [content, setContent] = useState(initial);
  const [source, setSource] = useState(initialSource);
  const [imported, setImported] = useState(importedSource);
  const [confirmed, setConfirmed] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, action, submitting] = useActionState(confirmJob, null);
  const description = useRef<HTMLTextAreaElement>(null);

  function edit(field: keyof JobContent, value: string) {
    setContent(previous => ({ ...previous, [field]: value }));
    setConfirmed(false);
  }

  async function importFromUrl() {
    setBusy(true);
    setFeedback("");
    try {
      const response = await fetch("/api/jobs/import", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: source }),
      });
      const result = await response.json();
      if (response.ok && result.status === "ok") {
        setContent(result.content);
        setSource(result.sourceUrl);
        setImported(result.sourceUrl);
        setConfirmed(false);
        setFeedback("Descrição preenchida. Revise o texto antes de confirmar.");
      } else {
        setFeedback(result.status === "limited" ? "Limite de leituras atingido. Cole a descrição ou tente em um minuto."
          : result.status === "unsupported" ? "A leitura aceita o portal da cvortex na Sólides. Cole a descrição desta vaga."
            : "A leitura pelo link está indisponível. Cole a descrição da vaga abaixo.");
      }
    } catch {
      setFeedback("A leitura pelo link está indisponível. Cole a descrição da vaga abaixo.");
    } finally {
      setBusy(false);
      requestAnimationFrame(() => description.current?.focus());
    }
  }

  return (
    <form className="resume-form" action={action}>
      <input type="hidden" name="job" value={job} />
      <input type="hidden" name="active" value={active} />
      <input type="hidden" name="importedSource" value={imported} />
      <fieldset disabled={submitting || busy}>
        <label className="resume-field">
          Link da vaga (opcional)
          <input name="source" type="text" inputMode="url" maxLength={jobLimits.url} value={source}
            onChange={event => { setSource(event.target.value); setImported(""); setConfirmed(false); }} />
        </label>
        <button className="button" type="button" disabled={!source.trim()} onClick={importFromUrl}>
          {busy ? "Lendo vaga…" : "Preencher pelo link"}
        </button>
        {feedback && <p role="status">{feedback}</p>}
        <label className="resume-field">
          Título da vaga
          <input name="title" required maxLength={jobLimits.title} value={content.title}
            onChange={event => edit("title", event.target.value)} />
        </label>
        <label className="resume-field">
          Empresa (opcional)
          <input name="company" maxLength={jobLimits.company} value={content.company}
            onChange={event => edit("company", event.target.value)} />
        </label>
        <label className="resume-field">
          Descrição da vaga
          <textarea ref={description} name="description" rows={12} required maxLength={jobLimits.description}
            value={content.description} onChange={event => edit("description", event.target.value)} />
        </label>
        <label className="resume-confirm">
          <input type="checkbox" name="confirmed" value="yes" required checked={confirmed}
            onChange={event => setConfirmed(event.target.checked)} />
          Conferi o título e a descrição desta versão.
        </label>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <button className="button" disabled={submitting || busy} type="submit">
        {submitting ? "Salvando…" : "Confirmar descrição"}
      </button>
    </form>
  );
}
