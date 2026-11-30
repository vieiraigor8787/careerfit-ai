import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { parseEnv } from "node:util";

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

export function localSupabase() {
  const local = localCredentials();
  const url = new URL(local.API_URL || local.SUPABASE_URL);
  assert.ok(url.protocol === "http:" && url.hostname === "127.0.0.1", "Use o Supabase local.");
  const publicKey = local.PUBLISHABLE_KEY || local.ANON_KEY;
  const serverKey = local.SECRET_KEY || local.SERVICE_ROLE_KEY;
  assert.ok(publicKey && serverKey, "O Supabase local precisa fornecer as duas chaves.");
  return { url, publicKey, serverKey, mailpitUrl: local.MAILPIT_URL || local.INBUCKET_URL };
}
