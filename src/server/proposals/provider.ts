import { proposalLimits, proposalSchemaVersion, type ProposalInput, type ProposalOutput } from "../../domain/proposal";
import { searchableEvidence } from "../../domain/evidence";
import { requirementPhrase } from "../../domain/rewrite";

export interface AdaptationProvider {
  readonly provider: string;
  readonly model: string;
  audit?(drafts: AuditDraft[], signal: AbortSignal): Promise<{
    supportedIds: Set<string>; usage?: ProviderUsage;
  }>;
  generate(input: ProposalInput, options: { signal: AbortSignal; schemaVersion: number }): Promise<ProviderResult>;
}

type AuditDraft = { id: string; text: string; sources: string[]; language?: "en"; translation?: true; requirements?: string[]; observation?: true };

export type ProviderUsage = { resolvedModel: string | null; inputTokens: number | null; outputTokens: number | null; costUsd: number | null };
export type ProviderResult = { content: unknown; usage?: ProviderUsage };
export type ProviderFailure = "network" | "timeout" | "rate_limited" | "refused" | "incomplete" | "upstream";

export class ProviderError extends Error {
  constructor(readonly kind: ProviderFailure, readonly usage?: ProviderUsage) { super(kind); }
}

const technicalTerms = /\b(?:React(?: Native)?|TypeScript|JavaScript|Next\.js|Node\.js|HTML|CSS|SQL|Docker|Kubernetes|Cypress|Playwright|Jest|Storybook|Git(?:Hub)?|APIs?|Go|AWS|CloudWatch|S3|EC2|Lambda|CI\/CD|Datadog|Grafana|Opsgenie|Jira|observability|observabilidade|backend|system integrations|integrações de sistemas|Scrum|Kanban|design systems?|acessibilidade|testes(?: (?:unitários|automatizados|de integração|de componentes))?|component tests?|unit tests?|accessibility)\b/giu;

function termsIn(text: string): string[] {
  return [...text.matchAll(technicalTerms)].map(([term]) => term).filter(term => term.toLowerCase() !== "go" || term === "Go");
}

// Recover literal subskills without treating them as proof of a compound requirement.
export function supplementLiteralRequirements(output: ProposalOutput, input: ProposalInput): ProposalOutput {
  const requirements = [...output.requirements];
  const seen = new Set(requirements.map(item => requirementPhrase(item.quote)));
  const facts = input.facts
    .map(fact => ({ ...fact, searchable: searchableEvidence(fact.text, input.language) }))
    .sort((a, b) => Number(b.section === "experience") - Number(a.section === "experience"));

  const standalone = input.description.split("\n").map(line => line.trim().replace(/^(?:[-*•]\s+|\d+[.)]\s+)/u, ""))
    .filter(line => termsIn(line).includes(line));
  const candidates = [...output.requirements.filter(item => item.priority === "required").flatMap(item => termsIn(item.quote)),
    ...standalone, ...output.requirements.flatMap(item => termsIn(item.quote))];
  for (const quote of candidates) {
    if (requirements.length === proposalLimits.requirements) break;
    const phrase = requirementPhrase(quote);
    if (seen.has(phrase)) continue;
    const evidenceIds = facts.filter(fact => fact.searchable.includes(` ${phrase} `)).slice(0, 2).map(fact => fact.id);
    if (!evidenceIds.length) continue;
    const id = Array.from({ length: proposalLimits.requirements }, (_, index) => `r${index + 1}`)
      .find(candidate => !requirements.some(item => item.id === candidate));
    if (!id) break;
    requirements.push({ id, quote, priority: "unspecified", state: "evidenced", evidenceIds });
    seen.add(phrase);
  }
  return { ...output, requirements };
}

function requirementPriority(quote: string) {
  if (/\b(desej[áa]vel|preferencial|preferred)\b/i.test(quote)) return "preferred";
  if (/\b(obrigat[óo]rio|required)\b/i.test(quote)) return "required";
  return "unspecified";
}

export const syntheticProvider: AdaptationProvider = {
  provider: "synthetic", model: "literal-v3",
  async generate(input, { signal }) {
    signal.throwIfAborted();
    const facts = input.facts.map(fact => ({ ...fact, searchable: searchableEvidence(fact.text, input.language) }));
    const requirements: ProposalOutput["requirements"] = [];
    const quotes = new Set<string>();
    function evidenceFor(quote: string, professional = false) {
      const phrase = requirementPhrase(quote);
      return phrase.length >= 2 ? facts.filter(fact => fact.searchable.includes(` ${phrase} `) &&
        (!professional || fact.section === "experience" || /\b(desenvolvi|implementei|trabalhei|developed|implemented|built|worked)\b/.test(fact.searchable)))
        .slice(0, 4).map(fact => fact.id) : [];
    }
    function add(quote: string, priority: ReturnType<typeof requirementPriority>, evidenceIds: string[], related: string[] = []) {
      const key = requirementPhrase(quote);
      if (quotes.has(key)) return;
      quotes.add(key);
      requirements.push({
        id: `r${requirements.length + 1}`, quote, priority, evidenceIds, state: evidenceIds.length ? "evidenced" : "gap",
        ...(related.length ? { relatedEvidenceIds: related } : {}),
      });
    }
    const parts = input.description.split(/\n|(?<=\.)\s+|\s+(?=(?:Experiência|Conhecimento|Familiaridade|Proficiência|Experience|Knowledge|Familiarity|Proficiency)\b)/u)
      .map(part => part.trim().replace(/^(?:[-*•]\s+|\d+[.)]\s+)/u, ""));
    for (const quote of parts) {
      const phrase = requirementPhrase(quote);
      if (!phrase || /^(requisitos?|qualificacoes|diferenciais|requirements|skills)$/.test(phrase)) continue;
      const priority = requirementPriority(quote);
      const professional = /^(experiencia|experience)\b/.test(quote.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase());
      const terms = termsIn(quote).map(term => ({ term, evidence: evidenceFor(term) }));
      const list = terms.length > 1 && !quote.includes("/") && terms.map(({ term }) => requirementPhrase(term)).join(" ") ===
        phrase.replace(/\b(e|and)\b/g, " ").replace(/\s+/g, " ").trim();
      if (list) {
        for (const { term, evidence } of terms) {
          const confirmed = professional ? evidenceFor(term, true) : evidence;
          add(term, priority, confirmed, confirmed.length ? [] : evidence);
        }
        continue;
      }
      const evidence = evidenceFor(quote, professional);
      if (quote.length <= 500) add(quote, priority, evidence, evidence.length ? [] : [...new Set(terms.flatMap(term => term.evidence))].slice(0, 4));
      if (!evidence.length) for (const item of terms) if (item.evidence.length) add(item.term, priority, item.evidence);
    }
    const ranked = requirements.sort((a, b) => Number(b.state === "evidenced") - Number(a.state === "evidenced"))
      .slice(0, proposalLimits.requirements).map((item, index) => ({ ...item, id: `r${index + 1}` }));
    const changes: ProposalOutput["changes"] = [];
    const seen = new Set<string>();
    const promoted = new Set<string>();
    for (const fact of facts) {
      const first = !seen.has(fact.section);
      seen.add(fact.section);
      if (first || promoted.has(fact.section)) continue;
      if (fact.section === "experience" || fact.section === "other" || fact.fromImport || (input.model && fact.section !== "skills")) continue;
      const links = ranked.filter(item => item.evidenceIds.includes(fact.id)).slice(0, 4);
      if (!links.length) continue;
      promoted.add(fact.section);
      changes.push({ id: `c${changes.length + 1}`, operation: "promote_fact", factId: fact.id, requirementIds: links.map(item => item.id) });
    }
    return { content: { schemaVersion: proposalSchemaVersion, requirements: ranked, changes } satisfies ProposalOutput };
  },
};
