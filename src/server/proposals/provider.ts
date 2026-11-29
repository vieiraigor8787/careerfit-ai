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

export const syntheticProvider: AdaptationProvider = {
  provider: "synthetic", model: "literal-v1",
  async generate(input, { signal }) {
    signal.throwIfAborted();
    const facts = input.facts.map(fact => ({ ...fact, searchable: searchableEvidence(fact.text) }));
    const requirements: ProposalOutput["requirements"] = [];
    const quotes = new Set<string>();
    for (const part of input.description.split(/\n|(?<=\.)\s+/)) {
      const quote = part.trim().replace(/^(?:[-*•]\s+|\d+[.)]\s+)/u, "");
      if (!quote || quote.length > 500 || quotes.has(quote)) continue;
      quotes.add(quote);
      const phrase = requirementPhrase(quote);
      const evidenceIds = phrase.length >= 2 && !/^(requisitos?|qualificacoes|diferenciais|requirements|skills)$/.test(phrase)
        ? facts.filter(fact => fact.searchable.includes(` ${phrase} `))
          .slice(0, 4).map(fact => fact.id) : [];
      requirements.push({
        id: `r${requirements.length + 1}`, quote, evidenceIds, state: evidenceIds.length ? "evidenced" : "gap",
        priority: /\b(desej[áa]vel|preferencial|preferred)\b/i.test(quote) ? "preferred" :
          /\b(obrigat[óo]rio|required)\b/i.test(quote) ? "required" : "unspecified",
      });
      if (requirements.length === proposalLimits.requirements) break;
    }
    const changes: ProposalOutput["changes"] = [];
    const seen = new Set<string>();
    const promoted = new Set<string>();
    for (const fact of facts) {
      const first = !seen.has(fact.section);
      seen.add(fact.section);
      if (first || promoted.has(fact.section)) continue;
      const links = requirements.filter(item => item.evidenceIds.includes(fact.id)).slice(0, 4);
      if (!links.length) continue;
      promoted.add(fact.section);
      changes.push({ id: `c${changes.length + 1}`, operation: "promote_fact", factId: fact.id, requirementIds: links.map(item => item.id) });
    }
    return { content: { schemaVersion: proposalSchemaVersion, requirements, changes } satisfies ProposalOutput };
  },
};
