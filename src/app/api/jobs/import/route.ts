import { canonicalJobUrl } from "../../../../domain/job";
import { extractJobPosting } from "../../../../server/job/extract";
import { fetchJobHtml } from "../../../../server/job/fetch";
import { isSameOriginRequest, readLimitedBody } from "../../../../server/request";
import { getSessionClient } from "../../../../server/supabase";

export const runtime = "nodejs";

function reply(body: object, status: number) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return reply({ status: "forbidden" }, 403);
  const supabase = await getSessionClient(true);
  if (!supabase) return reply({ status: "unauthorized" }, 401);
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user || data.user.is_anonymous) return reply({ status: "unauthorized" }, 401);

  if (process.env.JOB_URL_IMPORT_ENABLED !== "true") return reply({ status: "disabled" }, 422);
  try {
    if (request.headers.get("content-type") !== "application/json") return reply({ status: "manual_required" }, 415);
    const bytes = await readLimitedBody(request, 8192);
    if (!bytes) return reply({ status: "manual_required" }, 413);
    const input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    const sourceUrl = canonicalJobUrl(input?.url);
    if (!sourceUrl) return reply({ status: "unsupported" }, 422);

    const quota = await supabase.rpc("consume_job_import_attempt");
    if (quota.error) return reply({ status: "manual_required" }, 422);
    if (quota.data !== true) return reply({ status: "limited" }, 429);
    const html = await fetchJobHtml(sourceUrl);
    const content = html && extractJobPosting(html);
    return content ? reply({ status: "ok", content, sourceUrl }, 200) : reply({ status: "manual_required" }, 422);
  } catch {
    return reply({ status: "manual_required" }, 422);
  }
}
