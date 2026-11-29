import { proposalLimits, proposalSchemaVersion, type ProposalInput, type ProposalOutput } from "../../domain/proposal";

export interface AdaptationProvider {
  readonly provider: string;
  readonly model: string;
  generate(input: ProposalInput, options: { signal: AbortSignal; schemaVersion: number }): Promise<unknown>;
}

function normalize(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9+#.]+/g, " ").trim();
}

function evidencePhrase(quote: string): string {
  return normalize(quote)
    .replace(/^(?:requisito|desejavel|obrigatorio|required|preferred)\s+/, "")
    .replace(/^(?:experiencia (?:em|com)|(?:conhecimento|familiaridade) (?:em|com)|experience (?:with|in)|knowledge of)\s+/, "")
    .replace(/[. ]+$/g, "")
    .replace(/\s+(?:desejavel|obrigatorio|required|preferred)$/, "");
}

export const syntheticProvider: AdaptationProvider = {
  provider: "synthetic", model: "literal-v1",
  async generate(input, { signal }) {
    signal.throwIfAborted();
    const facts = input.facts.map(fact => ({ ...fact, searchable: ` ${normalize(fact.text).replace(/[.]+(?= |$)/g, "")} ` }));
    const requirements: ProposalOutput["requirements"] = [];
    const quotes = new Set<string>();
    for (const part of input.description.split(/\n|(?<=\.)\s+/)) {
      const quote = part.trim().replace(/^(?:[-*•]\s+|\d+[.)]\s+)/u, "");
      if (!quote || quote.length > 500 || quotes.has(quote)) continue;
      quotes.add(quote);
      const phrase = evidencePhrase(quote);
      const evidenceIds = phrase.length >= 2 && !/^(requisitos?|qualificacoes|diferenciais|requirements|skills)$/.test(phrase)
        ? facts.filter(fact => fact.searchable.includes(` ${phrase} `) && !/\b(nao|sem|not|no|never|without)\b/.test(fact.searchable))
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
    return { schemaVersion: proposalSchemaVersion, requirements, changes } satisfies ProposalOutput;
  },
};

export function configuredProvider(selected: string | undefined): AdaptationProvider | null {
  const name = selected?.trim();
  return !name || name === syntheticProvider.provider ? syntheticProvider : null;
}
