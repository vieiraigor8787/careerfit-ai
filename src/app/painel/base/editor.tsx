"use client";

import { useActionState, useRef, useState } from "react";
import {
  maxResumeFileBytes, resumeFields, resumeMediaTypes, type ResumeContent,
} from "../../../domain/resume";
import { confirmBase } from "./actions";
import { ChatExamples } from "./chat-examples";

const messages: Record<string, string> = {
  invalid: "Selecione um PDF ou DOCX válido ou cole o texto abaixo.",
  too_large: "O limite por arquivo é de 5 MiB. Você também pode colar o texto.",
  manual_required: "Não encontrei texto legível. Se o PDF for escaneado ou protegido, cole o texto abaixo.",
  unauthorized: "Sua sessão expirou. Entre novamente para importar o arquivo.",
};

export function ResumeEditor({ initial, initialExamples, active, back }: {
  initial: ResumeContent; initialExamples: string; active: string; back: string;
}) {
  const [content, setContent] = useState(initial);
  const [examples, setExamples] = useState(initialExamples);
  const [actionMessage, action, saving] = useActionState(confirmBase, null);
  const [importError, setImportError] = useState("");
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  async function importSelected() {
    const file = fileInput.current?.files?.[0];
    setImportError("");
    setImported("");
    if (!file || !/\.(pdf|docx)$/i.test(file.name)) return setImportError(messages.invalid);
    if (file.size > maxResumeFileBytes) return setImportError(messages.too_large);
    const contentType = /\.pdf$/i.test(file.name) ? resumeMediaTypes.pdf : resumeMediaTypes.docx;

    setImporting(true);
    try {
      const response = await fetch("/api/base/import", {
        method: "POST", headers: { "Content-Type": contentType }, body: file, cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok || typeof result.text !== "string") {
        return setImportError(messages[result.status] ?? messages.manual_required);
      }
      setImported(result.text);
    } catch {
      setImportError("A importação falhou. Tente novamente ou cole o texto.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <>
      <section className="resume-section" aria-labelledby="import-title">
        <h2 id="import-title">Importar arquivo</h2>
        <label htmlFor="resume-file">PDF textual ou DOCX até 5 MiB</label>
        <input id="resume-file" type="file" accept=".pdf,.docx" ref={fileInput} />
        <button type="button" className="button" disabled={importing} onClick={importSelected}>
          {importing ? "Extraindo…" : "Extrair texto"}
        </button>
        {importError && <p role="alert">{importError}</p>}
        {imported && (
          <div className="resume-import">
            <p role="status">Texto extraído. Revise antes de substituir o campo de texto do currículo.</p>
            <label htmlFor="extracted-text">Prévia da extração</label>
            <textarea id="extracted-text" rows={6} value={imported} readOnly />
            <button type="button" className="button" onClick={() => {
              setContent(previous => ({ ...previous, other: imported }));
              setReviewed(false);
              setImported("");
            }}>Usar texto importado</button>
          </div>
        )}
      </section>
      <form action={action} className="resume-form" aria-label="Confirmar currículo base">
        <input type="hidden" name="active" value={active} />
        <input type="hidden" name="back" value={back} />
        <fieldset disabled={saving}>
          <legend>Revise seu currículo</legend>
          <p>Cole ou edite o texto e preencha os campos que quiser organizar por seção.</p>
          {resumeFields.map(({ key, label, max }) => (
            <div className="resume-field" key={key}>
              <label htmlFor={key}>{label}</label>
              {key === "name" || key === "email" ? (
                <input
                  id={key} name={key} type={key === "email" ? "email" : "text"} maxLength={max}
                  value={content[key]} required={key === "name"}
                  onChange={event => {
                    setReviewed(false);
                    setContent(previous => ({ ...previous, [key]: event.target.value }));
                  }}
                />
              ) : (
                <textarea
                  id={key} name={key} rows={key === "other" ? 9 : 3} maxLength={max}
                  value={content[key]} onChange={event => {
                    setReviewed(false);
                    setContent(previous => ({ ...previous, [key]: event.target.value }));
                  }}
                />
              )}
            </div>
          ))}
          <ChatExamples value={examples} onChange={value => { setReviewed(false); setExamples(value); }} />
          <label className="resume-confirm">
            <input name="confirmed" type="checkbox" value="yes" checked={reviewed}
              onChange={event => setReviewed(event.target.checked)} required />
            Revisei o conteúdo e confirmo que ele está correto.
          </label>
          {actionMessage && <p role="alert">{actionMessage}</p>}
          <button className="button" type="submit">{saving ? "Salvando…" : back ? "Salvar base e voltar à vaga" : "Salvar meu currículo base"}</button>
        </fieldset>
      </form>
    </>
  );
}
