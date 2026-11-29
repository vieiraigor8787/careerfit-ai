import { proposalLimits, type ProposalInput, type ProposalOutput } from "./proposal";
import { isRevisionId, parseResumeContent, resumeFields, type ResumeContent } from "./resume";

export const reviewTemplateVersion = "ats-standard-v1";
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

export type SavedReview = { id: string; number: number; hash: string; acceptedIds: string[]; content: ResumeContent };
export type ApprovedVersion = { id: string; number: number; status: "pending" | "rendering" | "ready" | "failed" };

export function readReviewContent(value: unknown): ResumeContent | null {
  if (!parseResumeContent(value)) return null;
  const stored = value as ResumeContent;
  return Object.fromEntries(resumeFields.map(({ key }) => [key, stored[key]])) as ResumeContent;
}

export function consolidateReview(base: ResumeContent, input: ProposalInput, output: ProposalOutput, accepted: string[]) {
  if (!parseAcceptedIds(accepted)) return null;
  const changes = output.changes.filter(change => accepted.includes(change.id));
  if (changes.length !== accepted.length) return null;
  const content = { ...base };
  const sections = new Set<string>();

  for (const change of changes) {
    const target = input.facts.find(fact => fact.id === change.factId);
    if (!target || sections.has(target.section)) return null;
    sections.add(target.section);
    const lines = content[target.section].split("\n");
    const positions = input.facts.filter(fact => fact.section === target.section).map(fact => {
      const line = Number(fact.id.split(":")[1]) - 1;
      return Number.isSafeInteger(line) && lines[line]?.trim() === fact.text ? line : -1;
    });
    const from = positions.indexOf(Number(target.id.split(":")[1]) - 1);
    if (positions.includes(-1) || from < 1) return null;
    const excerpts = positions.map(position => lines[position]);
    const [moved] = excerpts.splice(from, 1);
    excerpts.unshift(moved);
    positions.forEach((position, index) => { lines[position] = excerpts[index]; });
    content[target.section] = lines.join("\n");
  }

  return { acceptedIds: changes.map(change => change.id), content };
}
