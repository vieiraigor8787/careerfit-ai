import { resumeLine } from "./resume-layout";
import { blankResume, resumeModelFields, storedResumeFields, type ResumeContent } from "./resume";

export const entrySections = ["experience", "projects", "education"] as const;
export type EntrySection = typeof entrySections[number];
export type ResumeEntry = { label: string; detail: string; notes: string };

export const emptyEntry = (): ResumeEntry => ({ label: "", detail: "", notes: "" });

export function readResumeEntries(text: string, section?: EntrySection): ResumeEntry[] {
  if (!text.trim()) return [emptyEntry()];
  const entries: ResumeEntry[] = [];
  let current = emptyEntry();
  function flush() {
    if (Object.values(current).some(Boolean)) entries.push(current);
    current = emptyEntry();
  }
  const canonical = text.split("\n").some(line => /^(?:## |> )/u.test(line));
  for (const line of text.split("\n")) {
    if (line.startsWith("## ")) {
      flush();
      current.label = line.slice(3);
    } else if (line.startsWith("> ") && !current.detail && !current.notes) {
      current.detail = line.slice(2);
    } else if (!canonical && section === "experience" && current.label && !current.notes && !current.detail &&
      /\b(?:19|20)\d{2}\b/u.test(line) && /[|–—-]|\batual\b/iu.test(line)) {
      current.detail = line.trim();
    } else if (!canonical && section === "experience" && (resumeLine(section, line).kind === "heading" ||
      /^[^|]{2,100}\|\s*(?:cargo|[\p{L}][^.!?]{2,100})$/u.test(line) && !/\d{4}/u.test(line))) {
      flush();
      current.label = line.trim();
    } else {
      current.notes = current.notes ? current.notes + "\n" + line : line;
    }
  }
  flush();
  return entries.length ? entries : [emptyEntry()];
}

export function writeResumeEntries(entries: ResumeEntry[]): string {
  return entries.map(({ label, detail, notes }) => [
    label.trim() ? "## " + label.trim() : "",
    detail.trim() ? "> " + detail.trim() : "",
    notes.trim(),
  ].filter(Boolean).join("\n")).filter(Boolean).join("\n\n");
}

function normalized(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase().replace(/:$/u, "");
}

const importContacts = { cidade: "city", "cidade e uf": "city", telefone: "phone", celular: "phone",
  linkedin: "linkedin", github: "github", portfolio: "portfolio" } as const;

const importedSections = {
  resumo: "summary", "resumo profissional": "summary", "professional summary": "summary", summary: "summary",
  competencias: "skills", "competencias tecnicas": "skills", skills: "skills", "technical skills": "skills",
  experiencia: "experience", "experiencia profissional": "experience", experience: "experience", "professional experience": "experience",
  projetos: "projects", "projetos relevantes": "projects", projects: "projects", "relevant projects": "projects",
  formacao: "education", "formacao academica": "education", education: "education",
  idiomas: "languages", languages: "languages", certificacoes: "certifications", certifications: "certifications",
  "idiomas e certificacoes": "languages", "languages and certifications": "languages",
  "informacoes adicionais": "other", "additional information": "other",
} as const;

export function suggestImportedResume(text: string): ResumeContent {
  const result = blankResume();
  let section: typeof importedSections[keyof typeof importedSections] | undefined;
  const header: string[] = [];
  for (const line of text.split(/\r?\n/u)) {
    const key = normalized(line);
    if (Object.hasOwn(importedSections, key)) {
      section = importedSections[key as keyof typeof importedSections];
      continue;
    }
    if (section) result[section] = [result[section], line].filter(Boolean).join("\n");
    else if (line.trim()) header.push(line.trim());
  }
  if (!section) return { ...result, other: text };
  const [name, ...details] = header;
  if (name && name.length <= 160 && !/[@\d<>]/u.test(name) && name.split(/\s+/u).length >= 2) result.name = name;
  else if (name) details.unshift(name);
  for (const line of details) {
    const normalizedLine = normalized(line);
    const containsContacts = /@|https?:\/\/|(?:telefone|celular|linkedin|github|portf[oó]lio)\s*:/iu.test(line);
    if (!result.professionalTitle && !containsContacts && !result.other && line.length <= 180 &&
      /desenvolv|engenheir|analist|designer|developer|engineer|manager|especialista|consultor|coordenador/u.test(normalizedLine)) {
      result.professionalTitle = line;
      continue;
    }
    const parts = containsContacts ? line.split(/\s*\|\s*/u) : [line];
    for (const text of parts) {
      const labeled = text.match(/^(cidade(?:\s+e\s+uf)?|telefone|celular|linkedin|github|portf[oó]lio)\s*:\s*(.+)$/iu);
      const label = labeled ? normalized(labeled[1]) : "";
      const field = importContacts[label as keyof typeof importContacts];
      if (labeled && field && !result[field]) result[field] = labeled[2];
      else if (!result.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/u.test(text)) result.email = text;
      else if (!result.phone && /^\+?[\d()\s.-]{8,25}$/u.test(text) && /\d{4}$/u.test(text)) result.phone = text;
      else if (!result.city && /,\s*[A-Z]{2}$/u.test(text)) result.city = text;
      else result.other = [result.other, text].filter(Boolean).join("\n");
    }
  }
  return result;
}

export function mergeResumeImport(current: ResumeContent, imported: ResumeContent): ResumeContent {
  const combined = { ...current };
  const fields = ["name", "email", "summary", "experience", "education", "skills",
    ...resumeModelFields.map(({ key }) => key)] as const;
  const extra: string[] = [];
  for (const field of fields) {
    const value = imported[field]?.trim();
    if (!value) continue;
    if (!combined[field]?.trim()) combined[field] = value;
    else if (combined[field]?.trim() !== value) {
      const label = storedResumeFields.find(item => item.key === field)?.label;
      const personal = ["name", "email", "professionalTitle", "city", "phone", "linkedin", "github", "portfolio"].some(key => key === field);
      extra.push(personal ? label + ": " + value : [label, value].join("\n"));
    }
  }
  combined.other = [...new Set([current.other, imported.other, ...extra].map(text => text.trim()).filter(Boolean))].join("\n\n");
  return combined;
}

export function editableResume(content: ResumeContent): ResumeContent {
  if (content.modelVersion || !content.other || !content.name) return content;
  const imported = suggestImportedResume(content.other);
  if (!imported.name || normalized(imported.name) !== normalized(content.name)) return content;
  return mergeResumeImport({ ...content, other: "" }, imported);
}
