import { proposalLimits, proposalSchemaVersion, type ProposalInput, type ProposalOutput } from "../../domain/proposal";
import { requirementPhrase, searchableEvidence } from "../../domain/evidence";

export interface AdaptationProvider {
  readonly provider: string;
  readonly model: string;
  generate(input: ProposalInput, options: { signal: AbortSignal; schemaVersion: number }): Promise<ProviderResult>;
}

export type ProviderUsage = { resolvedModel: string | null; inputTokens: number | null; outputTokens: number | null; costUsd: number | null };
export type ProviderResult = { content: unknown; usage?: ProviderUsage };
export type ProviderFailure = "network" | "timeout" | "rate_limited" | "refused" | "incomplete" | "upstream";

export class ProviderError extends Error {
  constructor(readonly kind: ProviderFailure, readonly usage?: ProviderUsage) { super(kind); }
}

const technicalTerms = /\b(?:React(?: Native)?|TypeScript|JavaScript|Next\.js|Node\.js|HTML|CSS|SQL|Docker|Kubernetes|Cypress|Playwright|Jest|Storybook|Git|APIs?|design systems?|acessibilidade|testes(?: (?:unitários|automatizados|de integração|de componentes))?|component tests?|unit tests?|accessibility)\b/giu;

export const syntheticProvider: AdaptationProvider = {
  provider: "synthetic", model: "literal-v2",
  async generate(input, { signal }) {
    signal.throwIfAborted();
    const facts = input.facts.map(fact => ({ ...fact, searchable: searchableEvidence(fact.text) }));
    const requirements: ProposalOutput["requirements"] = [];
    const quotes = new Set<string>();
    function add(quote: string, anchored = false) {
      quotes.add(quote);
      const phrase = requirementPhrase(quote);
      const evidenceIds = phrase.length >= 2 && !/^(requisitos?|qualificacoes|diferenciais|requirements|skills)$/.test(phrase)
        ? facts.filter(fact => fact.searchable.includes(` ${phrase} `))
          .slice(0, 4).map(fact => fact.id) : [];
      if (anchored && !evidenceIds.length) return;
      requirements.push({
        id: `r${requirements.length + 1}`, quote, evidenceIds, state: evidenceIds.length ? "evidenced" : "gap",
        priority: /\b(desej[áa]vel|preferencial|preferred)\b/i.test(quote) ? "preferred" :
          /\b(obrigat[óo]rio|required)\b/i.test(quote) ? "required" : "unspecified",
      });
    }
    const parts = input.description.split(/\n|(?<=\.)\s+/).map(part => part.trim().replace(/^(?:[-*•]\s+|\d+[.)]\s+)/u, ""));
    for (const quote of parts) {
      if (!quote || quotes.has(quote)) continue;
      const previous = requirements.length;
      if (quote.length <= 500) add(quote);
      if (requirements[previous]?.state === "evidenced" || !searchableEvidence(quote)) continue;
      for (const [term] of quote.matchAll(technicalTerms)) {
        if (!quotes.has(term)) add(term, true);
      }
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
      if (fact.section === "experience" || fact.section === "other") continue;
      const links = ranked.filter(item => item.evidenceIds.includes(fact.id)).slice(0, 4);
      if (!links.length) continue;
      promoted.add(fact.section);
      changes.push({ id: `c${changes.length + 1}`, operation: "promote_fact", factId: fact.id, requirementIds: links.map(item => item.id) });
    }
    return { content: { schemaVersion: proposalSchemaVersion, requirements: ranked, changes } satisfies ProposalOutput };
  },
};
