import { englishProposalSchemaVersion, isExternalProposal, proposalLimits, proposalTextReplacement, type ProposalInput, type ProposalLanguage, type ProposalOutput } from "./proposal";
import { hasPortugueseText } from "./resume-language";
import { isObservationFact } from "./proposal-observations";
import { normalizeEvidence, requirementPhrase } from "./rewrite";

export function searchableEvidence(text: string, language: ProposalLanguage): string {
  const fact = normalizeEvidence(text).replace(/[.]+(?= |$)/g, "");
  const negative = /\b(nao|sem|not|never|without)\b/.test(fact) ||
    (language === "en" && !hasPortugueseText(text) ? /\bno\b/.test(fact) : /\bno(?: [a-z0-9+#.]+){0,4} (experience|expertise|exposure|knowledge)\b/.test(fact));
  return negative ? "" : ` ${fact} `;
}

export function groundExternalProposal(output: ProposalOutput, input: ProposalInput): ProposalOutput {
  const facts = new Map(input.facts.map(fact => [fact.id, { ...fact, searchable: searchableEvidence(fact.text, input.language) }]));
  const modern = output.schemaVersion >= 3;
  const requirements = output.requirements.map(requirement => {
    if (requirement.state === "gap") return requirement;
    const phrase = requirementPhrase(requirement.quote);
    const matching = phrase.length >= 2 ? requirement.evidenceIds.filter(id => facts.get(id)?.searchable.includes(` ${phrase} `)) : [];
    const experienceRequired = modern && /^(?:[\d+]+\s+(?:anos?|years?)\s+(?:de|of)\s+)?(?:experiencia|experience)\b/.test(normalizeEvidence(requirement.quote));
    const evidenceIds = experienceRequired ? matching.filter(id => facts.get(id)?.section === "experience" ||
      /\b(desenvolvi|implementei|trabalhei|developed|implemented|built|worked)\b/.test(facts.get(id)?.searchable ?? "")) : matching;
    if (evidenceIds.length) return { ...requirement, evidenceIds };
    const related = isExternalProposal(output.schemaVersion) ? requirement.evidenceIds : matching;
    return { ...requirement, evidenceIds: [], state: "gap" as const, ...(related.length ? { relatedEvidenceIds: related } : {}) };
  });
  const byId = new Map(requirements.map(item => [item.id, item]));
  const changes = output.changes.flatMap(change => {
    if (change.replacement) {
      // A related fact can justify relevant wording even when the requirement remains a gap.
      const linked = change.requirementIds.flatMap(id => {
        const item = byId.get(id);
        return [...(item?.evidenceIds ?? []), ...(item?.relatedEvidenceIds ?? [])];
      });
      const sources = [change.factId, ...(change.supportingFactIds ?? [])];
      const matched = change.operation === "focus_summary" ? sources.some(id => linked.includes(id)) : linked.includes(change.factId);
      return matched ? [change] : [];
    }
    const grounded = (factId: string) => change.requirementIds.some(id => byId.get(id)?.evidenceIds.includes(factId));
    if (!grounded(change.factId)) return [];
    const supportingFactIds = (change.supportingFactIds ?? []).filter(grounded);
    const requirementIds = change.requirementIds.filter(id =>
      byId.get(id)?.evidenceIds.some(factId => factId === change.factId || supportingFactIds.includes(factId)));
    return [{ id: change.id, operation: change.operation, factId: change.factId, requirementIds,
      ...(supportingFactIds.length ? { supportingFactIds } : {}) }];
  });
  return { ...output, requirements, changes };
}

export function addTextChanges(output: ProposalOutput, input: ProposalInput): ProposalOutput {
  if (output.schemaVersion === 1) return output;
  const modern = output.schemaVersion >= 3;
  const changes = [...output.changes];
  const facts = new Map(input.facts.map(fact => [fact.id, fact]));
  const targets = new Set(changes.filter(change => change.operation !== "include_imported_fact")
    .map(change => change.operation === "focus_summary" ? "summary" : facts.get(change.factId)?.section));
  const requirements = [...output.requirements].sort((a, b) => Number(b.priority === "required") - Number(a.priority === "required"));
  for (const operation of ["focus_summary", "rewrite_fact"] as const) {
    if (isExternalProposal(output.schemaVersion) && changes.some(change => change.operation === operation)) continue;
    if (changes.length === proposalLimits.changes) break;
    const id = Array.from({ length: proposalLimits.changes }, (_, index) => `c${index + 1}`).find(candidate => !changes.some(change => change.id === candidate));
    if (!id) break;
    const supported = requirements.flatMap(item => item.evidenceIds.map(factId => ({ id, operation, factId, requirementIds: [item.id] })));
    const selected = supported.find(change => {
      const target = operation === "focus_summary" ? "summary" : facts.get(change.factId)?.section;
      return !targets.has(target) && proposalTextReplacement(change, input, output);
    });
    if (!selected) continue;
    changes.push(selected);
    targets.add(operation === "focus_summary" ? "summary" : facts.get(selected.factId)?.section);
  }
  const summaryIndex = changes.findIndex(change => change.operation === "focus_summary");
  const summary = changes[summaryIndex];
  if (modern && !summary?.replacement && summary && !summary.supportingFactIds?.length) {
    for (const requirement of requirements) {
      if (summary.requirementIds.includes(requirement.id) || summary.requirementIds.length === 4) continue;
      const secondary = requirement.evidenceIds.find(factId => factId !== summary.factId &&
        proposalTextReplacement({ ...summary, factId, requirementIds: [requirement.id] }, input, output));
      if (!secondary) continue;
      const combined = { ...summary, supportingFactIds: [secondary], requirementIds: [...summary.requirementIds, requirement.id] };
      if (proposalTextReplacement(combined, input, output)) {
        changes[summaryIndex] = combined;
        break;
      }
    }
  }
  if (output.schemaVersion !== englishProposalSchemaVersion && changes.length < proposalLimits.changes &&
    !changes.some(change => change.operation === "include_imported_fact")) {
    const onlyImported = requirements.find(item => item.evidenceIds.length && item.evidenceIds.every(id =>
      facts.get(id)?.fromImport && !isObservationFact(id)));
    const relatedExample = !onlyImported && requirements.find(item => item.relatedEvidenceIds?.some(id =>
      id.startsWith("example:") && facts.has(id)));
    const id = Array.from({ length: proposalLimits.changes }, (_, index) => `c${index + 1}`).find(candidate => !changes.some(change => change.id === candidate));
    if (onlyImported && id) changes.push({
      id, operation: "include_imported_fact", factId: onlyImported.evidenceIds[0], requirementIds: [onlyImported.id],
    });
    if (relatedExample && id) {
      const factId = relatedExample.relatedEvidenceIds?.find(candidate => candidate.startsWith("example:") && facts.has(candidate));
      if (factId) changes.push({ id, operation: "include_imported_fact", factId, requirementIds: [relatedExample.id] });
    }
  }
  return { ...output, changes };
}
