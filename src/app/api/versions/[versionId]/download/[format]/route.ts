import { isResumeFormat, resumeVersionBucket } from "../../../../../../domain/export";
import { resumeMediaTypes } from "../../../../../../domain/resume";
import { accessVersion, filesCacheControl, versionResponse } from "../../../../../../server/exports/http";
import { artifactHash, findVersion } from "../../../../../../server/exports/service";
import { getServiceClient } from "../../../../../../server/supabase";

export const runtime = "nodejs";

export async function GET(_http: Request, { params }: { params: Promise<{ versionId: string; format: string }> }) {
  const { versionId, format } = await params;
  const access = await accessVersion(versionId);
  if (access instanceof Response) return access;
  if (!isResumeFormat(format)) return versionResponse("unavailable");

  const [version, artifact] = await Promise.all([
    findVersion(access.db, versionId),
    access.db.from("resume_artifacts").select("object_key, bytes, sha256").eq("version_id", versionId).eq("format", format).maybeSingle(),
  ]);
  if (version.error || artifact.error) return versionResponse("failed");
  if (version.data?.render_status !== "ready" || !artifact.data) return versionResponse("unavailable");
  const writer = getServiceClient();
  if (!writer) return versionResponse("failed");
  const downloaded = await writer.storage.from(resumeVersionBucket).download(artifact.data.object_key);
  if (downloaded.error || downloaded.data.size !== artifact.data.bytes) return versionResponse("failed");
  const bytes = new Uint8Array(await downloaded.data.arrayBuffer());
  if (artifactHash(bytes) !== artifact.data.sha256) return versionResponse("failed");
  return new Response(bytes, { headers: {
    "Content-Type": resumeMediaTypes[format],
    "Content-Disposition": `attachment; filename="curriculo-v${version.data.version_number}.${format}"`,
    "Content-Length": String(downloaded.data.size), "Cache-Control": filesCacheControl, "X-Content-Type-Options": "nosniff",
  } });
}
