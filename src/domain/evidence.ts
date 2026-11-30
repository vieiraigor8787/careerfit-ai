import { proposalLimits, proposalTextReplacement, type ProposalInput, type ProposalLanguage, type ProposalOutput } from "./proposal";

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

export function searchableEvidence(text: string, language: ProposalLanguage): string {
  const fact = normalize(text).replace(/[.]+(?= |$)/g, "");
  const negative = /\b(nao|sem|not|never|without)\b/.test(fact) ||
    (language === "en" ? /\bno\b/.test(fact) : /\bno(?: [a-z0-9+#.]+){0,4} (experience|expertise|exposure|knowledge)\b/.test(fact));
  return negative ? "" : ` ${fact} `;
}

export function groundExternalProposal(output: ProposalOutput, input: ProposalInput): ProposalOutput {
  const facts = new Map(input.facts.map(fact => [fact.id, searchableEvidence(fact.text, input.language)]));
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

export function addTextChanges(output: ProposalOutput, input: ProposalInput): ProposalOutput {
  if (output.schemaVersion !== 2) return output;
  const changes = [...output.changes];
  const facts = new Map(input.facts.map(fact => [fact.id, fact]));
  const targets = new Set(changes.map(change => change.operation === "focus_summary" ? "summary" : facts.get(change.factId)?.section));
  const requirements = [...output.requirements].sort((a, b) => Number(b.priority === "required") - Number(a.priority === "required"));
  for (const operation of ["focus_summary", "rewrite_fact"] as const) {
    if (changes.length === proposalLimits.changes) break;
    const id = Array.from({ length: proposalLimits.changes }, (_, index) => `c${index + 1}`).find(candidate => !changes.some(change => change.id === candidate));
    if (!id) break;
    const supported = requirements.flatMap(item => item.evidenceIds.map(factId => ({ id, operation, factId, requirementIds: [item.id] })));
    const selected = supported.find(change => {
      const target = operation === "focus_summary" ? "summary" : facts.get(change.factId)?.section;
      return !targets.has(target) && proposalTextReplacement(change, input, output.requirements);
    });
    if (!selected) continue;
    changes.push(selected);
    targets.add(operation === "focus_summary" ? "summary" : facts.get(selected.factId)?.section);
  }
  if (changes.length < proposalLimits.changes && !changes.some(change => change.operation === "include_imported_fact")) {
    const onlyImported = requirements.find(item => item.evidenceIds.length && item.evidenceIds.every(id => facts.get(id)?.fromImport));
    const id = Array.from({ length: proposalLimits.changes }, (_, index) => `c${index + 1}`).find(candidate => !changes.some(change => change.id === candidate));
    if (onlyImported && id) changes.push({
      id, operation: "include_imported_fact", factId: onlyImported.evidenceIds[0], requirementIds: [onlyImported.id],
    });
  }
  return { ...output, changes };
}
