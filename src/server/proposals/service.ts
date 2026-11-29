import type { SupabaseClient } from "@supabase/supabase-js";
import {
  prepareProposalInput, presentProposal, proposalLimits, proposalPromptVersion, proposalSchemaVersion, validateProposal,
  type ProposalInput, type ProposalRequest,
} from "../../domain/proposal";
import { isRevisionId, parseResumeContent } from "../../domain/resume";
import type { AdaptationProvider } from "./provider";

export async function runProvider(input: ProposalInput, provider: AdaptationProvider) {
  try {
    const result = await provider.generate(input, { signal: AbortSignal.timeout(proposalLimits.seconds * 1000), schemaVersion: proposalSchemaVersion });
    const output = validateProposal(result, input);
    return output ? { output, failure: null } : { output: null, failure: "invalid_output" as const };
  } catch {
    return { output: null, failure: "generation_failed" as const };
  }
}

export async function requestProposal({ db, writer, provider, userId, jobId, request }: {
  db: SupabaseClient; writer: SupabaseClient; provider: AdaptationProvider; userId: string; jobId: string; request: ProposalRequest;
}) {
  const [snapshot, revision] = await Promise.all([
    db.from("job_snapshots").select("description_text").eq("job_id", jobId).eq("id", request.snapshotId).maybeSingle(),
    db.from("resume_base_revisions").select("content_json").eq("id", request.baseRevisionId).maybeSingle(),
  ]);
  if (snapshot.error || revision.error) return { status: "unconfigured" };
  if (!snapshot.data || !revision.data) return { status: "unavailable" };
  const base = parseResumeContent(revision.data.content_json);
  if (!base) return { status: "unavailable" };
  if (snapshot.data.description_text.length > proposalLimits.description) return { status: "too_long" };
  const input = prepareProposalInput(base, snapshot.data.description_text, request.language);
  if (!input.facts.length) return { status: "no_facts" };

  const reservation = await writer.rpc("reserve_adaptation_proposal", {
    p_user_id: userId, p_job_id: jobId, p_snapshot_id: request.snapshotId, p_revision_id: request.baseRevisionId,
    p_key: request.idempotencyKey, p_language: request.language, p_provider: provider.provider, p_model: provider.model,
    p_prompt_version: proposalPromptVersion, p_schema_version: proposalSchemaVersion,
  });
  if (reservation.error || !reservation.data) return { status: "unconfigured" };
  if (reservation.data.status === "ready" && isRevisionId(reservation.data.proposalId)) {
    const saved = await db.from("adaptation_proposals").select("output_json").eq("id", reservation.data.proposalId).maybeSingle();
    const output = validateProposal(saved.data?.output_json, input);
    return output ? { status: "ready", proposalId: reservation.data.proposalId, preview: presentProposal(output, input) } : { status: "unavailable" };
  }
  if (reservation.data.status !== "reserved" || !isRevisionId(reservation.data.requestId)) {
    const status: unknown = reservation.data.status;
    return { status: ["pending", "conflict", "unavailable", "limited", "expired", "invalid_output", "generation_failed"]
      .find(item => item === status) ?? "generation_failed" };
  }

  const result = await runProvider(input, provider);
  const saved = await writer.rpc("complete_adaptation_proposal", {
    p_user_id: userId, p_request_id: reservation.data.requestId, p_output: result.output, p_failure: result.failure,
  });
  if (saved.error) return { status: "retry" };
  if (!result.output) return { status: result.failure };
  if (!isRevisionId(saved.data)) return { status: "expired" };
  return { status: "ready", proposalId: saved.data, preview: presentProposal(result.output, input) };
}
