import type { SupabaseClient } from "@supabase/supabase-js";
import { addTextChanges, groundExternalProposal } from "../../domain/evidence";
import {
  englishProposalSchemaVersion, externalProposalSchemaVersion, prepareProposalInput, presentProposal, proposalLimits, proposalPromptVersion, proposalSchemaVersion, validateProposal,
  type ProposalInput, type ProposalRequest,
} from "../../domain/proposal";
import { isRevisionId, organizeImportedCopy, parseResumeContent, parseResumeExamples } from "../../domain/resume";
import { isObservationFact } from "../../domain/proposal-observations";
import { resumeHasPortuguese } from "../../domain/resume-language";
import { consolidateReview } from "../../domain/review";
import { externalInputFits, openRouterPromptVersion, openRouterTimeoutSeconds, prepareExternalInput } from "./openrouter";
import { ProviderError, supplementLiteralRequirements, type AdaptationProvider, type ProviderUsage } from "./provider";

function schemaFor(provider: AdaptationProvider, input: ProposalInput) {
  if (provider.provider !== "openrouter") return proposalSchemaVersion;
  return input.translationSources ? englishProposalSchemaVersion : externalProposalSchemaVersion;
}

function mergeUsage(first?: ProviderUsage, second?: ProviderUsage): ProviderUsage | undefined {
  if (!first || !second) return first ?? second;
  const sum = (a: number | null, b: number | null) => a === null || b === null ? null : a + b;
  return { resolvedModel: first.resolvedModel, inputTokens: sum(first.inputTokens, second.inputTokens),
    outputTokens: sum(first.outputTokens, second.outputTokens), costUsd: sum(first.costUsd, second.costUsd) };
}

export async function runProvider(input: ProposalInput, provider: AdaptationProvider) {
  const started = performance.now();
  const metrics = (outcome: string, usage?: ProviderUsage) => ({
    outcome, elapsedMs: Math.round(performance.now() - started),
    resolvedModel: usage?.resolvedModel ?? null, inputTokens: usage?.inputTokens ?? null,
    outputTokens: usage?.outputTokens ?? null, costUsd: usage?.costUsd ?? null,
  });
  let usage: ProviderUsage | undefined;
  try {
    const timeoutSeconds = provider.provider === "openrouter" ? openRouterTimeoutSeconds : proposalLimits.seconds;
    const schemaVersion = schemaFor(provider, input);
    const signal = AbortSignal.timeout(timeoutSeconds * 1000);
    const result = await provider.generate(input, { signal, schemaVersion });
    usage = result.usage;
    const valid = validateProposal(result.content, input, provider.provider === "openrouter" ? "provider" : "strict");
    if (!valid || valid.schemaVersion !== schemaVersion) return { output: null, failure: "invalid_output" as const, metrics: metrics("invalid_output", result.usage) };
    const grounded = provider.provider === "openrouter"
      ? supplementLiteralRequirements(groundExternalProposal(valid, input), input) : valid;
    const candidates = validateProposal(grounded, input);
    if (!candidates) return { output: null, failure: "invalid_output" as const, metrics: metrics("invalid_output", usage) };
    const drafts = candidates.changes.flatMap(change => {
      if (!change.replacement) return [];
      const observation = isObservationFact(change.factId);
      return [{ id: change.id, text: change.replacement,
        sources: [change.factId, ...(change.supportingFactIds ?? [])].flatMap(id => input.facts.find(fact => fact.id === id)?.text ?? []),
        ...(candidates.translations ? { language: "en" as const } : {}),
        ...(observation ? { observation: true as const } : {}),
        ...(observation || candidates.translations ? {
          requirements: candidates.requirements.filter(item => change.requirementIds.includes(item.id)).map(item => item.quote),
        } : {}),
      }];
    });
    const translations = (candidates.translations ?? []).map(({ factId, text }) => ({ id: `t:${factId}`, text,
      sources: (input.translationSources ?? []).filter(source => source.factId === factId).map(source => source.text),
      language: "en" as const, translation: true as const }));
    if (drafts.length || translations.length) {
      if (!provider.audit) throw new ProviderError("incomplete");
      const audit = await provider.audit([...drafts, ...translations], signal);
      usage = mergeUsage(usage, audit.usage);
      if (translations.some(translation => !audit.supportedIds.has(translation.id))) {
        return { output: null, failure: "invalid_output" as const, metrics: metrics("invalid_output", usage) };
      }
      candidates.changes = candidates.changes.filter(change => !change.replacement || audit.supportedIds.has(change.id));
    }
    const output = validateProposal(addTextChanges(candidates, input), input);
    if (!output) return { output: null, failure: "invalid_output" as const, metrics: metrics("invalid_output", usage) };
    return { output, failure: null, metrics: metrics("success", usage) };
  } catch (error) {
    return { output: null, failure: "generation_failed" as const,
      metrics: error instanceof ProviderError ? metrics(error.kind, mergeUsage(usage, error.usage)) : metrics("upstream", usage) };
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
  const savedBase = parseResumeContent(revision.data.content_json);
  if (!savedBase) return { status: "unavailable" };
  const { content: base, importedEvidence } = organizeImportedCopy(savedBase);
  if (snapshot.data.description_text.length > proposalLimits.description) return { status: "too_long" };
  const observations = request.observations ?? {};
  const external = provider.provider === "openrouter";
  if (!external && Object.keys(observations).length) return { status: "observations_unavailable" };
  const prepared = prepareProposalInput(base, snapshot.data.description_text, request.language, importedEvidence,
    parseResumeExamples(revision.data.content_json.examples), observations);
  if (!external && request.language === "en" && resumeHasPortuguese(base)) return { status: "translation_unavailable" };
  const input = external ? prepareExternalInput(prepared, base, true, request.language === "en") : prepared;
  if (input.guidance !== observations.guidance || input.facts.filter(fact => isObservationFact(fact.id)).length !== (observations.facts?.split("\n").length ?? 0)) {
    return { status: "observations_private" };
  }
  if (!input.facts.length) return { status: "no_facts" };
  if (!input.description) return { status: "no_description" };
  if (external && !externalInputFits(input)) return { status: "input_budget" };

  const reservation = await writer.rpc("reserve_adaptation_proposal", {
    p_user_id: userId, p_job_id: jobId, p_snapshot_id: request.snapshotId, p_revision_id: request.baseRevisionId,
    p_key: request.idempotencyKey, p_language: request.language, p_provider: provider.provider, p_model: provider.model,
    p_prompt_version: external ? openRouterPromptVersion : proposalPromptVersion, p_schema_version: schemaFor(provider, input),
    ...(request.observations ? { p_observations: observations } : {}),
  });
  if (reservation.error || !reservation.data) return { status: "unconfigured" };
  if (reservation.data.status === "ready" && isRevisionId(reservation.data.proposalId)) {
    const saved = await db.from("adaptation_proposals").select("output_json").eq("id", reservation.data.proposalId).maybeSingle();
    const output = validateProposal(saved.data?.output_json, input);
    return output ? { status: "ready", proposalId: reservation.data.proposalId, language: input.language, preview: presentProposal(output, input, base.summary) } : { status: "unavailable" };
  }
  if (reservation.data.status !== "reserved" || !isRevisionId(reservation.data.requestId)) {
    const status: unknown = reservation.data.status;
    return { status: ["pending", "conflict", "unavailable", "limited", "expired", "invalid_output", "generation_failed"]
      .find(item => item === status) ?? "generation_failed" };
  }

  const generated = await runProvider(input, provider);
  const result = generated.output?.translations && !consolidateReview(base, input, generated.output, [])
    ? { output: null, failure: "invalid_output", metrics: { ...generated.metrics, outcome: "invalid_output" } } : generated;
  const saved = await writer.rpc("record_adaptation_result", {
    p_user_id: userId, p_request_id: reservation.data.requestId, p_output: result.output, p_failure: result.failure, p_metrics: result.metrics,
  });
  if (saved.error) return { status: "retry" };
  if (!result.output) return { status: result.failure };
  if (!isRevisionId(saved.data)) return { status: "expired" };
  return { status: "ready", proposalId: saved.data, language: input.language, preview: presentProposal(result.output, input, base.summary) };
}
