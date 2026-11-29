import { isRevisionId, type ResumeContent } from "./resume";

export const proposalSchemaVersion = 1;
export const proposalPromptVersion = "proposal-v1";
export const proposalLimits = { description: 20000, requirements: 24, changes: 5, seconds: 30 } as const;
export const proposalSections = {
  summary: "Resumo", experience: "Experiência", education: "Formação", skills: "Competências", other: "Texto do currículo",
} as const;

export type ProposalLanguage = "pt-BR" | "en";
type Section = keyof typeof proposalSections;
type Fact = { id: string; section: Section; text: string };
export type ProposalInput = { language: ProposalLanguage; description: string; facts: Fact[] };
export type ProposalRequest = { snapshotId: string; baseRevisionId: string; idempotencyKey: string; language: ProposalLanguage; externalConsent?: boolean };
type Requirement = { id: string; priority: "required" | "preferred" | "unspecified"; quote: string; state: "evidenced" | "gap"; evidenceIds: string[]; relatedEvidenceIds?: string[] };
type Change = { id: string; operation: "promote_fact"; factId: string; requirementIds: string[] };
export type ProposalOutput = { schemaVersion: 1; requirements: Requirement[]; changes: Change[] };

export function parseProposalRequest(value: unknown): ProposalRequest | null {
  if (!record(value)) return null;
  const { snapshotId, baseRevisionId, idempotencyKey, language, externalConsent } = value;
  if (!isRevisionId(snapshotId) || !isRevisionId(baseRevisionId) || !isRevisionId(idempotencyKey) ||
    (language !== "pt-BR" && language !== "en") || (externalConsent !== undefined && typeof externalConsent !== "boolean")) return null;
  return { snapshotId, baseRevisionId, idempotencyKey, language, ...(externalConsent === undefined ? {} : { externalConsent }) };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function prepareProposalInput(base: ResumeContent, description: string, language: ProposalLanguage): ProposalInput {
  const facts: Fact[] = [];
  for (const section of Object.keys(proposalSections) as Section[]) {
    const lines = base[section].split("\n");
    for (const [index, value] of lines.entries()) {
      const text = value.trim();
      if (!text || [base.name, base.email].some(contact => contact && text.toLowerCase().includes(contact.toLowerCase())) ||
        /\b[^\s@]+@[^\s@]+\.[^\s@]+|https?:\/\/|www\.|(?:\+\d{1,3}\s*)?(?:\(\d{2,3}\)\s*)?\d{4,5}[- .]\d{4}\b/i.test(text)) continue;
      facts.push({ id: `${section}:${index + 1}`, section, text });
    }
  }
  return { language, description, facts };
}

function knownIds(value: unknown, allowed: Set<string>, max: number): value is string[] {
  return Array.isArray(value) && value.length <= max && new Set(value).size === value.length &&
    value.every(id => typeof id === "string" && allowed.has(id));
}

export function validateProposal(value: unknown, input: ProposalInput): ProposalOutput | null {
  if (!record(value) || Object.keys(value).some(key => !["schemaVersion", "requirements", "changes"].includes(key)) ||
    value.schemaVersion !== proposalSchemaVersion || !Array.isArray(value.requirements) ||
    !value.requirements.length || value.requirements.length > proposalLimits.requirements ||
    !Array.isArray(value.changes) || value.changes.length > proposalLimits.changes) return null;
  const factIds = new Set(input.facts.map(fact => fact.id));
  const requirements = new Map<string, Requirement>();
  for (const item of value.requirements) {
    if (!record(item) || Object.keys(item).some(key => !["id", "priority", "quote", "state", "evidenceIds", "relatedEvidenceIds"].includes(key))) return null;
    const { id, priority, quote, state, evidenceIds, relatedEvidenceIds = [] } = item;
    if (typeof id !== "string" || !/^r[1-9]\d?$/.test(id) || requirements.has(id) ||
      (priority !== "required" && priority !== "preferred" && priority !== "unspecified") ||
      typeof quote !== "string" || quote !== quote.trim() || !quote || quote.length > 500 || !input.description.includes(quote) ||
      (state !== "evidenced" && state !== "gap") || !knownIds(evidenceIds, factIds, 4) ||
      (state === "evidenced") !== (evidenceIds.length > 0) ||
      !knownIds(relatedEvidenceIds, factIds, 4) || (state === "evidenced" && relatedEvidenceIds.length > 0)) return null;
    requirements.set(id, { id, priority, quote, state, evidenceIds, ...(relatedEvidenceIds.length ? { relatedEvidenceIds } : {}) });
  }
  const requirementIds = new Set(requirements.keys());
  const changes: Change[] = [];
  const changedSections = new Set<Section>();
  for (const item of value.changes) {
    if (!record(item) || Object.keys(item).some(key => !["id", "operation", "factId", "requirementIds"].includes(key))) return null;
    const { id, operation, factId, requirementIds: links } = item;
    if (typeof id !== "string" || !/^c[1-9]\d?$/.test(id) || changes.some(change => change.id === id) || operation !== "promote_fact" ||
      typeof factId !== "string" || !knownIds(links, requirementIds, 4) || !links.length ||
      !links.every(requirementId => requirements.get(requirementId)?.evidenceIds.includes(factId))) return null;
    const index = input.facts.findIndex(fact => fact.id === factId);
    const fact = input.facts[index];
    if (!fact || changedSections.has(fact.section) || input.facts.findIndex(other => other.section === fact.section) === index) return null;
    changedSections.add(fact.section);
    changes.push({ id, operation, factId, requirementIds: links });
  }
  return { schemaVersion: proposalSchemaVersion, requirements: [...requirements.values()], changes };
}

export function presentProposal(proposal: ProposalOutput, input: ProposalInput) {
  const facts = new Map(input.facts.map(fact => [fact.id, fact]));
  return {
    requirements: proposal.requirements.map(({ id, priority, quote, state, evidenceIds, relatedEvidenceIds }) => ({
      id, priority, quote, state, evidence: evidenceIds.flatMap(id => facts.get(id)?.text ?? []),
      ...(relatedEvidenceIds?.length ? { relatedEvidence: relatedEvidenceIds.flatMap(id => facts.get(id)?.text ?? []) } : {}),
    })),
    changes: proposal.changes.flatMap(({ id, factId }) => {
      const fact = facts.get(factId);
      if (!fact) return [];
      const before = input.facts.filter(item => item.section === fact.section).findIndex(item => item.id === factId) + 1;
      return [{ id, section: proposalSections[fact.section], text: fact.text, before, after: 1 }];
    }),
  };
}

export type ProposalPreview = ReturnType<typeof presentProposal>;
