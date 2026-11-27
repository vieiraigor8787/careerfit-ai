import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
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
  console.log("Supabase local: autenticação, isolamento, arquivos privados e confirmação e ativação de revisões verificados.");
} finally {
  if (stagedObject) requireSuccess(await admin.storage.from(stagedObject.bucket).remove([stagedObject.key]));
  for (const userId of created.reverse()) requireSuccess(await admin.auth.admin.deleteUser(userId));
}
