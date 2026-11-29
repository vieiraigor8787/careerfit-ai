import { createClient } from "@supabase/supabase-js";
import { parseProposalRequest } from "../../../../../domain/proposal";
import { isRevisionId } from "../../../../../domain/resume";
import { configuredProvider } from "../../../../../server/proposals/config";
import { requestProposal } from "../../../../../server/proposals/service";
import { isSameOriginRequest, readLimitedBody } from "../../../../../server/request";
import { getSessionClient } from "../../../../../server/supabase";

export const runtime = "nodejs";

function reply(body: object, status: number) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

const responseCode: Record<string, number> = {
  ready: 200, pending: 202, unavailable: 404, too_long: 422, no_facts: 422, no_description: 422, input_budget: 422, limited: 429,
  conflict: 409, expired: 409, unconfigured: 503, invalid_output: 502, generation_failed: 502, retry: 503,
};

export async function POST(http: Request, { params }: { params: Promise<{ jobId: string }> }) {
  if (!isSameOriginRequest(http)) return reply({ status: "forbidden" }, 403);
  const db = await getSessionClient(true);
  if (!db) return reply({ status: "unauthorized" }, 401);
  const identity = await db.auth.getUser();
  if (identity.error || !identity.data.user || identity.data.user.is_anonymous) return reply({ status: "unauthorized" }, 401);

  const { jobId } = await params;
  if (!isRevisionId(jobId) || http.headers.get("content-type") !== "application/json") return reply({ status: "invalid" }, 400);
  let request;
  try {
    const body = await readLimitedBody(http, 4096);
    if (!body) return reply({ status: "invalid" }, 413);
    request = parseProposalRequest(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body)));
  } catch { return reply({ status: "invalid" }, 400); }
  if (!request) return reply({ status: "invalid" }, 400);

  const provider = configuredProvider(process.env.AI_PROVIDER, process.env.OPENROUTER_API_KEY, process.env.AI_MODEL);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const secret = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!provider || !url || !secret) return reply({ status: "unconfigured" }, 503);
  if (provider.provider === "openrouter" && request.externalConsent !== true) return reply({ status: "consent_required" }, 422);
  const writer = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const result = await requestProposal({ db, writer, provider, userId: identity.data.user.id, jobId, request });
  return reply(result, responseCode[result.status] ?? 502);
}
