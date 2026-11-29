import type { ProposalInput, ProposalOutput } from "./proposal";

function normalize(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9+#.]+/g, " ").trim();
}

export function requirementPhrase(quote: string): string {
  return normalize(quote)
    .replace(/^(?:requisito|desejavel|obrigatorio|required|preferred)\s+/, "")
    .replace(/^(?:experiencia (?:em|com)|(?:conhecimento|familiaridade) (?:em|com)|experience (?:with|in)|knowledge of)\s+/, "")
    .replace(/[. ]+$/g, "")
    .replace(/\s+(?:desejavel|obrigatorio|required|preferred)$/, "");
}

export function searchableEvidence(text: string): string {
  const fact = normalize(text).replace(/[.]+(?= |$)/g, "");
  return /\b(nao|sem|not|no|never|without)\b/.test(fact) ? "" : ` ${fact} `;
}

export function groundExternalProposal(output: ProposalOutput, input: ProposalInput): ProposalOutput {
  const facts = new Map(input.facts.map(fact => [fact.id, searchableEvidence(fact.text)]));
  const requirements = output.requirements.map(requirement => {
    if (requirement.state === "gap") return requirement;
    const phrase = requirementPhrase(requirement.quote);
    const evidenceIds = phrase.length >= 2 ? requirement.evidenceIds.filter(id => facts.get(id)?.includes(` ${phrase} `)) : [];
    return { ...requirement, evidenceIds, state: evidenceIds.length ? "evidenced" as const : "gap" as const };
  });
  const byId = new Map(requirements.map(item => [item.id, item]));
  const changes = output.changes.flatMap(change => {
    const requirementIds = change.requirementIds.filter(id => byId.get(id)?.evidenceIds.includes(change.factId));
    return requirementIds.length ? [{ ...change, requirementIds }] : [];
  });
  return { ...output, requirements, changes };
}
