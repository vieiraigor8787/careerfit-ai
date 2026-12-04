import { resumeLine } from "./resume-layout";
import type { ResumeContent } from "./resume";

const sections = ["summary", "experience", "education", "skills", "other", "projects", "languages", "certifications"] as const;
const portugueseWords = /\b(?:atuei|criei|desenvolvi|implementei|automatizei|integrei|mantive|liderei|experiência|experiências|desenvolvimento|desenvolvedor[ae]?|engenheir[oa]|integração|integrações|observabilidade|implantação|atendimento|graduação|formação|português|inglês|avançado|intermediário|certificações|competências|projetos|sistemas|serviços|dados|testes|apoio|equipe|usuários|clientes|com|para|em|na|no|nas|nos|dos|das|uma|até|desde)\b/giu;
const portuguesePhrase = /\b(?:experiências? (?:em|com)|(?:sistemas|serviços|testes|análise) de|estação de|engenharia de|(?:inglês|português) (?:avançad[oa]|intermediári[oa]|básic[oa]|fluente|nativ[oa]))\b/iu;
const portugueseAction = /\b(?:atuei|criei|desenvolvi|implementei|automatizei|integrei|mantive|liderei|desenvolvimento|implantação|observabilidade)\b/iu;
const englishMonths = new Map(Object.entries({ janeiro: "January", fevereiro: "February", março: "March", abril: "April", maio: "May",
  junho: "June", julho: "July", agosto: "August", setembro: "September", outubro: "October", novembro: "November", dezembro: "December" }));
const englishDetails = new Map(Object.entries({ remoto: "Remote", presencial: "On-site", híbrido: "Hybrid" }));

export function hasPortugueseText(text: string): boolean {
  return portugueseAction.test(text) || portuguesePhrase.test(text) ||
    new Set([...text.toLowerCase().matchAll(portugueseWords)].map(([word]) => word)).size >= 2;
}

export function resumeHasPortuguese(content: ResumeContent): boolean {
  if (hasPortugueseText(content.professionalTitle ?? "")) return true;
  return sections.some(section => (content[section] ?? "").split("\n").some(line => {
    const { kind, text } = resumeLine(section, line, content.modelVersion === 1);
    return (kind === "bullet" || kind === "paragraph") && hasPortugueseText(text);
  }));
}

export function englishResumeDetails(text: string): string {
  return text.split("\n").map(line => {
    if (!line.startsWith("> ") || /https?:\/\//iu.test(line)) return line;
    return line.replace(/\b([\p{L}]+) de (?=\d{4}\b)/giu, (match, month: string) => {
      const translated = englishMonths.get(month.toLowerCase());
      return translated ? translated + " " : match;
    }).replace(/(\d{4}\s*[-–—]\s*)atual\b/giu, "$1Present")
      .replace(/(^>\s*|[|·]\s*)(remoto|presencial|híbrido)(?=\s*($|[|·]))/giu,
        (_, prefix: string, mode: string) => prefix + englishDetails.get(mode.toLowerCase()));
  }).join("\n");
}
