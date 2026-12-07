import { importedFactText, proposalLimits, proposalTextReplacement, type ProposalInput, type ProposalOutput } from "./proposal";
import { isObservationFact } from "./proposal-observations";
import { isRevisionId, parseResumeContent, storedResumeFields, type ResumeContent } from "./resume";
import { englishResumeDetails, resumeHasPortuguese } from "./resume-language";

const changeId = /^c[1-9]\d?$/;
export const isReviewHash = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

export function parseAcceptedIds(value: unknown): string[] | null {
  return Array.isArray(value) && value.length <= proposalLimits.changes && new Set(value).size === value.length &&
    value.every(id => typeof id === "string" && changeId.test(id)) ? value : null;
}

export function parseReviewRequest(value: unknown) {
  if (!value || typeof value !== "object" || !("acceptedIds" in value) || !("expectedReviewId" in value)) return null;
  const acceptedIds = parseAcceptedIds(value.acceptedIds);
  const expectedReviewId = value.expectedReviewId;
  return acceptedIds && (expectedReviewId === null || isRevisionId(expectedReviewId)) ? { acceptedIds, expectedReviewId } : null;
}

export function parseApprovalRequest(value: unknown) {
  if (!value || typeof value !== "object" || !("reviewId" in value) || !("reviewHash" in value) || !("idempotencyKey" in value)) return null;
  const { reviewId, reviewHash, idempotencyKey } = value;
  return isRevisionId(reviewId) && isReviewHash(reviewHash) && isRevisionId(idempotencyKey) ? { reviewId, reviewHash, idempotencyKey } : null;
}

export type SavedReview = { id: string; number: number; hash: string; acceptedIds: string[]; content: ResumeContent; templateVersion: string };
export type ApprovedVersion = { id: string; number: number; status: "pending" | "rendering" | "ready" | "failed" };

export function readReviewContent(value: unknown): ResumeContent | null {
  const parsed = parseResumeContent(value);
  if (!parsed) return null;
  const stored = value as ResumeContent;
  for (const { key } of storedResumeFields) {
    if (typeof parsed[key] === "string") parsed[key] = stored[key]!;
  }
  return parsed;
}

export function consolidateReview(base: ResumeContent, input: ProposalInput, output: ProposalOutput, accepted: string[]) {
  if (!parseAcceptedIds(accepted)) return null;
  const changes = output.changes.filter(change => accepted.includes(change.id));
  if (changes.length !== accepted.length) return null;
  const content = { ...base };
  const targets = new Set<string>();
  const additions: { section: typeof input.facts[number]["section"]; text: string }[] = [];
  const linePrefix = /^\s*(?:[-*•▪◦‣]\s*|\d+[.)]\s+)?/u;

  for (const { factId, text } of output.translations ?? []) {
    if (factId === "professionalTitle") {
      content.professionalTitle = text;
      continue;
    }
    const fact = input.facts.find(item => item.id === factId && !item.fromImport);
    if (!fact) return null;
    const line = Number(factId.split(":")[1]) - 1;
    const original = base[fact.section]?.split("\n")[line];
    if (original?.trim() !== fact.text) return null;
    const lines = content[fact.section]!.split("\n");
    lines[line] = (original.match(linePrefix)?.[0] ?? "") + text;
    content[fact.section] = lines.join("\n");
  }

  for (const change of changes) {
    const target = input.facts.find(fact => fact.id === change.factId);
    if (!target) return null;
    if (change.operation === "include_imported_fact") {
      const observation = isObservationFact(target.id);
      const key = observation ? target.id : "imported";
      if (!target.fromImport || targets.has(key) || (observation && !change.replacement)) return null;
      targets.add(key);
      const text = importedFactText(change, target, input, output.requirements);
      additions.push({ section: target.section, text: observation ? `- ${text}` : text });
      continue;
    }
    if (target.fromImport) return null;
    const section = change.operation === "focus_summary" ? "summary" : target.section;
    const targetKey = output.schemaVersion >= 3 && change.operation === "rewrite_fact" &&
      (section === "experience" || section === "projects") ? target.id : section;
    if (targets.has(targetKey)) return null;
    targets.add(targetKey);
    const lines = (content[target.section] ?? "").split("\n");
    if (change.operation !== "promote_fact") {
      const line = Number(target.id.split(":")[1]) - 1;
      const replacement = proposalTextReplacement(change, input, output);
      if (!replacement || !Number.isSafeInteger(line) || (base[target.section] ?? "").split("\n")[line]?.trim() !== target.text) return null;
      if (change.operation === "focus_summary") {
        const originalSummary = base.summary.split("\n").map(value => value.trim()).filter(Boolean);
        const summaryFacts = input.facts.filter(fact => fact.section === "summary" && !fact.fromImport);
        if (originalSummary.length !== summaryFacts.length || originalSummary.some((value, index) => value !== summaryFacts[index].text)) return null;
        content.summary = replacement;
      } else {
        const prefix = change.replacement || output.translations ? lines[line].match(linePrefix)?.[0]
          : lines[line].match(/^\s*/u)?.[0];
        lines[line] = (prefix ?? "") + replacement;
        content[target.section] = lines.join("\n");
      }
      continue;
    }
    const positions = input.facts.filter(fact => fact.section === target.section && !fact.fromImport).map(fact => {
      const line = Number(fact.id.split(":")[1]) - 1;
      return Number.isSafeInteger(line) && base[target.section]?.split("\n")[line]?.trim() === fact.text ? line : -1;
    });
    const from = positions.indexOf(Number(target.id.split(":")[1]) - 1);
    if (positions.includes(-1) || from < 1) return null;
    const excerpts = positions.map(position => lines[position]);
    const [moved] = excerpts.splice(from, 1);
    excerpts.unshift(moved);
    positions.forEach((position, index) => { lines[position] = excerpts[index]; });
    content[target.section] = lines.join("\n");
  }

  for (const { section, text } of additions) content[section] = [content[section], text].filter(Boolean).join("\n");
  if (output.translations && content.modelVersion) {
    for (const section of ["experience", "projects", "education"] as const) {
      const text = content[section];
      if (text) content[section] = englishResumeDetails(text);
    }
  }
  if (input.language === "en" && resumeHasPortuguese(content)) return null;
  return parseResumeContent(content) ? { acceptedIds: changes.map(change => change.id), content } : null;
}
