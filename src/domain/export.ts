import { resumeBlocks, type ResumeBlock, type ResumeSection } from "./resume-layout";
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
  projects: "Relevant projects", languages: "Languages", certifications: "Certifications",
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
  const model = content.modelVersion === 1;
  const formatted = model || proposalVersion === externalProposalSchemaVersion;
  const contact: string[] = [];
  const sections: { title: string; lines: string[]; blocks?: ResumeBlock[]; key?: ResumeSection }[] = [];
  const order: ResumeSection[] = model
    ? ["summary", "skills", "experience", "projects", "education", "languages", "other"]
    : ["summary", "experience", "education", "skills", "other"];
  const modelLabels = headings === englishSections
    ? { summary: "Professional summary", skills: "Technical skills", experience: "Professional experience", education: "Education", languages: "Languages and certifications" }
    : { summary: "Resumo profissional", skills: "Competências técnicas", experience: "Experiência profissional", education: "Formação acadêmica", languages: "Idiomas e certificações" };
  for (const key of order) {
    const value = model && key === "languages" ? [content.languages, content.certifications].filter(Boolean).join("\n") : content[key];
    if (!value) continue;
    const lines = value.split("\n").filter(line => {
      if (!formatted || key !== "other" || !/^\s*(?:telefone|celular|whatsapp|phone|cidade|city|localiza[çc][ãa]o|location|linkedin|nacionalidade|nationality|idade|age)\s*:\s*\S/iu.test(line)) return true;
      if (!contact.includes(line.trim())) contact.push(line.trim());
      return false;
    });
    if (!lines.some(line => line.trim())) continue;
    const title = formatted && key === "other" && headings === proposalSections ? "Informações adicionais" : headings[key];
    const label = model && key in modelLabels ? modelLabels[key as keyof typeof modelLabels] : title;
    sections.push({ title: model ? label.toLocaleUpperCase(language) : label, lines,
      ...(formatted ? { blocks: resumeBlocks(key, lines, model) } : {}), ...(model ? { key } : {}) });
  }
  const professionalTitle = model ? content.professionalTitle ?? "" : "";
  const links = [[ "LinkedIn", content.linkedin ], [ "GitHub", content.github ],
    [ language === "en" ? "Portfolio" : "Portfólio", content.portfolio ]]
      .flatMap(([label, url]) => url ? [label + ": " + url] : []);
  const contactRows = model ? [[content.city, content.phone, content.email].filter(Boolean).join("  |  "),
    links.join("  |  "), ...contact.filter(line => ![content.city, content.phone, content.linkedin].some(value => value && line.endsWith(value)))].filter(Boolean)
    : [content.email, ...contact].filter(Boolean);
  return { name: content.name, email: content.email, professionalTitle, language, formatted, model, contact, contactRows, sections };
}

export type ResumeDocument = NonNullable<ReturnType<typeof resumeDocument>>;
