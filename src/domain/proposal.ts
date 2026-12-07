import { isRevisionId, type ImportedEvidence, type ResumeContent } from "./resume";
import { isObservationFact, parseObservations, type ProposalObservations } from "./proposal-observations";
import { resumeLine } from "./resume-layout";
import { hasPortugueseText } from "./resume-language";
import { focusedSummary, rewriteEvidence } from "./rewrite";

export const proposalSchemaVersion = 2;
export const externalProposalSchemaVersion = 4;
export const englishProposalSchemaVersion = 5;
export const proposalPromptVersion = "proposal-v4";
export const proposalLimits = { description: 20000, requirements: 24, changes: 5, seconds: 30 } as const;
export const proposalSections = {
  summary: "Resumo", experience: "Experiência", education: "Formação", skills: "Competências", other: "Texto do currículo",
  projects: "Projetos relevantes", languages: "Idiomas", certifications: "Certificações",
} as const;

export type ProposalLanguage = "pt-BR" | "en";
type Section = keyof typeof proposalSections;
type Fact = { id: string; section: Section; text: string; fromImport?: true };
export type Translation = { factId: string; text: string };
export type ProposalInput = { language: ProposalLanguage; description: string; facts: Fact[]; canReplaceSummary: boolean; model?: true; translationSources?: Translation[]; guidance?: string };
export type ProposalRequest = { snapshotId: string; baseRevisionId: string; idempotencyKey: string; language: ProposalLanguage; externalConsent?: boolean; observations?: ProposalObservations };
type Requirement = { id: string; priority: "required" | "preferred" | "unspecified"; quote: string; state: "evidenced" | "gap"; evidenceIds: string[]; relatedEvidenceIds?: string[] };
export type Change = { id: string; operation: "promote_fact" | "focus_summary" | "rewrite_fact" | "include_imported_fact"; factId: string; requirementIds: string[]; supportingFactIds?: string[]; replacement?: string };
export type ProposalOutput = { schemaVersion: 1 | 2 | 3 | 4 | 5; requirements: Requirement[]; changes: Change[]; translations?: Translation[] };

export function isExternalProposal(version: unknown): version is 4 | 5 {
  return version === externalProposalSchemaVersion || version === englishProposalSchemaVersion;
}

export function parseProposalRequest(value: unknown): ProposalRequest | null {
  if (!record(value)) return null;
  const { snapshotId, baseRevisionId, idempotencyKey, language, externalConsent, observationsConfirmed } = value;
  const observations = parseObservations(value.observations);
  if (!isRevisionId(snapshotId) || !isRevisionId(baseRevisionId) || !isRevisionId(idempotencyKey) ||
    (language !== "pt-BR" && language !== "en") || (externalConsent !== undefined && typeof externalConsent !== "boolean") ||
    !observations || (observations.facts && observationsConfirmed !== true)) return null;
  return { snapshotId, baseRevisionId, idempotencyKey, language, ...(externalConsent === undefined ? {} : { externalConsent }),
    ...(Object.keys(observations).length ? { observations } : {}) };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function prepareProposalInput(base: ResumeContent, description: string, language: ProposalLanguage, importedEvidence: ImportedEvidence[] = [], examples = "",
  observations: ProposalObservations = {}): ProposalInput {
  const contacts = [base.name, base.email].filter(Boolean).map(contact => contact.toLowerCase());
  const usable = (text: string) => text && !contacts.some(contact => text.toLowerCase().includes(contact)) &&
    !/\b[^\s@]+@[^\s@]+\.[^\s@]+|https?:\/\/|www\.|(?:\+\d{1,3}\s*)?(?:\(\d{2,3}\)\s*)?\d{4,5}[- .]\d{4}\b/i.test(text);
  const facts: Fact[] = [];
  for (const section of Object.keys(proposalSections) as Section[]) {
    const lines = (base[section] ?? "").split("\n");
    for (const [index, value] of lines.entries()) {
      const text = value.trim();
      if (!usable(text) || (base.modelVersion && /^(?:##|>)\s/u.test(text))) continue;
      facts.push({ id: `${section}:${index + 1}`, section, text });
    }
  }
  const summaryLines = base.summary.split("\n").filter(line => line.trim()).length;
  const canReplaceSummary = base.summary.length <= 1200 && facts.filter(fact => fact.section === "summary").length === summaryLines;
  for (const [index, { section, text }] of importedEvidence.entries()) {
    if (usable(text)) facts.push({ id: `imported:${index + 1}`, section, text, fromImport: true });
  }
  for (const [index, line] of examples.split("\n").entries()) {
    const text = line.trim();
    if (usable(text) && !facts.some(fact => fact.text === text)) facts.push({ id: "example:" + (index + 1), section: "other", text, fromImport: true });
  }
  for (const [index, text] of (observations.facts?.split("\n") ?? []).entries()) {
    if (usable(text)) facts.push({ id: `observation:${index + 1}`, section: "other", text, fromImport: true });
  }
  return { language, description, facts, canReplaceSummary, ...(base.modelVersion ? { model: true } : {}),
    ...(observations.guidance ? { guidance: observations.guidance } : {}) };
}

export function proposalTextReplacement(change: Change, input: ProposalInput, { requirements, schemaVersion, translations }: Pick<ProposalOutput, "requirements" | "schemaVersion" | "translations">): string | null {
  const evidence = input.facts.find(fact => fact.id === change.factId);
  const quote = requirements.find(item => item.id === change.requirementIds[0])?.quote;
  if (change.replacement) return change.replacement;
  const structured = isExternalProposal(schemaVersion);
  const usable = (fact: Fact) => !fact.fromImport &&
    (fact.section === "experience" || fact.section === "other" || (structured && fact.section === "projects")) &&
    (!structured || (!/^#{1,4}\s/u.test(fact.text) && resumeLine(fact.section, fact.text, input.model).kind !== "heading"));
  if (!evidence || !quote || !usable(evidence)) return null;
  if (change.operation === "rewrite_fact") {
    const translated = translations?.find(item => item.factId === evidence.id)?.text;
    if (schemaVersion === englishProposalSchemaVersion) {
      const rewritten = translated && rewriteEvidence(translated, quote, input.language, true);
      return rewritten && rewritten !== translated ? rewritten : null;
    }
    return rewriteEvidence(evidence.text, quote, input.language, structured);
  }
  if (change.operation !== "focus_summary" || !input.canReplaceSummary) return null;
  const excerpts = [evidence.id, ...(change.supportingFactIds ?? [])].map(id => {
    const fact = input.facts.find(item => item.id === id);
    if (!fact || !usable(fact)) return null;
    const supported = change.requirementIds.map(requirementId => requirements.find(item => item.id === requirementId))
      .find(item => item?.evidenceIds.includes(id));
    const text = schemaVersion === englishProposalSchemaVersion ? translations?.find(item => item.factId === id)?.text
      : structured ? resumeLine(fact.section, fact.text, input.model).text : fact.text;
    return supported && text ? focusedSummary(text, supported.quote, input.language, structured) : null;
  });
  if (excerpts.includes(null)) return null;
  const changed = [...new Set(excerpts)].join("\n");
  const original = translations ? translations.filter(item => item.factId.startsWith("summary:")).map(item => item.text).join("\n")
    : input.facts.filter(fact => fact.section === "summary" && !fact.fromImport).map(fact => fact.text).join("\n");
  return changed.length > 1200 || changed === original ? null : changed;
}

export function importedFactText(change: Change, fact: Fact, input: ProposalInput, requirements: Requirement[]): string {
  if (change.replacement) return change.replacement;
  if (!fact.id.startsWith("example:")) return fact.text;
  const quote = requirements.find(item => item.id === change.requirementIds[0])?.quote;
  return quote ? rewriteEvidence(fact.text, quote, input.language) ?? fact.text : fact.text;
}

// The audit checks meaning separately. Reject malformed text, unchanged excerpts and new quantities locally.
function authoredReplacement(value: unknown, sources: string[], original: string, summary: boolean): value is string {
  if (typeof value !== "string" || value.length < 8 || value.length > (summary ? 650 : 420) ||
    value.trim() !== value || /[\p{Cc}<>]|https?:\/\/|\S+@\S+\.\S+/iu.test(value) ||
    /^(?:[-*•#]\s+|\d+[.)]\s+)/u.test(value)) return false;
  const comparable = (text: string) => text.replace(/^[-*•]\s+/u, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if ([original, ...sources].some(text => comparable(text) === comparable(value))) return false;
  return quantities(value).every(quantity => sources.some(text => quantities(text).includes(quantity)));
}

const quantities = (text: string) => [...text.matchAll(/\d+(?:[.,]\d+)*%?/gu)].map(match => match[0]);

function validateTranslations(value: unknown, input: ProposalInput): Translation[] | null {
  if (!input.translationSources || !Array.isArray(value) || value.length !== input.translationSources.length) return null;
  const sources = new Map(input.translationSources.map(({ factId, text }) => [factId, text]));
  const translations = new Map<string, string>();
  for (const item of value) {
    if (!record(item) || Object.keys(item).some(key => key !== "factId" && key !== "text")) return null;
    const { factId, text } = item;
    if (typeof factId !== "string" || typeof text !== "string" || translations.has(factId)) return null;
    const source = sources.get(factId);
    if (!source || !text || text.length > 4000 || text.trim() !== text || /[\p{Cc}<>]|https?:\/\/|\S+@\S+\.\S+/iu.test(text) ||
      /^(?:[-*•▪◦‣]\s+|\d+[.)]\s+)/u.test(text) || hasPortugueseText(text) ||
      quantities(text).sort().join("|") !== quantities(source).sort().join("|")) return null;
    translations.set(factId, text);
  }
  return input.translationSources.map(({ factId }) => ({ factId, text: translations.get(factId)! }));
}

function knownIds(value: unknown, allowed: Set<string>, max: number): value is string[] {
  return Array.isArray(value) && value.length <= max && new Set(value).size === value.length &&
    value.every(id => typeof id === "string" && allowed.has(id));
}

export function validateProposal(value: unknown, input: ProposalInput, mode: "strict" | "provider" = "strict"): ProposalOutput | null {
  const discardInvalid = mode === "provider";
  if (!record(value) || Object.keys(value).some(key => !["schemaVersion", "requirements", "changes", "translations"].includes(key)) ||
    (value.schemaVersion !== 1 && value.schemaVersion !== proposalSchemaVersion && value.schemaVersion !== 3 && !isExternalProposal(value.schemaVersion)) ||
    !Array.isArray(value.requirements) || !Array.isArray(value.changes) ||
    (discardInvalid && !isExternalProposal(value.schemaVersion)) ||
    (!discardInvalid && (value.requirements.length > proposalLimits.requirements || value.changes.length > proposalLimits.changes))) return null;
  const localized = value.schemaVersion === englishProposalSchemaVersion;
  const translations = localized && input.language === "en" ? validateTranslations(value.translations, input) : null;
  if (localized ? !translations : value.translations !== undefined) return null;
  const translatedFacts = new Map(translations?.map(({ factId, text }) => [factId, text]));
  const authored = isExternalProposal(value.schemaVersion);
  const factIds = new Set(input.facts.map(fact => fact.id));
  const requirements = new Map<string, Requirement>();
  for (const item of value.requirements) {
    if (!record(item) || Object.keys(item).some(key => !["id", "priority", "quote", "state", "evidenceIds", "relatedEvidenceIds"].includes(key))) return null;
    const { id, priority, quote, state, evidenceIds, relatedEvidenceIds: related = [] } = item;
    const relatedEvidenceIds = authored && discardInvalid && state === "evidenced" ? [] : related;
    if (typeof id !== "string" || !/^r[1-9]\d?$/.test(id) || requirements.has(id) ||
      (priority !== "required" && priority !== "preferred" && priority !== "unspecified") ||
      typeof quote !== "string" || quote !== quote.trim() || !quote || quote.length > 500 || !input.description.includes(quote) ||
      (state !== "evidenced" && state !== "gap") || !knownIds(evidenceIds, factIds, 4) ||
      (state === "evidenced") !== (evidenceIds.length > 0) ||
      !knownIds(relatedEvidenceIds, factIds, 4) || (state === "evidenced" && relatedEvidenceIds.length > 0)) {
      if (discardInvalid) continue;
      return null;
    }
    if (requirements.size === proposalLimits.requirements) continue;
    requirements.set(id, { id, priority, quote, state, evidenceIds, ...(relatedEvidenceIds.length ? { relatedEvidenceIds } : {}) });
  }
  if (!requirements.size) return null;
  const proposal: ProposalOutput = { schemaVersion: value.schemaVersion, requirements: [...requirements.values()], changes: [], ...(translations ? { translations } : {}) };
  const requirementIds = new Set(requirements.keys());
  const { changes } = proposal;
  const modern = authored || value.schemaVersion === 3;
  const changedTargets = new Set<string>();
  let experienceRewrites = 0;
  for (const item of value.changes) {
    if (!record(item) || Object.keys(item).some(key => !["id", "operation", "factId", "requirementIds", ...(modern ? ["supportingFactIds"] : []), ...(authored ? ["replacement"] : [])].includes(key))) return null;
    const { id, operation, factId, requirementIds: links, supportingFactIds: supporting = [], replacement } = item;
    const supportingFactIds = authored && discardInvalid && Array.isArray(supporting)
      ? operation === "focus_summary" ? [...new Set(supporting.filter(source => source !== factId))] : []
      : supporting;
    if (typeof id !== "string" || !/^c[1-9]\d?$/.test(id) || changes.some(change => change.id === id) ||
      (operation !== "promote_fact" && (value.schemaVersion === 1 ||
        (operation !== "focus_summary" && operation !== "rewrite_fact" && (operation !== "include_imported_fact" || (discardInvalid && !authored))))) ||
      typeof factId !== "string" || !knownIds(links, requirementIds, 4) || !links.length ||
      !knownIds(supportingFactIds, factIds, 2) || supportingFactIds.includes(factId) ||
      (supportingFactIds.length > 0 && operation !== "focus_summary")) {
      if (discardInvalid) continue;
      return null;
    }
    if (changes.length === proposalLimits.changes) continue;
    const index = input.facts.findIndex(fact => fact.id === factId);
    const fact = input.facts[index];
    if (!fact) return null;
    const inclusion = operation === "include_imported_fact";
    const observation = isObservationFact(fact.id);
    if (inclusion !== Boolean(fact.fromImport)) {
      if (discardInvalid) continue;
      return null;
    }
    if (observation && (!authored || typeof replacement !== "string" || !replacement)) continue;
    const sources = [factId, ...supportingFactIds];
    const example = inclusion && fact.id.startsWith("example:");
    const writes = operation === "focus_summary" || operation === "rewrite_fact" ||
      (inclusion && (discardInvalid || replacement !== undefined));
    const authoredText = authored && writes && (discardInvalid || replacement !== undefined);
    const linkedEvidence = links.map(requirementId => {
      const requirement = requirements.get(requirementId);
      return [...(requirement?.evidenceIds ?? []), ...(example || authoredText ? requirement?.relatedEvidenceIds ?? [] : [])];
    });
    if (!linkedEvidence.every(ids => sources.some(source => ids.includes(source))) ||
      (!(authoredText && operation === "focus_summary") && !sources.every(source => linkedEvidence.some(ids => ids.includes(source))))) {
      if (discardInvalid) continue;
      return null;
    }
    const experienceRewrite = modern && operation === "rewrite_fact" && (fact.section === "experience" || fact.section === "projects");
    const target = inclusion ? observation ? fact.id : "imported" : operation === "focus_summary" ? "summary"
      : experienceRewrite ? factId : fact.section;
    if (changedTargets.has(target) || (experienceRewrite && experienceRewrites === 2) ||
      ((modern || input.model) && operation === "promote_fact" && fact.section !== "skills")) {
      if (value.schemaVersion === 1) return null;
      continue;
    }
    const sourceFacts = sources.flatMap(source => input.facts.find(item => item.id === source) ?? []);
    const original = operation === "focus_summary"
      ? input.facts.filter(item => item.section === "summary" && !item.fromImport).map(item => translatedFacts.get(item.id) ?? item.text).join(" ")
      : translatedFacts.get(factId) ?? fact.text;
    if (authored && writes && (
      (operation === "focus_summary" && !input.canReplaceSummary) ||
      sourceFacts.some(item => (!inclusion && item.fromImport) || !["summary", "experience", "other", "projects"].includes(item.section) ||
        /^#{1,4}\s/u.test(item.text) || resumeLine(item.section, item.text).kind === "heading") ||
      (operation === "rewrite_fact" && fact.section === "summary") ||
      (authoredText && (!authoredReplacement(replacement, sourceFacts.map(item => item.text), original, operation === "focus_summary") ||
        (localized && hasPortugueseText(replacement))))
    )) continue;
    if (authored && !writes && replacement !== undefined && replacement !== "") continue;
    const change: Change = { id, operation, factId, requirementIds: links,
      ...(supportingFactIds.length ? { supportingFactIds } : {}),
      ...(authored && writes && typeof replacement === "string" ? { replacement } : {}) };
    if (operation === "promote_fact") {
      if (input.facts.findIndex(other => other.section === fact.section && !other.fromImport) === index) {
        if (value.schemaVersion === 1) return null;
        continue;
      }
    } else if (!inclusion && !proposalTextReplacement(change, input, proposal)) {
      continue;
    }
    changedTargets.add(target);
    if (experienceRewrite) experienceRewrites++;
    changes.push(change);
  }
  return proposal;
}

type PresentedChange = { id: string; section: string; text: string } &
  ({ before: number; after: number } | { before: string; after: string; importedAddition?: true; exampleAddition?: true; observationAddition?: true });

export function presentProposal(proposal: ProposalOutput, input: ProposalInput, summary = "") {
  const facts = new Map(input.facts.map(fact => [fact.id, fact]));
  return {
    requirements: proposal.requirements.map(({ id, priority, quote, state, evidenceIds, relatedEvidenceIds }) => ({
      id, priority, quote, state, evidence: evidenceIds.flatMap(id => facts.get(id)?.text ?? []),
      ...(relatedEvidenceIds?.length ? { relatedEvidence: relatedEvidenceIds.flatMap(id => facts.get(id)?.text ?? []) } : {}),
    })),
    changes: proposal.changes.flatMap<PresentedChange>(change => {
      const fact = facts.get(change.factId);
      if (!fact) return [];
      if (change.operation === "include_imported_fact") {
        const example = fact.id.startsWith("example:");
        const observation = isObservationFact(fact.id);
        return [{ id: change.id, section: observation ? "Experiência complementar" : example ? "Projetos e experiências" : proposalSections[fact.section], text: fact.text,
          before: "", after: importedFactText(change, fact, input, proposal.requirements), importedAddition: true,
          ...(example ? { exampleAddition: true } : {}), ...(observation ? { observationAddition: true } : {}) }];
      }
      const position = input.facts.filter(item => item.section === fact.section).findIndex(item => item.id === fact.id) + 1;
      if (change.operation === "promote_fact") return [{ id: change.id, section: proposalSections[fact.section], text: fact.text, before: position, after: 1 }];
      const text = proposalTextReplacement(change, input, proposal);
      if (!text) return [];
      const summaryChange = change.operation === "focus_summary";
      return [{ id: change.id, section: proposalSections[summaryChange ? "summary" : fact.section],
        text: [fact.text, ...(change.supportingFactIds ?? []).flatMap(id => facts.get(id)?.text ?? [])].join("\n"),
        before: summaryChange ? summary : fact.text, after: text }];
    }),
  };
}

export type ProposalPreview = ReturnType<typeof presentProposal>;
