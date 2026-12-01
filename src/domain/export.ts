import { resumeBlocks, type ResumeBlock } from "./resume-layout";
import { externalProposalSchemaVersion, proposalSections, type ProposalLanguage } from "./proposal";
import { resumeMediaTypes, type ResumeContent } from "./resume";

export type ResumeFormat = keyof typeof resumeMediaTypes;
export function isResumeFormat(value: string): value is ResumeFormat {
  return value === "pdf" || value === "docx";
}

export const resumeVersionBucket = "resume-versions";
const templates = { "pt-BR": "ats-standard-v1", en: "ats-standard-en-v1" } as const;
const englishSections: Record<keyof typeof proposalSections, string> = {
  summary: "Summary", experience: "Experience", education: "Education", skills: "Skills", other: "Additional Information",
};

export function reviewTemplateForLanguage(language: ProposalLanguage) {
  return templates[language];
}

export function isResumeTemplate(value: unknown): value is (typeof templates)[ProposalLanguage] {
  return value === templates["pt-BR"] || value === templates.en;
}

export function resumeHistoryCursor(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9]\d{0,9}$/.test(value)) return null;
  const number = Number(value);
  return number <= 2147483647 ? number : null;
}

export function resumeDocument(content: ResumeContent, template: string, language: string, proposalVersion?: number) {
  if (!isResumeTemplate(template) || (language !== "pt-BR" && language !== "en") ||
    (template === templates.en && language !== "en")) return null;
  const headings = template === templates.en ? englishSections : proposalSections;
  const formatted = proposalVersion === externalProposalSchemaVersion;
  const contact: string[] = [];
  const sections: { title: string; lines: string[]; blocks?: ResumeBlock[] }[] = [];
  for (const key of Object.keys(proposalSections) as (keyof typeof proposalSections)[]) {
    if (!content[key]) continue;
    const lines = content[key].split("\n").filter(line => {
      if (!formatted || key !== "other" || !/^\s*(?:telefone|celular|whatsapp|phone|cidade|city|localiza[çc][ãa]o|location|linkedin|nacionalidade|nationality|idade|age)\s*:\s*\S/iu.test(line)) return true;
      if (!contact.includes(line.trim())) contact.push(line.trim());
      return false;
    });
    if (!lines.some(line => line.trim())) continue;
    const title = formatted && key === "other" && headings === proposalSections ? "Informações adicionais" : headings[key];
    sections.push({ title, lines, ...(formatted ? { blocks: resumeBlocks(key, lines) } : {}) });
  }
  return { name: content.name, email: content.email, language, formatted, contact, sections };
}

export type ResumeDocument = NonNullable<ReturnType<typeof resumeDocument>>;
