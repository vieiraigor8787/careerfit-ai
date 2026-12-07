import type { SupabaseClient } from "@supabase/supabase-js";
import { isResumeTemplate } from "../../domain/export";
import { englishProposalSchemaVersion, prepareProposalInput, proposalPromptVersion, validateProposal } from "../../domain/proposal";
import { parseObservations } from "../../domain/proposal-observations";
import { isRevisionId, organizeImportedCopy, parseResumeContent, parseResumeExamples } from "../../domain/resume";
import { isReviewHash, parseAcceptedIds, readReviewContent, type ApprovedVersion, type SavedReview } from "../../domain/review";
import { isSameOriginRequest, readLimitedBody } from "../request";
import { getSessionClient } from "../supabase";
import { openRouterPromptVersion, prepareExternalInput } from "./openrouter";

export const savedReviewFields = "id, revision_number, review_hash, accepted_ids, content_json, template_version";
export const approvedVersionFields = "id, version_number, render_status";
const filteredExternalVersions = new Set(["openrouter-v7", "openrouter-v8", "openrouter-v9", "openrouter-v10", "openrouter-v11", openRouterPromptVersion]);
const exampleVersions = new Set([proposalPromptVersion, "openrouter-v8", "openrouter-v9", "openrouter-v10", "openrouter-v11", openRouterPromptVersion]);
const organizedBaseVersions = new Set(["proposal-v3", proposalPromptVersion, "openrouter-v6", ...filteredExternalVersions]);

export function parseSavedReview(data: Record<string, unknown> | null): SavedReview | null {
  if (!data) return null;
  const { id, revision_number, review_hash, template_version } = data;
  const acceptedIds = parseAcceptedIds(data.accepted_ids);
  const content = readReviewContent(data.content_json);
  if (!isRevisionId(id) || typeof revision_number !== "number" || !isReviewHash(review_hash) ||
    !acceptedIds || !content || !isResumeTemplate(template_version)) return null;
  return { id, number: revision_number, hash: review_hash, acceptedIds, content, templateVersion: template_version };
}

export function parseApprovedVersion(data: Record<string, unknown> | null): ApprovedVersion | null {
  if (!data) return null;
  const { id, version_number, render_status } = data;
  if (!isRevisionId(id) || typeof version_number !== "number" ||
    (render_status !== "pending" && render_status !== "rendering" && render_status !== "ready" && render_status !== "failed")) return null;
  return { id, number: version_number, status: render_status };
}

export async function getReviewMaterial(db: SupabaseClient, proposalId: string) {
  const { data: proposal, error } = await db.from("adaptation_proposals").select(
    "job_id, job_snapshot_id, base_id, base_revision_id, language, provider, prompt_version, schema_version, output_json, observations",
  ).eq("id", proposalId).maybeSingle();
  if (error) return { status: "failed" as const };
  if (!proposal) return { status: "unavailable" as const };

  const [snapshot, revision] = await Promise.all([
    db.from("job_snapshots").select("title, description_text").eq("id", proposal.job_snapshot_id).eq("job_id", proposal.job_id).maybeSingle(),
    db.from("resume_base_revisions").select("content_json").eq("id", proposal.base_revision_id).eq("base_id", proposal.base_id).maybeSingle(),
  ]);
  if (snapshot.error || revision.error) return { status: "failed" as const };
  const savedBase = parseResumeContent(revision.data?.content_json);
  if (!savedBase || !snapshot.data) return { status: "unavailable" as const };
  const { content: base, importedEvidence } = organizedBaseVersions.has(proposal.prompt_version) ? organizeImportedCopy(savedBase)
    : { content: savedBase, importedEvidence: [] };

  const examples = exampleVersions.has(proposal.prompt_version)
    ? parseResumeExamples(revision.data?.content_json?.examples) : "";
  const observations = parseObservations(proposal.observations);
  if (!observations) return { status: "unavailable" as const };
  const prepared = prepareProposalInput(base, snapshot.data.description_text, proposal.language, importedEvidence, examples, observations);
  const input = proposal.provider === "openrouter" ? prepareExternalInput(prepared, base, filteredExternalVersions.has(proposal.prompt_version),
    proposal.schema_version === englishProposalSchemaVersion) : prepared;
  const output = validateProposal(proposal.output_json, input);
  if (!output) return { status: "unavailable" as const };
  return { status: "ready" as const, proposal, jobTitle: snapshot.data.title as string, base, input, output, observations, organizedImport: base !== savedBase };
}

const codes: Record<string, number> = { saved: 200, approved: 200, invalid: 400, unauthorized: 401, forbidden: 403,
  unavailable: 404, conflict: 409, too_large: 413, failed: 503 };

export function reviewResponse(status: string, result = {}) {
  return Response.json({ status, ...result }, { status: codes[status] ?? 503, headers: { "Cache-Control": "private, no-store" } });
}

export async function readReviewMutation(http: Request, params: Promise<{ proposalId: string }>) {
  if (!isSameOriginRequest(http)) return reviewResponse("forbidden");
  const db = await getSessionClient(true);
  if (!db) return reviewResponse("unauthorized");
  const identity = await db.auth.getUser();
  if (identity.error || !identity.data.user || identity.data.user.is_anonymous) return reviewResponse("unauthorized");
  const { proposalId } = await params;
  if (!isRevisionId(proposalId) || http.headers.get("content-type") !== "application/json") return reviewResponse("invalid");
  try {
    const bytes = await readLimitedBody(http, 4096);
    if (!bytes) return reviewResponse("too_large");
    const body: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    return { db, userId: identity.data.user.id, proposalId, body };
  } catch { return reviewResponse("invalid"); }
}
