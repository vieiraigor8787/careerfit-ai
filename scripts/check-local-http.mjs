import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import { parse } from "parse5";
import { localSupabase } from "./local-supabase.mjs";

assert.ok(existsSync(".next/BUILD_ID"), "Execute npm run build antes de verificar as rotas de produção.");
const { url, publicKey, serverKey } = localSupabase();
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url.origin, serverKey, options);
const bucket = admin.storage.from("resume-versions");
const created = new Set();
const objects = [];
const token = randomBytes(8).toString("hex");
const summary = `Resumo privado da fixture ${token}`;
const description = `React\nSQL\nRequisito privado da fixture ${token}`;
const pdfType = "application/pdf";
const docxType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "0"], {
  env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1", NEXT_PUBLIC_SUPABASE_URL: url.origin,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publicKey, SUPABASE_SECRET_KEY: serverKey,
    AI_PROVIDER: "synthetic", OPENROUTER_API_KEY: "", AI_MODEL: "", JOB_URL_IMPORT_ENABLED: "true" },
  stdio: ["ignore", "pipe", "pipe"],
});
const stopped = once(next, "close");
let logs = "";
for (const stream of [next.stdout, next.stderr]) stream.on("data", chunk => { logs += chunk.toString(); });

function success({ data, error }) {
  assert.equal(error?.code ?? error?.name, undefined, "Uma operação esperada do Supabase falhou.");
  assert.ok(data !== null);
  return data;
}

function actionFields(html) {
  const fields = new FormData();
  const nodes = [parse(html)];
  for (const node of nodes) {
    if (node.childNodes) nodes.push(...node.childNodes);
    if (node.nodeName !== "input") continue;
    const attrs = Object.fromEntries(node.attrs.map(({ name, value }) => [name, value]));
    if (attrs.type === "hidden" && attrs.name?.startsWith("$ACTION_")) fields.append(attrs.name, attrs.value ?? "");
  }
  assert.ok(Array.from(fields.keys()).length > 0, "A página não apresentou o formulário esperado.");
  return fields;
}

async function appOrigin() {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline && next.exitCode === null) {
    const origin = logs.match(/Local:\s+(http:\/\/127\.0\.0\.1:\d+)/)?.[1];
    if (origin) {
      const health = await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(1000) }).catch(() => null);
      if (health?.ok) return origin;
    }
    await delay(100);
  }
  throw new Error("O build local não iniciou para verificar as rotas.");
}

try {
  const origin = await appOrigin();
  const request = (path, cookie = "", init = {}) => fetch(`${origin}${path}`, {
    ...init, headers: { cookie, ...init.headers }, redirect: "manual", signal: AbortSignal.timeout(15000),
  });
  const post = (path, cookie, value, source = origin) => request(path, cookie, {
    method: "POST", headers: { origin: source, "content-type": "application/json" },
    body: value === undefined ? undefined : JSON.stringify(value),
  });
  async function privateResponse(pending, status) {
    const response = await pending;
    assert.equal(response.status, status, `${new URL(response.url).pathname} retornou outro status.`);
    const cache = response.headers.get("cache-control") || "";
    const directives = cache.split(",").map(item => item.trim().toLowerCase());
    assert.ok(directives.includes("no-store") && !directives.includes("public") && (status === 303 || directives.includes("private")),
      `Resposta de ${new URL(response.url).pathname} com status ${status} sem controle de cache privado (${cache || "ausente"}).`);
    return response;
  }
  async function account(label) {
    const email = `careerfit-http-${token}-${label}@example.com`;
    const password = randomBytes(24).toString("base64url");
    const { user } = success(await admin.auth.admin.createUser({ email, password, email_confirm: true }));
    created.add(user.id);
    const db = createClient(url.origin, publicKey, options);
    const { session } = success(await db.auth.signInWithPassword({ email, password }));
    const page = await privateResponse(request("/login"), 200);
    const body = actionFields(await page.text());
    body.set("email", email);
    body.set("password", password);
    const login = await privateResponse(request("/login", "", { method: "POST", headers: { origin }, body }), 303);
    assert.equal(login.headers.get("location"), "/painel");
    const cookies = login.headers.getSetCookie().filter(value => value.startsWith("sb-") && !value.split(";")[0].endsWith("="));
    assert.ok(cookies.length > 0 && cookies.every(value => /;\s*HttpOnly\b/i.test(value) && /;\s*SameSite=Lax\b/i.test(value)));
    return { user, db, session, cookie: cookies.map(value => value.split(";")[0]).join("; "), password };
  }

  const first = await account("a");
  const second = await account("b");
  const a = first.cookie;
  const b = second.cookie;
  await privateResponse(request("/painel"), 307);
  const dashboard = await privateResponse(request("/painel", a), 200);
  const logoutFields = actionFields(await dashboard.text());
  const base = success(await first.db.rpc("confirm_resume_base", { p_expected_revision: null, p_content: {
    name: "Pessoa Sintética", email: "", summary, experience: "Documentei sistemas em React.", education: "", skills: "SQL", other: "",
  } }));
  const job = randomUUID();
  const snapshot = success(await first.db.rpc("confirm_job_snapshot", { p_job_id: job, p_expected_snapshot: null,
    p_title: "Vaga sintética privada", p_company: "", p_description: description, p_source_kind: "manual", p_source_url: null }));
  const ownPage = await privateResponse(request(`/painel/vagas?vaga=${job}`, a), 200);
  const otherPage = await privateResponse(request(`/painel/vagas?vaga=${job}`, b), 200);
  assert.ok((await ownPage.text()).includes("Vaga sintética privada"));
  assert.ok(!(await otherPage.text()).includes("Vaga sintética privada"));

  const baseImport = "/api/base/import";
  const validUploadHeaders = { origin, "content-type": pdfType };
  await privateResponse(request(baseImport, "", { method: "POST", headers: validUploadHeaders, body: "texto" }), 401);
  await privateResponse(post(baseImport, a, {}, "https://example.com"), 403);
  await privateResponse(post(baseImport, a, {}), 415);
  await privateResponse(request(baseImport, a, { method: "POST", headers: validUploadHeaders, body: "texto" }), 415);
  await privateResponse(request(baseImport, a, { method: "POST", headers: validUploadHeaders, body: new Uint8Array(5242881) }), 413);

  const jobImport = "/api/jobs/import";
  const outsideSource = { url: "https://example.com/vaga/123" };
  await privateResponse(post(jobImport, "", outsideSource), 401);
  await privateResponse(post(jobImport, a, outsideSource, "https://example.com"), 403);
  assert.equal((await (await privateResponse(post(jobImport, a, outsideSource), 422)).json()).status, "unsupported");
  await privateResponse(post(jobImport, a, { url: "x".repeat(9000) }), 413);

  const proposals = `/api/jobs/${job}/proposals`;
  const input = { snapshotId: snapshot, baseRevisionId: base, idempotencyKey: randomUUID(), language: "pt-BR" };
  await privateResponse(post(proposals, b, input), 404);
  const { proposalId } = await (await privateResponse(post(proposals, a, input), 200)).json();
  const reviewPath = `/api/proposals/${proposalId}/review`;
  const reviewInput = { acceptedIds: [], expectedReviewId: null };
  await privateResponse(post(reviewPath, b, reviewInput), 404);
  const { review } = await (await privateResponse(post(reviewPath, a, reviewInput), 200)).json();
  const approvePath = `/api/proposals/${proposalId}/approve`;
  const approval = { reviewId: review.id, reviewHash: review.hash, idempotencyKey: randomUUID() };
  await privateResponse(post(approvePath, a, approval, "https://example.com"), 403);
  await privateResponse(post(approvePath, b, approval), 404);
  const { version } = await (await privateResponse(post(approvePath, a, approval), 200)).json();
  const versionPath = `/api/versions/${version.id}`;
  const download = (format, cookie = a) => request(`${versionPath}/download/${format}`, cookie);
  await privateResponse(post(`${versionPath}/render`, b), 404);
  await privateResponse(post(`${versionPath}/render`, a, undefined, "https://example.com"), 403);
  await privateResponse(download("pdf"), 404);

  const attempt = success(await admin.rpc("claim_resume_render", { p_user_id: first.user.id, p_version_id: version.id }));
  assert.equal(attempt.status, "claimed");
  const formatTypes = { pdf: pdfType, docx: docxType };
  const files = { pdf: Buffer.from("%PDF-1.4\nfixture"), docx: Buffer.from("PK\x03\x04fixture") };
  const hash = format => createHash("sha256").update(files[format]).digest("hex");
  const keys = {};
  for (const format of Object.keys(files)) {
    const key = `${first.user.id}/versions/${version.id}/${attempt.attemptId}/${format}`;
    success(await bucket.upload(key, files[format], { contentType: formatTypes[format], upsert: false }));
    keys[format] = key;
    objects.push(key);
  }
  assert.equal(success(await admin.rpc("publish_resume_render", { p_user_id: first.user.id, p_version_id: version.id,
    p_attempt_id: attempt.attemptId, p_pdf_sha: hash("pdf"), p_pdf_bytes: files.pdf.length,
    p_docx_sha: hash("docx"), p_docx_bytes: files.docx.length })), true);

  for (const format of Object.keys(files)) {
    await privateResponse(download(format, ""), 401);
    await privateResponse(download(format, b), 404);
    const attachment = await privateResponse(download(format), 200);
    assert.equal(attachment.headers.get("x-content-type-options"), "nosniff");
    assert.equal(attachment.headers.get("content-disposition"), `attachment; filename="curriculo-v1.${format}"`);
    assert.ok(!attachment.headers.has("location"));
    assert.deepEqual(Buffer.from(await attachment.arrayBuffer()), files[format]);
    for (const db of [first.db, second.db, createClient(url.origin, publicKey, options)]) {
      assert.ok((await db.storage.from("resume-versions").createSignedUrl(keys[format], 30)).error);
    }
  }

  const changed = Buffer.from(files.pdf);
  changed[changed.length - 1] = 0x78;
  success(await bucket.update(keys.pdf, changed, { contentType: pdfType }));
  const rejected = await privateResponse(download("pdf"), 503);
  assert.deepEqual(await rejected.json(), { status: "failed" });
  assert.ok(!rejected.headers.has("content-disposition"));
  await privateResponse(download("docx"), 200);

  const signedOut = await privateResponse(request("/painel", a, { method: "POST", headers: { origin }, body: logoutFields }), 303);
  assert.equal(signedOut.headers.get("location"), "/login");
  assert.ok(signedOut.headers.getSetCookie().some(value => /^sb-[^=]+=;/.test(value)));
  await privateResponse(request("/painel/base"), 307);

  success(await bucket.remove(objects));
  objects.length = 0;
  assert.deepEqual(success(await bucket.list(`${first.user.id}/versions`)), []);
  success(await admin.auth.admin.deleteUser(first.user.id));
  created.delete(first.user.id);
  const oldSession = await first.db.auth.refreshSession({ refresh_token: first.session.refresh_token });
  assert.ok(oldSession.error);
  assert.ok((await admin.auth.admin.getUserById(first.user.id)).error);
  await privateResponse(request(versionPath, a), 401);
  for (const table of ["resume_bases", "jobs", "adaptation_proposals"]) {
    assert.deepEqual(success(await admin.from(table).select("id").eq("user_id", first.user.id)), []);
  }
  assert.ok(success(await second.db.auth.getUser()).user.id === second.user.id);

  const privateValues = [token, summary, description, serverKey, publicKey, ...Object.values(keys),
    first.password, second.password, first.session.access_token, second.session.access_token,
    ...[a, b].flatMap(value => value.split("; ").map(cookie => cookie.slice(cookie.indexOf("=") + 1)))];
  assert.ok(privateValues.every(value => !logs.includes(value)), "O log do Next.js incluiu um dado reservado da fixture.");
  console.log("HTTP local: sessão, cache, origem, limites, downloads privados, integridade e exclusão verificados.");
} finally {
  next.kill("SIGTERM");
  await stopped;
  if (objects.length) success(await bucket.remove(objects));
  for (const user of created) success(await admin.auth.admin.deleteUser(user));
}
