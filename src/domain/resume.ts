export const resumeFields = [
  { key: "name", label: "Nome completo", max: 160 },
  { key: "email", label: "E-mail de contato", max: 254 },
  { key: "summary", label: "Resumo", max: 30000 },
  { key: "experience", label: "Experiência profissional", max: 30000 },
  { key: "education", label: "Formação e cursos", max: 30000 },
  { key: "skills", label: "Competências", max: 30000 },
  { key: "other", label: "Texto do currículo", max: 30000 },
] as const;

type ResumeField = (typeof resumeFields)[number]["key"];
export type ResumeContent = Record<ResumeField, string>;
export const maxResumeCharacters = 30000;
export const maxResumeFileBytes = 5 * 1024 * 1024;

export const resumeMediaTypes = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;

export function parseResumeContent(input: unknown): ResumeContent | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;

  const result = {} as ResumeContent;
  const record = input as Record<string, unknown>;
  for (const { key, max } of resumeFields) {
    const value = record[key];
    if (typeof value !== "string" || value.length > max || value.includes("\0")) return null;
    result[key] = value.replace(/\r\n?/g, "\n").trim();
  }

  if (!result.name || Array.from(result.name).some(character => character.charCodeAt(0) < 32 || character === "\u007f")) {
    return null;
  }
  if (result.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(result.email)) return null;
  const description = [
    result.summary, result.experience, result.education, result.skills, result.other,
  ].join("").trim();
  if (!description || description.length > maxResumeCharacters) return null;

  return result;
}

export function blankResume(): ResumeContent {
  return { name: "", email: "", summary: "", experience: "", education: "", skills: "", other: "" };
}

export function isRevisionId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}
