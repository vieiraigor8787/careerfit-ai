import { resumeMediaTypes } from "../../../../domain/resume";
import { importFile, isSameOriginRequest, readUpload } from "../../../../server/resume/import-file";
import { getSessionClient } from "../../../../server/supabase";

export const runtime = "nodejs";

function reply(body: { status: string; text?: string }, status: number) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return reply({ status: "forbidden" }, 403);
  }

  const supabase = await getSessionClient(true);
  const identity = await supabase?.auth.getUser();
  if (!identity?.data.user || identity.data.user.is_anonymous || identity.error) {
    return reply({ status: "unauthorized" }, 401);
  }

  const mediaType = request.headers.get("content-type");
  const format = mediaType === resumeMediaTypes.pdf ? "pdf" :
    mediaType === resumeMediaTypes.docx ? "docx" : null;
  if (!format) return reply({ status: "invalid" }, 415);

  try {
    const bytes = await readUpload(request);
    if (!bytes) return reply({ status: "too_large" }, 413);
    const result = await importFile(bytes, format);
    return reply(result, result.status === "ok" ? 200 : result.status === "invalid" ? 415 : 422);
  } catch {
    return reply({ status: "manual_required" }, 422);
  }
}
