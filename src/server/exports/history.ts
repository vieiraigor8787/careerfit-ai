import type { SupabaseClient } from "@supabase/supabase-js";
import type { ApprovedVersion } from "../../domain/review";

type ResumeHistoryItem = {
  id: string;
  version_number: number;
  proposal_id: string;
  approved_at: string;
  render_status: ApprovedVersion["status"];
  proposal: {
    snapshot: { id: string; snapshot_number: number } | null;
    base: { revision_number: number } | null;
  } | null;
  review: { revision_number: number; template_version: string } | null;
};

const historyPageSize = 10;
const fields = `id, version_number, proposal_id, approved_at, render_status,
  proposal:adaptation_proposals(snapshot:job_snapshots(id, snapshot_number), base:resume_base_revisions(revision_number)),
  review:proposal_reviews(revision_number, template_version)`;

export async function loadResumeHistory(db: SupabaseClient, jobId: string, before: number | null) {
  const query = db.from("resume_versions").select(fields).eq("job_id", jobId);
  if (before !== null) query.lt("version_number", before);
  const { data, error } = await query.order("version_number", { ascending: false }).limit(historyPageSize + 1)
    .overrideTypes<ResumeHistoryItem[], { merge: false }>();

  if (error) return { status: "unavailable" as const };
  const items = data.slice(0, historyPageSize);
  const nextCursor = data.length > historyPageSize ? items.at(-1)?.version_number : undefined;
  return { status: "ready" as const, items, nextCursor };
}
