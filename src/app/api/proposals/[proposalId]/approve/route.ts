import { parseApprovalRequest, readReviewContent } from "../../../../../domain/review";
import { resumeHasPortuguese } from "../../../../../domain/resume-language";
import { approvedVersionFields, parseApprovedVersion, readReviewMutation, reviewResponse } from "../../../../../server/proposals/review";

export const runtime = "nodejs";

export async function POST(http: Request, { params }: { params: Promise<{ proposalId: string }> }) {
  const request = await readReviewMutation(http, params);
  if (request instanceof Response) return request;
  const approval = parseApprovalRequest(request.body);
  if (!approval) return reviewResponse("invalid");

  const proposal = await request.db.from("adaptation_proposals").select("language").eq("id", request.proposalId).maybeSingle();
  if (proposal.error) return reviewResponse("failed");
  if (proposal.data?.language === "en") {
    const review = await request.db.from("proposal_reviews").select("content_json").eq("id", approval.reviewId)
      .eq("proposal_id", request.proposalId).maybeSingle();
    if (review.error) return reviewResponse("failed");
    const content = readReviewContent(review.data?.content_json);
    if (content && resumeHasPortuguese(content)) {
      const published = await request.db.from("resume_versions").select("id").eq("review_id", approval.reviewId).maybeSingle();
      if (published.error) return reviewResponse("failed");
      if (!published.data) return reviewResponse("invalid");
    }
  }

  const { data, error } = await request.db.rpc("approve_proposal_review", {
    p_proposal_id: request.proposalId, p_review_id: approval.reviewId, p_review_hash: approval.reviewHash, p_key: approval.idempotencyKey,
  });
  if (error || !data) return reviewResponse("failed");
  if (data.status !== "approved") return reviewResponse(data.status);
  const saved = await request.db.from("resume_versions").select(approvedVersionFields).eq("id", data.versionId).maybeSingle();
  const version = parseApprovedVersion(saved.data);
  return version ? reviewResponse("approved", { version }) : reviewResponse("failed");
}
