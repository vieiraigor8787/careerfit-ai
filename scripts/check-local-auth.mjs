import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { parseEnv } from "node:util";
import { createClient } from "@supabase/supabase-js";

function localCredentials() {
  const cli = process.env.SUPABASE_CLI || "supabase";
  for (const flags of [["--env", "--output-format", "text"], ["-o", "env"]]) {
    try {
      const output = execFileSync(cli, ["status", ...flags], {
        encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 10000,
      });
      const values = parseEnv(output);
      if (values.API_URL || values.SUPABASE_URL) return values;
    } catch {
      continue;
    }
  }
  throw new Error("Inicie um Supabase local e deixe a CLI disponível.");
}

const local = localCredentials();
const url = new URL(local.API_URL || local.SUPABASE_URL);
assert.ok(url.protocol === "http:" && url.hostname === "127.0.0.1", "Use o Supabase local.");
const publicKey = local.PUBLISHABLE_KEY || local.ANON_KEY;
const serverKey = local.SECRET_KEY || local.SERVICE_ROLE_KEY;
assert.ok(publicKey && serverKey, "O Supabase local precisa fornecer as duas chaves.");
const options = { auth: { autoRefreshToken: false, persistSession: false } };
const admin = createClient(url.origin, serverKey, options);
const anonymous = createClient(url.origin, publicKey, options);
const testId = randomBytes(6).toString("hex");
const password = randomBytes(24).toString("base64url");
const created = [];
let stagedObject;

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
  const blockedSignup = await anonymous.auth.signUp({ email: `careerfit-${testId}@example.com`, password });
  if (!blockedSignup.error && blockedSignup.data.user) created.push(blockedSignup.data.user.id);
  assert.equal(blockedSignup.error?.code, "signup_disabled",
    `Cadastro respondeu com ${blockedSignup.error?.status ?? "sem status"} (${blockedSignup.error?.name ?? "sem erro"}).`);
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
    experience: "Primeira experiência revisada",
    education: "",
    skills: "",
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
  const revised = { ...job, p_expected_snapshot: snapshot, p_description: "Descrição atualizada" };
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
    requirements: [{ id: "r1", priority: "unspecified", quote: revised.p_description, state: "gap", evidenceIds: [] }],
    changes: [],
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

  const proposalQuota = (await Promise.all(Array.from({ length: 9 }, () => reserve({ ...proposal, p_key: randomUUID() })))).map(requireSuccess);
  assert.equal(proposalQuota.filter(result => result.status === "reserved").length, 8);
  assert.equal(proposalQuota.filter(result => result.status === "limited").length, 1);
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
  console.log("Supabase local: autenticação, isolamento, arquivos privados, revisões, vagas, propostas, cotas e métricas verificados.");
} finally {
  if (stagedObject) requireSuccess(await admin.storage.from(stagedObject.bucket).remove([stagedObject.key]));
  for (const userId of created.reverse()) requireSuccess(await admin.auth.admin.deleteUser(userId));
}
