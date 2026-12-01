"use client";

import { useActionState, useRef, useState, type ReactNode } from "react";
import { resumeDocument, reviewTemplateForLanguage } from "../../../domain/export";
import { editableResume, entrySections, emptyEntry, mergeResumeImport, readResumeEntries, suggestImportedResume, writeResumeEntries,
  type EntrySection, type ResumeEntry } from "../../../domain/resume-editor";
import { maxResumeFileBytes, resumeMediaTypes, storedResumeFields, type ResumeContent } from "../../../domain/resume";
import { confirmBase } from "./actions";
import { ChatExamples } from "./chat-examples";
import { ResumeDocumentView } from "./resume-document-view";

const sections = [
  ["identificacao", "Nome e título profissional"], ["contato", "Informações de contato"], ["resumo", "Resumo profissional"],
  ["competencias", "Competências técnicas"], ["experiencia", "Experiência profissional"], ["projetos", "Projetos relevantes"],
  ["formacao", "Formação acadêmica"], ["idiomas", "Idiomas e certificações"],
] as const;

const entryLabels = {
  experience: { singular: "experiência", title: "Empresa e cargo", detail: "Período e local", notes: "Atividades e resultados", rows: 4 },
  projects: { singular: "projeto", title: "Nome do projeto", detail: "Link do projeto", notes: "Problema, tecnologias e contribuição", rows: 3 },
  education: { singular: "formação", title: "Curso", detail: "Instituição e conclusão", notes: "Informações complementares", rows: 2 },
};

const importMessages: Record<string, string> = {
  invalid: "Selecione um PDF ou DOCX válido.",
  too_large: "O limite por arquivo é de 5 MiB.",
  manual_required: "Não encontrei texto legível no arquivo. Você pode preencher os campos manualmente.",
  unauthorized: "Sua sessão expirou. Entre novamente para importar o arquivo.",
};

type Entry = ResumeEntry & { id: number };
type DraftEntries = Record<EntrySection, Entry[]>;
function entriesFrom(content: ResumeContent, nextId: () => number): DraftEntries {
  return {
    experience: readResumeEntries(content.experience, "experience").map(entry => ({ ...entry, id: nextId() })),
    projects: readResumeEntries(content.projects ?? "").map(entry => ({ ...entry, id: nextId() })),
    education: readResumeEntries(content.education).map(entry => ({ ...entry, id: nextId() })),
  };
}

function PairedInput({ labels, value, onChange }: {
  labels: [string, string]; value: string; onChange: (value: string) => void;
}) {
  const divider = value.indexOf(" | ");
  const first = divider < 0 ? (value.startsWith("| ") ? "" : value) : value.slice(0, divider);
  const second = divider < 0 ? (value.startsWith("| ") ? value.slice(2) : "") : value.slice(divider + 3);
  const join = (left: string, right: string) => right ? left + " | " + right : left;
  return <div className="careerfit-field-grid">
    <label className="resume-field">{labels[0]}<input value={first} maxLength={160}
      onChange={event => onChange(join(event.target.value, second))} /></label>
    <label className="resume-field">{labels[1]}<input value={second} maxLength={160}
      onChange={event => onChange(join(first, event.target.value))} /></label>
  </div>;
}

function Fields({ section, entries, onChange, onAdd }: {
  section: EntrySection; entries: Entry[]; onChange: (entries: Entry[]) => void; onAdd: () => void;
}) {
  const labels = entryLabels[section];
  return <>
    {entries.map((entry, index) => {
      function update(key: keyof ResumeEntry, value: string) {
        onChange(entries.map(item => item.id === entry.id ? { ...item, [key]: value } : item));
      }
      return <fieldset className="careerfit-entry" key={entry.id}>
        <legend>{labels.singular[0].toUpperCase() + labels.singular.slice(1)} {index + 1}</legend>
        {section === "experience" ? <PairedInput labels={["Empresa", "Cargo"]} value={entry.label}
          onChange={value => update("label", value)} /> : <label className="resume-field">{labels.title}
          <input value={entry.label} maxLength={300} onChange={event => update("label", event.target.value)} />
        </label>}
        {section === "projects" ? <label className="resume-field">{labels.detail}
          <input value={entry.detail} maxLength={500} onChange={event => update("detail", event.target.value)} />
        </label> : <PairedInput labels={section === "experience" ? ["Período", "Local ou remoto"] : ["Instituição", "Ano de conclusão"]}
          value={entry.detail} onChange={value => update("detail", value)} />}
        <label className="resume-field">{labels.notes}
          <textarea rows={labels.rows} maxLength={30000} value={entry.notes} onChange={event => update("notes", event.target.value)} />
        </label>
        <button className="flow-quiet-button" type="button"
          onClick={() => onChange(entries.length === 1 ? [{ ...emptyEntry(), id: entry.id }] : entries.filter(item => item.id !== entry.id))}>
          Remover {labels.singular}
        </button>
      </fieldset>;
    })}
    <button className="flow-quiet-button" type="button" onClick={onAdd}>Adicionar {labels.singular}</button>
  </>;
}

export function ResumeEditor({ initial, initialExamples, active, back }: {
  initial: ResumeContent; initialExamples: string; active: string; back: string;
}) {
  const [content, setContent] = useState(() => editableResume(initial));
  const [entries, setEntries] = useState(() => {
    let id = 0;
    return entriesFrom(content, () => ++id);
  });
  const ids = useRef(1 + entrySections.reduce((count, section) => count + entries[section].length, 0));
  const [examples, setExamples] = useState(initialExamples);
  const [actionMessage, action, saving] = useActionState(confirmBase, null);
  const [importError, setImportError] = useState("");
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState("");
  const [importedNotice, setImportedNotice] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const draft: ResumeContent = { ...content, modelVersion: 1,
    experience: writeResumeEntries(entries.experience), projects: writeResumeEntries(entries.projects), education: writeResumeEntries(entries.education) };
  const document = resumeDocument(draft, reviewTemplateForLanguage("pt-BR"), "pt-BR");

  async function importSelected() {
    const file = fileInput.current?.files?.[0];
    setImportError("");
    setImported("");
    setImportedNotice(false);
    if (!file || !/\.(pdf|docx)$/i.test(file.name)) return setImportError(importMessages.invalid);
    if (file.size > maxResumeFileBytes) return setImportError(importMessages.too_large);
    const contentType = /\.pdf$/i.test(file.name) ? resumeMediaTypes.pdf : resumeMediaTypes.docx;
    setImporting(true);
    try {
      const response = await fetch("/api/base/import", {
        method: "POST", headers: { "Content-Type": contentType }, body: file, cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok || typeof result.text !== "string") return setImportError(importMessages[result.status] ?? importMessages.manual_required);
      setImported(result.text);
    } catch {
      setImportError("A importação falhou. Tente novamente.");
    } finally {
      setImporting(false);
    }
  }

  function useImport() {
    const merged = mergeResumeImport(draft, suggestImportedResume(imported));
    setContent(merged);
    setEntries(entriesFrom(merged, () => ids.current++));
    setReviewed(false);
    setImported("");
    setImportedNotice(true);
  }

  function field(key: keyof ResumeContent, rows?: number) {
    const settings = storedResumeFields.find(item => item.key === key);
    if (!settings) return null;
    const update = (value: string) => {
      setContent(previous => ({ ...previous, [key]: value }));
      setReviewed(false);
    };
    return <label className="resume-field" key={key}>
      {settings.label}
      {rows ? <textarea rows={rows} maxLength={settings.max} value={content[settings.key] ?? ""}
        onChange={event => update(event.target.value)} /> : <input maxLength={settings.max} value={content[settings.key] ?? ""}
        type={key === "email" ? "email" : key === "phone" ? "tel" : "text"} required={key === "name"}
        onChange={event => update(event.target.value)} />}
    </label>;
  }

  function section(index: number, children: ReactNode) {
    const [id, label] = sections[index];
    return <section className="careerfit-editor-section" id={id} aria-labelledby={id + "-titulo"}>
      <h2 id={id + "-titulo"}>{label}</h2>
      {children}
    </section>;
  }

  function entryFields(key: EntrySection) {
    function replace(value: Entry[]) {
      setEntries(previous => ({ ...previous, [key]: value }));
      setReviewed(false);
    }
    return <Fields section={key} entries={entries[key]} onChange={replace}
      onAdd={() => replace([...entries[key], { ...emptyEntry(), id: ids.current++ }])} />;
  }

  return (
    <div className="careerfit-editor">
      <nav aria-label="Seções do currículo" className="careerfit-section-nav">
        {sections.map(([id, label]) => <a key={id} href={"#" + id}>{label}</a>)}
      </nav>
      <details className="careerfit-import">
        <summary>Importar currículo existente</summary>
        <label className="resume-field">PDF textual ou DOCX até 5 MiB
          <input type="file" accept=".pdf,.docx" ref={fileInput} />
        </label>
        <button type="button" className="button" disabled={importing} onClick={importSelected}>
          {importing ? "Extraindo…" : "Extrair texto"}
        </button>
        {importError && <p role="alert">{importError}</p>}
        {imported && <>
          <label className="resume-field">Texto extraído
            <textarea rows={6} value={imported} readOnly />
          </label>
          <button type="button" className="button" onClick={useImport}>Preencher campos vazios</button>
        </>}
        {importedNotice && <p role="status">Confira os campos preenchidos. Os trechos restantes estão em Texto complementar.</p>}
      </details>
      <div className="careerfit-editor-grid">
        <form action={action} className="resume-form" aria-label="Confirmar currículo base">
          <input type="hidden" name="active" value={active} />
          <input type="hidden" name="back" value={back} />
          <input type="hidden" name="modelVersion" value="1" />
          {storedResumeFields.map(({ key }) => <input key={key} type="hidden" name={key} value={draft[key] ?? ""} />)}
          <fieldset disabled={saving}>
            {section(0, <>{field("name")}{field("professionalTitle")}</>)}
            {section(1, <div className="careerfit-field-grid">
              {field("city")}{field("phone")}{field("email")}{field("linkedin")}{field("github")}{field("portfolio")}
            </div>)}
            {section(2, field("summary", 5))}
            {section(3, <>{field("skills", 4)}<p className="careerfit-field-hint">Você pode escrever uma categoria por linha, como Front-end: React, TypeScript e CSS.</p></>)}
            {section(4, entryFields("experience"))}
            {section(5, entryFields("projects"))}
            {section(6, entryFields("education"))}
            {section(7, <>{field("languages", 3)}{field("certifications", 3)}</>)}
            <details className="careerfit-editor-section">
              <summary>Texto complementar</summary>
              {field("other", 5)}
              <ChatExamples value={examples} onChange={value => { setReviewed(false); setExamples(value); }} />
            </details>
            <label className="resume-confirm">
              <input name="confirmed" type="checkbox" value="yes" checked={reviewed}
                onChange={event => setReviewed(event.target.checked)} required />
              Revisei o conteúdo e confirmo que ele está correto.
            </label>
            {actionMessage && <p role="alert">{actionMessage}</p>}
            <button className="button" type="submit">{saving ? "Salvando…" : back ? "Salvar base e voltar à vaga" : "Salvar meu currículo base"}</button>
          </fieldset>
        </form>
        <aside className="careerfit-editor-preview" aria-label="Prévia do currículo">
          <h2>Prévia do currículo</h2>
          {document && draft.name.trim() ? <ResumeDocumentView document={document} /> : <p>Preencha seu nome para ver a prévia.</p>}
        </aside>
      </div>
    </div>
  );
}
