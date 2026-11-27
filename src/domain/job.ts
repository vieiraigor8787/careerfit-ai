export const jobSourceHost = "cvortex.vagas.solides.com.br";
export const jobLimits = { title: 160, company: 160, description: 30000, url: 2048 } as const;

export type JobContent = { title: string; company: string; description: string };

export function canonicalJobUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > jobLimits.url) return null;
  const match = /^https:\/\/cvortex\.vagas\.solides\.com\.br(?::443)?\/vaga\/([1-9][0-9]{0,11})\/?(?:[?#][^\s]*)?$/i.exec(value.trim());
  if (!match) return null;
  return `https://${jobSourceHost}/vaga/${match[1]}`;
}

export function parseJobContent(input: Record<string, unknown>): JobContent | null {
  const { title, company, description } = input;
  if (typeof title !== "string" || typeof company !== "string" || typeof description !== "string") return null;
  if (title.length > jobLimits.title || company.length > jobLimits.company || description.length > jobLimits.description) return null;
  if ([title, company].some(value => Array.from(value).some(char => char.charCodeAt(0) < 32 || char === "\u007f"))) return null;
  if (description.includes("\0") || !title.trim() || !description.trim()) return null;
  return { title: title.trim(), company: company.trim(), description: description.replace(/\r\n?/g, "\n").trim() };
}
