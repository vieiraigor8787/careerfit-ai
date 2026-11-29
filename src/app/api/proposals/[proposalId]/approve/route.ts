import { parseApprovalRequest } from "../../../../../domain/review";
import { approvedVersionFields, parseApprovedVersion, readReviewMutation, reviewResponse } from "../../../../../server/proposals/review";

export const runtime = "nodejs";

export async function POST(http: Request, { params }: { params: Promise<{ proposalId: string }> }) {
  const request = await readReviewMutation(http, params);
  if (request instanceof Response) return request;
  const approval = parseApprovalRequest(request.body);
  if (!approval) return reviewResponse("invalid");

  const { data, error } = await request.db.rpc("approve_proposal_review", {
    p_proposal_id: request.proposalId, p_review_id: approval.reviewId, p_review_hash: approval.reviewHash, p_key: approval.idempotencyKey,
  });
  if (error || !data) return reviewResponse("failed");
  if (data.status !== "approved") return reviewResponse(data.status);
  const saved = await request.db.from("resume_versions").select(approvedVersionFields).eq("id", data.versionId).maybeSingle();
  const version = parseApprovedVersion(saved.data);
  return version ? reviewResponse("approved", { version }) : reviewResponse("failed");
}
