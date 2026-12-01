import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { resumeDocument, resumeVersionBucket } from "../../domain/export";
import { isRevisionId, maxResumeFileBytes, resumeMediaTypes } from "../../domain/resume";
import { readReviewContent } from "../../domain/review";
import { parseApprovedVersion } from "../proposals/review";

const versionFields = "id, job_id, proposal_id, review_id, version_number, render_status, approved_hash";

export async function findVersion(db: SupabaseClient, id: string) {
  return db.from("resume_versions").select(versionFields).eq("id", id).maybeSingle();
}

export async function versionStatus(db: SupabaseClient, id: string) {
  const row = await findVersion(db, id);
  const version = parseApprovedVersion(row.data);
  return row.error ? { status: "failed" } : version ? { status: "ok", version } : { status: "unavailable" };
}

export const artifactHash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export async function renderVersion(db: SupabaseClient, writer: SupabaseClient, userId: string, id: string) {
  const version = await findVersion(db, id);
  if (version.error) return { status: "failed" };
  if (!version.data) return { status: "unavailable" };
  const claim = await writer.rpc("claim_resume_render", { p_user_id: userId, p_version_id: id });
  if (claim.error || !claim.data) return { status: "failed" };
  if (claim.data.status === "unavailable") return { status: "unavailable" };
  if (claim.data.status === "ready" || claim.data.status === "rendering") return versionStatus(db, id);
  if (claim.data.status !== "claimed" || !isRevisionId(claim.data.attemptId)) return { status: "failed" };

  const attempt = { p_user_id: userId, p_version_id: id, p_attempt_id: claim.data.attemptId };
  let failure = "render_failed";
  try {
    const [saved, proposal] = await Promise.all([
      db.from("proposal_reviews").select("review_hash, content_json, template_version")
        .eq("id", version.data.review_id).eq("proposal_id", version.data.proposal_id).maybeSingle(),
      db.from("adaptation_proposals").select("language, schema_version").eq("id", version.data.proposal_id).maybeSingle(),
    ]);
    const content = readReviewContent(saved.data?.content_json);
    const document = content && saved.data && !saved.error && !proposal.error && saved.data.review_hash === version.data.approved_hash
      ? resumeDocument(content, saved.data.template_version, proposal.data?.language, proposal.data?.schema_version) : null;
    if (!document) throw new Error();
    const { renderDocx, renderPdf } = await import("./renderers");
    const [pdf, docx] = await Promise.all([renderPdf(document), renderDocx(document)]);
    if ([pdf, docx].some(bytes => !bytes.length || bytes.length > maxResumeFileBytes)) throw new Error();

    failure = "upload_failed";
    const prefix = `${userId}/versions/${id}/${attempt.p_attempt_id}`;
    const bucket = writer.storage.from(resumeVersionBucket);
    const pdfUpload = await bucket.upload(`${prefix}/pdf`, pdf, { contentType: resumeMediaTypes.pdf, upsert: false });
    if (pdfUpload.error) throw new Error();
    const docxUpload = await bucket.upload(`${prefix}/docx`, docx, { contentType: resumeMediaTypes.docx, upsert: false });
    if (docxUpload.error) throw new Error();

    failure = "publish_failed";
    const result = await writer.rpc("publish_resume_render", { ...attempt,
      p_pdf_sha: artifactHash(pdf), p_pdf_bytes: pdf.length, p_docx_sha: artifactHash(docx), p_docx_bytes: docx.length });
    if (result.error || !result.data) throw new Error();
    return versionStatus(db, id);
  } catch {
    await writer.rpc("fail_resume_render", { ...attempt, p_failure: failure });
    return versionStatus(db, id);
  }
}
