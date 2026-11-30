import { reviewTemplateForLanguage } from "../../../../../domain/export";
import { consolidateReview, parseReviewRequest } from "../../../../../domain/review";
import { getServiceClient } from "../../../../../server/supabase";
import { getReviewMaterial, parseSavedReview, readReviewMutation, reviewResponse, savedReviewFields } from "../../../../../server/proposals/review";

export const runtime = "nodejs";

export async function POST(http: Request, { params }: { params: Promise<{ proposalId: string }> }) {
  const request = await readReviewMutation(http, params);
  if (request instanceof Response) return request;
  const selection = parseReviewRequest(request.body);
  if (!selection) return reviewResponse("invalid");
  const material = await getReviewMaterial(request.db, request.proposalId);
  if (material.status !== "ready") return reviewResponse(material.status);
  const consolidated = consolidateReview(material.base, material.input, material.output, selection.acceptedIds);
  if (!consolidated) return reviewResponse("invalid");
  const writer = getServiceClient();
  if (!writer) return reviewResponse("failed");

  const { data, error } = await writer.rpc("save_proposal_review", {
    p_user_id: request.userId, p_proposal_id: request.proposalId, p_expected_review_id: selection.expectedReviewId,
    p_accepted_ids: consolidated.acceptedIds, p_content: consolidated.content,
    p_template_version: reviewTemplateForLanguage(material.input.language),
  });
  if (error || !data) return reviewResponse("failed");
  if (data.status !== "saved") return reviewResponse(data.status);
  const saved = await request.db.from("proposal_reviews").select(savedReviewFields).eq("id", data.reviewId).maybeSingle();
  const review = parseSavedReview(saved.data);
  return review ? reviewResponse("saved", { review }) : reviewResponse("failed");
}
