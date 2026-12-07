import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import { localSupabase } from "./local-supabase.mjs";

const { url, publicKey, serverKey } = localSupabase();
const options = { auth: { autoRefreshToken: false, persistSession: false } };
const admin = createClient(url.origin, serverKey, options);
const anonymous = createClient(url.origin, publicKey, options);
const testId = randomBytes(6).toString("hex");
const password = randomBytes(24).toString("base64url");
const created = [];
let stagedObject;
const exportPaths = [];

function requireSuccess({ data, error }) {
  assert.equal(error?.code ?? error?.name, undefined, "Uma operação esperada falhou.");
  assert.ok(data !== null);
  return data;
}

async function account(label) {
  const email = `careerfit-${testId}-${label}@example.com`;
  const { user } = requireSuccess(await admin.auth.admin.createUser({ email, password, email_confirm: true }));
  created.push(user.id);
  const client = createClient(url.origin, publicKey, options);
  const signedIn = requireSuccess(await client.auth.signInWithPassword({ email, password }));
  assert.equal(signedIn.user.id, user.id);
  return { user, client, session: signedIn.session };
}

try {
  const blockedAnonymous = await anonymous.auth.signInAnonymously();
  if (!blockedAnonymous.error && blockedAnonymous.data.user) created.push(blockedAnonymous.data.user.id);
  assert.equal(blockedAnonymous.error?.code, "anonymous_provider_disabled",
    `Login anônimo respondeu com ${blockedAnonymous.error?.status ?? "sem status"} (${blockedAnonymous.error?.name ?? "sem erro"}).`);

  const first = await account("a");
  const second = await account("b");
  const base = requireSuccess(await admin.from("resume_bases").insert({ user_id: first.user.id }).select("id").single());
  const content = { summary: "Currículo fictício" };
  const revision = {
    base_id: base.id,
    user_id: first.user.id,
    revision_number: 1,
    schema_version: 1,
    content_json: content,
    content_hash: createHash("sha256").update(JSON.stringify(content)).digest("hex"),
  };
  const saved = requireSuccess(await admin.from("resume_base_revisions").insert(revision).select("id").single());
  requireSuccess(await admin.from("resume_bases").update({ active_revision_id: saved.id }).eq("id", base.id).select());

  assert.equal(requireSuccess(await first.client.from("resume_bases").select("id").eq("id", base.id)).length, 1);
  assert.deepEqual(requireSuccess(await second.client.from("resume_bases").select("id").eq("id", base.id)), []);
  assert.deepEqual(requireSuccess(await first.client.from("resume_base_revisions").select("content_json").eq("id", saved.id)), [
    { content_json: content },
  ]);
  assert.deepEqual(requireSuccess(await second.client.from("resume_base_revisions").select("id").eq("id", saved.id)), []);
  assert.equal((await anonymous.from("resume_bases").select("id")).error?.code, "42501");
  assert.equal((await first.client.from("resume_base_revisions").insert({ ...revision, revision_number: 2 })).error?.code, "42501");
  assert.equal((await admin.from("resume_base_revisions").insert({ ...revision, user_id: second.user.id, revision_number: 2 })).error?.code, "23503");

  const confirmedContent = {
    name: "Pessoa de Teste",
    email: "",
    summary: "",
    experience: "Primeira experiência revisada\nFrontend com React",
    education: "",
    skills: "CSS\nSQL",
    other: "",
  };
  const confirmation = { p_content: confirmedContent, p_expected_revision: saved.id };
  const [confirmedFirst, confirmedAgain] = await Promise.all([
    first.client.rpc("confirm_resume_base", confirmation),
    first.client.rpc("confirm_resume_base", confirmation),
  ]);
  const confirmedId = requireSuccess(confirmedFirst);
  assert.equal(requireSuccess(confirmedAgain), confirmedId);
  const history = requireSuccess(await first.client.from("resume_base_revisions")
    .select("id,revision_number,content_json").eq("base_id", base.id).order("revision_number"));
  assert.deepEqual(history, [
    { id: saved.id, revision_number: 1, content_json: content },
    { id: confirmedId, revision_number: 2, content_json: confirmedContent },
  ]);
  assert.equal((await first.client.rpc("confirm_resume_base", {
    ...confirmation, p_content: { ...confirmedContent, experience: "Edição de outra aba" },
  })).error?.code, "40001");
  assert.equal((await first.client.rpc("confirm_resume_base", { ...confirmation, p_content: { name: "Inválido" } })).error?.code, "22023");
  assert.equal(requireSuccess(await second.client.rpc("activate_resume_revision", {
    p_revision: confirmedId, p_expected_revision: null,
  })), false);
  assert.ok((await anonymous.rpc("confirm_resume_base", confirmation)).error);
  assert.equal(requireSuccess(await first.client.rpc("activate_resume_revision", {
    p_revision: saved.id, p_expected_revision: confirmedId,
  })), true);
  assert.equal(requireSuccess(await first.client.from("resume_bases").select("active_revision_id").single()).active_revision_id, saved.id);
  assert.equal(requireSuccess(await first.client.from("resume_base_revisions").select("id")).length, 2);

  const job = {
    p_job_id: randomUUID(), p_expected_snapshot: null,
    p_title: "Vaga fictícia", p_company: "", p_description: "Descrição confirmada inicial",
    p_source_kind: "manual", p_source_url: null,
  };
  const [firstSave, repeatedSave] = await Promise.all([
    first.client.rpc("confirm_job_snapshot", job), first.client.rpc("confirm_job_snapshot", job),
  ]);
  const snapshot = requireSuccess(firstSave);
  assert.equal(requireSuccess(repeatedSave), snapshot);
  const revised = { ...job, p_expected_snapshot: snapshot, p_description: "React\nSQL" };
  const nextSnapshot = requireSuccess(await first.client.rpc("confirm_job_snapshot", revised));
  assert.notEqual(nextSnapshot, snapshot);
  assert.equal((await first.client.rpc("confirm_job_snapshot", { ...revised, p_description: "Aba obsoleta" })).error?.code, "40001");
  assert.deepEqual(requireSuccess(await first.client.from("job_snapshots").select("snapshot_number,description_text")
    .eq("job_id", job.p_job_id).order("snapshot_number")), [
    { snapshot_number: 1, description_text: job.p_description }, { snapshot_number: 2, description_text: revised.p_description },
  ]);
  assert.equal(requireSuccess(await first.client.from("jobs").select("active_snapshot_id").eq("id", job.p_job_id).single()).active_snapshot_id, nextSnapshot);
  assert.equal((await first.client.rpc("confirm_job_snapshot", {
    ...revised, p_source_kind: "url", p_source_url: "https://example.com/vaga/1234",
  })).error?.code, "22023");
  assert.equal((await first.client.from("job_snapshots").update({ description_text: "Alteração direta" }).eq("id", snapshot)).error?.code, "42501");
  assert.deepEqual(requireSuccess(await second.client.from("jobs").select("id").eq("id", job.p_job_id)), []);
  assert.deepEqual(requireSuccess(await second.client.from("job_snapshots").select("id").eq("id", snapshot)), []);
  assert.equal((await second.client.rpc("confirm_job_snapshot", revised)).error?.code, "42501");
  assert.ok((await anonymous.rpc("confirm_job_snapshot", job)).error);

  const attempts = await Promise.all(Array.from({ length: 7 }, () => first.client.rpc("consume_job_import_attempt")));
  assert.equal(attempts.map(requireSuccess).filter(Boolean).length, 6);
  assert.equal(requireSuccess(await second.client.rpc("consume_job_import_attempt")), true);
  assert.ok((await anonymous.rpc("consume_job_import_attempt")).error);

  assert.equal(requireSuccess(await first.client.rpc("activate_resume_revision", {
    p_revision: confirmedId, p_expected_revision: saved.id,
  })), true);
  const proposal = {
    p_user_id: first.user.id, p_job_id: job.p_job_id, p_snapshot_id: nextSnapshot, p_revision_id: confirmedId,
    p_key: randomUUID(), p_language: "pt-BR", p_provider: "synthetic", p_model: "literal-v1",
    p_prompt_version: "proposal-v1", p_schema_version: 1,
    p_observations: { guidance: "Destacar a investigação de incidentes.", facts: "Usei o CloudWatch para investigar erros." },
  };
  const reserve = (payload = proposal) => admin.rpc("reserve_adaptation_proposal", payload);
  assert.ok((await first.client.rpc("reserve_adaptation_proposal", proposal)).error);
  assert.ok((await anonymous.rpc("reserve_adaptation_proposal", proposal)).error);
  assert.equal(requireSuccess(await reserve({ ...proposal, p_user_id: second.user.id })).status, "unavailable");
  assert.equal(requireSuccess(await reserve({ ...proposal, p_snapshot_id: snapshot })).status, "conflict");
  const concurrent = (await Promise.all([reserve(), reserve()])).map(requireSuccess);
  assert.deepEqual(concurrent.map(result => result.status).sort(), ["pending", "reserved"]);
  const requestId = concurrent.find(result => result.status === "reserved").requestId;
  const complete = { p_user_id: first.user.id, p_request_id: requestId, p_failure: null, p_output: {
    schemaVersion: 1,
    requirements: [
      { id: "r1", priority: "required", quote: "React", state: "evidenced", evidenceIds: ["experience:2"] },
      { id: "r2", priority: "required", quote: "SQL", state: "evidenced", evidenceIds: ["skills:2"] },
    ],
    changes: [
      { id: "c1", operation: "promote_fact", factId: "experience:2", requirementIds: ["r1"] },
      { id: "c2", operation: "promote_fact", factId: "skills:2", requirementIds: ["r2"] },
    ],
  } };
  const metrics = { outcome: "success", elapsedMs: 180, resolvedModel: "qwen/modelo-ficticio",
    inputTokens: 120, outputTokens: 60, costUsd: 0.0001 };
  const recorded = { ...complete, p_metrics: metrics };
  assert.ok((await first.client.rpc("complete_adaptation_proposal", complete)).error);
  assert.ok((await first.client.rpc("record_adaptation_result", recorded)).error);
  assert.equal((await admin.rpc("complete_adaptation_proposal", { ...complete, p_output: {} })).error?.code, "22023");
  assert.equal((await admin.rpc("record_adaptation_result", { ...recorded, p_metrics: { ...metrics, rawText: "dado fictício" } })).error?.code, "22023");
  const proposalId = requireSuccess(await admin.rpc("record_adaptation_result", recorded));
  assert.equal(requireSuccess(await admin.rpc("record_adaptation_result", recorded)), proposalId);
  assert.deepEqual(requireSuccess(await admin.from("operation_requests").select("generation_metrics").eq("id", requestId).single()).generation_metrics, metrics);
  assert.ok((await first.client.from("operation_requests").select("generation_metrics").eq("id", requestId)).error);
  assert.equal(requireSuccess(await admin.rpc("complete_adaptation_proposal", complete)), proposalId);
  assert.deepEqual(requireSuccess(await reserve()), { status: "ready", proposalId });
  assert.equal(requireSuccess(await reserve({ ...proposal, p_language: "en" })).status, "conflict");
  assert.equal(requireSuccess(await reserve({ ...proposal, p_observations: { facts: "Outra experiência." } })).status, "conflict");
  assert.deepEqual(requireSuccess(await first.client.from("adaptation_proposals").select("observations").eq("id", proposalId).single()).observations, proposal.p_observations);
  assert.deepEqual(requireSuccess(await second.client.from("adaptation_proposals").select("observations").eq("id", proposalId)), []);
  assert.ok((await anonymous.from("adaptation_proposals").select("observations").eq("id", proposalId)).error);
  assert.deepEqual(requireSuccess(await second.client.from("adaptation_proposals").select("id").eq("id", proposalId)), []);
  assert.equal(requireSuccess(await first.client.from("adaptation_proposals").select("job_snapshot_id,base_revision_id").single()).base_revision_id, confirmedId);

  const failedProposal = { ...proposal, p_key: randomUUID() };
  const failedRequest = requireSuccess(await reserve(failedProposal));
  const failureMetrics = { ...metrics, outcome: "invalid_output" };
  assert.ifError((await admin.rpc("record_adaptation_result", {
    ...complete, p_request_id: failedRequest.requestId, p_output: null, p_failure: "invalid_output", p_metrics: failureMetrics,
  })).error);
  assert.deepEqual(requireSuccess(await admin.from("operation_requests").select("generation_metrics").eq("id", failedRequest.requestId).single()).generation_metrics, failureMetrics);
  assert.equal(requireSuccess(await reserve(failedProposal)).status, "invalid_output");
  assert.equal(requireSuccess(await first.client.from("adaptation_proposals").select("id")).length, 1);

  const reviewArgs = {
    p_user_id: first.user.id, p_proposal_id: proposalId, p_expected_review_id: null, p_accepted_ids: [],
    p_content: confirmedContent, p_template_version: "ats-standard-v1",
  };
  const saveReview = (args = reviewArgs) => admin.rpc("save_proposal_review", args);
  assert.ok((await first.client.rpc("save_proposal_review", reviewArgs)).error);
  assert.equal(requireSuccess(await saveReview({ ...reviewArgs, p_template_version: "ats-standard-en-v1" })).status, "invalid");
  assert.equal(requireSuccess(await saveReview({ ...reviewArgs, p_accepted_ids: ["c9"] })).status, "invalid");
  const firstDraft = requireSuccess(await saveReview());
  assert.equal(firstDraft.status, "saved");
  const partial = { ...reviewArgs, p_expected_review_id: firstDraft.reviewId, p_accepted_ids: ["c1"],
    p_content: { ...confirmedContent, experience: "Frontend com React\nPrimeira experiência revisada" } };
  const reviews = (await Promise.all([saveReview(partial), saveReview(partial)])).map(requireSuccess);
  assert.equal(reviews[0].status, "saved");
  assert.deepEqual(reviews[0], reviews[1]);
  const readReviews = requireSuccess(await first.client.from("proposal_reviews").select("id,review_hash,content_json,accepted_ids,revision_number").order("revision_number"));
  const [older, newest] = readReviews;
  assert.equal(readReviews.length, 2);
  assert.notEqual(older.review_hash, newest.review_hash);
  assert.deepEqual(newest.accepted_ids, ["c1"]);
  assert.deepEqual(newest.content_json, partial.p_content);
  assert.deepEqual(older.content_json, confirmedContent);
  assert.deepEqual(requireSuccess(await second.client.from("proposal_reviews").select("id").eq("id", newest.id)), []);
  const approval = { p_proposal_id: proposalId, p_review_id: newest.id, p_review_hash: newest.review_hash, p_key: randomUUID() };
  const approve = (args = approval) => first.client.rpc("approve_proposal_review", args);
  assert.ok((await anonymous.rpc("approve_proposal_review", approval)).error);
  assert.equal(requireSuccess(await second.client.rpc("approve_proposal_review", approval)).status, "unavailable");
  assert.equal(requireSuccess(await approve({ ...approval, p_review_id: older.id, p_review_hash: older.review_hash })).status, "conflict");
  assert.equal(requireSuccess(await approve({ ...approval, p_review_hash: "0".repeat(64) })).status, "conflict");
  assert.equal(requireSuccess(await first.client.rpc("activate_resume_revision", { p_revision: saved.id, p_expected_revision: confirmedId })), true);
  assert.equal(requireSuccess(await approve()).status, "conflict");
  assert.equal(requireSuccess(await first.client.rpc("activate_resume_revision", { p_revision: confirmedId, p_expected_revision: saved.id })), true);
  const approved = (await Promise.all([approve(), approve()])).map(requireSuccess);
  assert.equal(approved[0].status, "approved");
  assert.deepEqual(approved[0], approved[1]);
  assert.deepEqual(requireSuccess(await approve({ ...approval, p_key: randomUUID() })), approved[0]);
  assert.equal(requireSuccess(await approve({ ...approval, p_review_id: older.id, p_review_hash: older.review_hash })).status, "conflict");
  assert.equal(requireSuccess(await saveReview(partial)).status, "conflict");
  const version = requireSuccess(await first.client.from("resume_versions").select("id,version_number,render_status,review_id,approved_hash").single());
  assert.deepEqual(version, { id: approved[0].versionId, version_number: 1, render_status: "pending", review_id: newest.id, approved_hash: newest.review_hash });
  assert.deepEqual(requireSuccess(await second.client.from("resume_versions").select("id").eq("id", version.id)), []);
  assert.ok((await first.client.from("resume_versions").update({ render_status: "ready" }).eq("id", version.id)).error);
  assert.equal(requireSuccess(await first.client.from("jobs").select("last_version_number").single()).last_version_number, 1);

  const claimRender = (versionId, userId = first.user.id) => admin.rpc("claim_resume_render", { p_user_id: userId, p_version_id: versionId });
  const currentVersion = async () => requireSuccess(await first.client.from("jobs").select("current_version_id").single()).current_version_id;
  const exportBucket = admin.storage.from("resume-versions");
  const files = {
    pdf: { body: Buffer.from("%PDF-1.4\nArquivo fictício"), type: "application/pdf" },
    docx: { body: Buffer.from("PK\x03\x04Arquivo fictício"), type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  };
  const exportHash = (format) => createHash("sha256").update(files[format].body).digest("hex");
  const attemptArgs = (versionId, attemptId) => ({ p_user_id: first.user.id, p_version_id: versionId, p_attempt_id: attemptId });
  const uploadArtifact = async (versionId, attemptId, format) => {
    const key = `${first.user.id}/versions/${versionId}/${attemptId}/${format}`;
    requireSuccess(await exportBucket.upload(key, files[format].body, { contentType: files[format].type, upsert: false }));
    exportPaths.push(key);
    return key;
  };
  const publish = (versionId, attemptId) => admin.rpc("publish_resume_render", { ...attemptArgs(versionId, attemptId),
    p_pdf_sha: exportHash("pdf"), p_pdf_bytes: files.pdf.body.length, p_docx_sha: exportHash("docx"), p_docx_bytes: files.docx.body.length });
  assert.equal(await currentVersion(), null);
  assert.ok((await first.client.rpc("claim_resume_render", { p_user_id: first.user.id, p_version_id: version.id })).error);
  assert.equal(requireSuccess(await claimRender(version.id, second.user.id)).status, "unavailable");
  const initialExport = requireSuccess(await claimRender(version.id));
  assert.equal(initialExport.status, "claimed");
  const originalPdf = await uploadArtifact(version.id, initialExport.attemptId, "pdf");
  const originalDocx = await uploadArtifact(version.id, initialExport.attemptId, "docx");
  assert.equal(requireSuccess(await publish(version.id, initialExport.attemptId)), true);
  assert.equal(await currentVersion(), version.id);
  assert.equal(requireSuccess(await claimRender(version.id)).status, "ready");
  assert.deepEqual(requireSuccess(await second.client.from("resume_artifacts").select("format").eq("version_id", version.id)), []);
  assert.ok((await anonymous.from("resume_artifacts").select("format")).error);
  for (const client of [first.client, second.client, anonymous]) {
    assert.ok((await client.storage.from("resume-versions").download(originalPdf)).error);
  }

  const secondProposal = requireSuccess(await reserve({ ...proposal, p_key: randomUUID() }));
  const nextProposalId = requireSuccess(await admin.rpc("complete_adaptation_proposal", { ...complete, p_request_id: secondProposal.requestId }));
  const nextDraft = requireSuccess(await saveReview({ ...reviewArgs, p_proposal_id: nextProposalId }));
  const nextReview = requireSuccess(await first.client.from("proposal_reviews").select("review_hash").eq("id", nextDraft.reviewId).single());
  requireSuccess(await first.client.rpc("confirm_job_snapshot", { ...revised, p_expected_snapshot: nextSnapshot, p_description: "Vaga atualizada novamente" }));
  assert.equal(requireSuccess(await approve({
    p_proposal_id: nextProposalId, p_review_id: nextDraft.reviewId, p_review_hash: nextReview.review_hash, p_key: randomUUID(),
  })).status, "conflict");
  assert.deepEqual(requireSuccess(await approve()), approved[0]);

  const active = requireSuccess(await first.client.from("jobs").select("active_snapshot_id").single()).active_snapshot_id;
  const approveForActive = async () => {
    const reservation = requireSuccess(await reserve({ ...proposal, p_key: randomUUID(), p_snapshot_id: active }));
    assert.equal(reservation.status, "reserved");
    const newProposalId = requireSuccess(await admin.rpc("complete_adaptation_proposal", { ...complete, p_request_id: reservation.requestId,
      p_output: { schemaVersion: 1, requirements: [{ id: "r1", priority: "unspecified", quote: "Vaga atualizada novamente", state: "gap", evidenceIds: [] }], changes: [] } }));
    const draft = requireSuccess(await saveReview({ ...reviewArgs, p_proposal_id: newProposalId }));
    const review = requireSuccess(await first.client.from("proposal_reviews").select("review_hash").eq("id", draft.reviewId).single());
    const result = requireSuccess(await approve({
      p_proposal_id: newProposalId, p_review_id: draft.reviewId, p_review_hash: review.review_hash, p_key: randomUUID(),
    }));
    assert.equal(result.status, "approved");
    return result.versionId;
  };
  const versionId = await approveForActive();
  const competingClaims = (await Promise.all([claimRender(versionId), claimRender(versionId)])).map(requireSuccess);
  assert.deepEqual(competingClaims.map(claim => claim.status).sort(), ["claimed", "rendering"]);
  const interrupted = competingClaims.find(claim => claim.status === "claimed");
  await uploadArtifact(versionId, interrupted.attemptId, "pdf");
  assert.equal(requireSuccess(await publish(versionId, interrupted.attemptId)), false);
  assert.equal(requireSuccess(await admin.rpc("fail_resume_render", { ...attemptArgs(versionId, interrupted.attemptId), p_failure: "upload_failed" })), true);
  assert.equal(await currentVersion(), version.id);
  assert.deepEqual(requireSuccess(await first.client.from("resume_artifacts").select("id:version_id").eq("version_id", versionId)), []);
  const retried = requireSuccess(await claimRender(versionId));
  assert.equal(retried.status, "claimed");
  assert.notEqual(retried.attemptId, interrupted.attemptId);
  assert.equal(requireSuccess(await publish(versionId, interrupted.attemptId)), false);
  await uploadArtifact(versionId, retried.attemptId, "pdf");
  await uploadArtifact(versionId, retried.attemptId, "docx");
  assert.equal(requireSuccess(await publish(versionId, retried.attemptId)), true);
  assert.equal(await currentVersion(), versionId);
  for (const [format, key] of [["pdf", originalPdf], ["docx", originalDocx]]) {
    const preserved = requireSuccess(await first.client.from("resume_artifacts").select("object_key,sha256").eq("version_id", version.id).eq("format", format).single());
    assert.deepEqual(preserved, { object_key: key, sha256: exportHash(format) });
    const artifact = requireSuccess(await exportBucket.download(key));
    assert.deepEqual(Buffer.from(await artifact.arrayBuffer()), files[format].body);
  }

  const thirdId = await approveForActive();
  const failedThird = requireSuccess(await claimRender(thirdId));
  assert.equal(requireSuccess(await admin.rpc("fail_resume_render", { ...attemptArgs(thirdId, failedThird.attemptId), p_failure: "render_failed" })), true);
  assert.equal(await currentVersion(), versionId);
  const fourthId = await approveForActive();
  const checkExpiry = process.argv.includes("--expired-render");
  let expiredAttempt;
  if (checkExpiry) {
    expiredAttempt = requireSuccess(await claimRender(thirdId));
    assert.equal(expiredAttempt.status, "claimed");
    const { lease_expires_at } = requireSuccess(await first.client.from("resume_versions").select("lease_expires_at").eq("id", thirdId).single());
    await delay(Math.max(0, Date.parse(lease_expires_at) - Date.now()) + 500);
    assert.equal(requireSuccess(await admin.rpc("fail_resume_render", { ...attemptArgs(thirdId, expiredAttempt.attemptId), p_failure: "render_failed" })), false);
  }
  const third = requireSuccess(await claimRender(thirdId));
  assert.equal(third.status, "claimed");
  if (expiredAttempt) {
    assert.notEqual(third.attemptId, expiredAttempt.attemptId);
    assert.equal(requireSuccess(await publish(thirdId, expiredAttempt.attemptId)), false);
  }
  const fourth = requireSuccess(await claimRender(fourthId));
  for (const [id, attempt] of [[fourthId, fourth], [thirdId, third]]) {
    await uploadArtifact(id, attempt.attemptId, "pdf");
    await uploadArtifact(id, attempt.attemptId, "docx");
    assert.equal(requireSuccess(await publish(id, attempt.attemptId)), true);
    assert.equal(await currentVersion(), fourthId);
  }

  const versionHistory = (client) => client.from("resume_versions").select(`id, version_number, render_status,
    proposal:adaptation_proposals(snapshot:job_snapshots(id, snapshot_number), base:resume_base_revisions(revision_number)),
    review:proposal_reviews(revision_number, template_version)`).eq("job_id", job.p_job_id).order("version_number", { ascending: false });
  const histories = requireSuccess(await versionHistory(first.client));
  assert.deepEqual(histories.map(item => [item.id, item.version_number, item.render_status]),
    [[fourthId, 4, "ready"], [thirdId, 3, "ready"], [versionId, 2, "ready"], [version.id, 1, "ready"]]);
  assert.deepEqual(histories.at(-1).proposal.snapshot, { id: nextSnapshot, snapshot_number: 2 });
  assert.deepEqual(histories[0].proposal.snapshot, { id: active, snapshot_number: 3 });
  assert.equal(histories.at(-1).proposal.base.revision_number, 2);
  assert.deepEqual(histories.at(-1).review, { revision_number: 2, template_version: "ats-standard-v1" });
  assert.deepEqual(requireSuccess(await versionHistory(second.client)), []);
  assert.ok((await versionHistory(anonymous)).error);

  const proposalQuota = (await Promise.all(Array.from({ length: 7 }, () => reserve({ ...proposal, p_key: randomUUID(), p_snapshot_id: active })))).map(requireSuccess);
  assert.equal(proposalQuota.filter(result => result.status === "reserved").length, 4);
  assert.equal(proposalQuota.filter(result => result.status === "limited").length, 3);
  assert.deepEqual(requireSuccess(await reserve()), { status: "ready", proposalId });

  const bucket = "resume-originals";
  const key = `${first.user.id}/fixture.pdf`;
  requireSuccess(await admin.storage.from(bucket).upload(key, Buffer.from("%PDF-1.4\nFixture"), { contentType: "application/pdf" }));
  stagedObject = { bucket, key };
  const file = requireSuccess(await admin.storage.from(bucket).download(key));
  assert.equal(await file.text(), "%PDF-1.4\nFixture");
  for (const client of [first.client, second.client, anonymous]) {
    assert.ok((await client.storage.from(bucket).download(key)).error);
  }

  assert.equal((await first.client.auth.signOut({ scope: "local" })).error, null);
  assert.equal((await first.client.auth.getSession()).data.session, null);
  const revoked = await first.client.auth.refreshSession({ refresh_token: first.session.refresh_token });
  assert.ok(revoked.error);
  assert.equal(requireSuccess(await second.client.auth.getUser()).user.id, second.user.id);
  console.log("Supabase local: autenticação, isolamento, histórico de versões, integridade de PDF e Word, retentativas e finalização fora de ordem verificados.");
  if (checkExpiry) console.log("Lease expirado: a tentativa anterior não pode publicar nem registrar falha após o prazo.");
} finally {
  if (exportPaths.length) requireSuccess(await admin.storage.from("resume-versions").remove(exportPaths));
  if (stagedObject) requireSuccess(await admin.storage.from(stagedObject.bucket).remove([stagedObject.key]));
  for (const userId of created.reverse()) requireSuccess(await admin.auth.admin.deleteUser(userId));
}
