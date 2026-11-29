import { proposalSections } from "./proposal";
import { reviewTemplateVersion } from "./review";
import { resumeMediaTypes, type ResumeContent } from "./resume";

export type ResumeFormat = keyof typeof resumeMediaTypes;
export function isResumeFormat(value: string): value is ResumeFormat {
  return value === "pdf" || value === "docx";
}

export const resumeVersionBucket = "resume-versions";

export function resumeDocument(content: ResumeContent, template: string, language: string) {
  if (template !== reviewTemplateVersion || (language !== "pt-BR" && language !== "en")) return null;
  const sections = (Object.keys(proposalSections) as (keyof typeof proposalSections)[])
    .filter(key => content[key])
    .map(key => ({ title: proposalSections[key], lines: content[key].split("\n") }));
  return { name: content.name, email: content.email, language, sections };
}

export type ResumeDocument = NonNullable<ReturnType<typeof resumeDocument>>;
