export const resumeFields = [
  { key: "name", label: "Nome completo", max: 160 },
  { key: "email", label: "E-mail de contato", max: 254 },
  { key: "summary", label: "Resumo", max: 30000 },
  { key: "experience", label: "Experiência profissional", max: 30000 },
  { key: "education", label: "Formação e cursos", max: 30000 },
  { key: "skills", label: "Competências", max: 30000 },
  { key: "other", label: "Texto do currículo", max: 30000 },
] as const;

export const resumeModelFields = [
  { key: "professionalTitle", label: "Título profissional", max: 180 },
  { key: "city", label: "Cidade e UF", max: 120 },
  { key: "phone", label: "Telefone", max: 60 },
  { key: "linkedin", label: "LinkedIn", max: 500 },
  { key: "github", label: "GitHub", max: 500 },
  { key: "portfolio", label: "Portfólio", max: 500 },
  { key: "projects", label: "Projetos relevantes", max: 30000 },
  { key: "languages", label: "Idiomas", max: 30000 },
  { key: "certifications", label: "Certificações", max: 30000 },
] as const;
export const storedResumeFields = [...resumeFields, ...resumeModelFields] as const;
export type ResumeModelField = (typeof resumeModelFields)[number]["key"];

type ResumeField = (typeof resumeFields)[number]["key"];
export type ResumeContent = Record<ResumeField, string> & Partial<Record<ResumeModelField, string>> & { modelVersion?: 1 };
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
  if (record.modelVersion !== undefined) {
    if (record.modelVersion !== 1) return null;
    result.modelVersion = 1;
    for (const { key, max } of resumeModelFields) {
      const value = record[key];
      if (typeof value !== "string" || value.length > max || value.includes("\0") ||
        (max < 1000 && /[\p{Cc}]/u.test(value))) return null;
      result[key] = value.replace(/\r\n?/g, "\n").trim();
    }
  }

  const description = [
    result.summary, result.experience, result.education, result.skills, result.other, result.projects, result.languages, result.certifications,
  ].join("").trim();
  if (!description || description.length > maxResumeCharacters) return null;

  return result;
}

export const maxExampleCharacters = 4000;

export function parseResumeExamples(value: unknown): string {
  if (typeof value !== "string" || value.length > maxExampleCharacters || value.includes("\0")) return "";
  return value.replace(/\r\n?/g, "\n").trim();
}

export function blankResume(): ResumeContent {
  return { name: "", email: "", summary: "", experience: "", education: "", skills: "", other: "" };
}

const importedHeadings = [
  { field: "summary", label: /^(resumo( profissional)?|perfil profissional|summary|professional summary)$/ },
  { field: "experience", label: /^(experiencias?( profissiona(l|is))?|historico profissional|experience|professional experience|work experience)$/ },
  { field: "education", label: /^(formacao( academica)?|educacao|education)$/ },
  { field: "skills", label: /^(competencias( tecnicas)?|habilidades( tecnicas)?|skills|technical skills)$/ },
  { field: "other", label: /^(idiomas|languages|cursos( e certificacoes)?|certificacoes|certifications|projetos|projects|premios|awards|informacoes (complementares|adicionais)|additional information|links|publicacoes|publications|voluntariado|volunteering)$/ },
] as const;

function comparable(value: string) {
  return value.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ");
}

export type ImportedEvidence = { section: Exclude<typeof importedHeadings[number]["field"], "other">; text: string };

export function organizeImportedCopy(base: ResumeContent): { content: ResumeContent; importedEvidence: ImportedEvidence[] } {
  const original = { content: base, importedEvidence: [] };
  const [first, ...lines] = base.other.trim().split("\n");
  if (!base.name || comparable(first) !== comparable(base.name)) return original;

  const preamble: string[] = [];
  const blocks: { field: typeof importedHeadings[number]["field"]; title: string; lines: string[] }[] = [];
  for (const line of lines) {
    const heading = importedHeadings.find(item => item.label.test(comparable(line).replace(/:$/, "")));
    if (heading) blocks.push({ field: heading.field, title: line, lines: [] });
    else (blocks.at(-1)?.lines ?? preamble).push(line);
  }
  const fields = new Set(blocks.filter(block => block.field !== "other").map(block => block.field));
  if (fields.size < 2) return original;

  const body = { ...base };
  const identity = [comparable(base.name), comparable(base.email)].filter(Boolean);
  const uniqueLine = (line: string) => !identity.includes(comparable(line));
  const additional = preamble.filter(uniqueLine);
  const excerpts: ImportedEvidence[] = [];
  for (const { field, title, lines } of blocks) {
    const content = lines.filter(uniqueLine);
    if (field === "other") additional.push(title, ...content);
    else if (!base[field]) body[field] = [body[field], content.join("\n").trim()].filter(Boolean).join("\n\n");
    else excerpts.push(...content.map(text => ({ section: field, text: text.trim() })));
  }
  body.other = additional.join("\n").trim();
  const seen = new Set(Object.values(body).flatMap(value => typeof value === "string" ? value.split("\n").map(comparable) : []));
  const importedEvidence: ImportedEvidence[] = [];
  for (const excerpt of excerpts) {
    const key = comparable(excerpt.text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    importedEvidence.push(excerpt);
  }
  return { content: body, importedEvidence };
}

export function isRevisionId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}
