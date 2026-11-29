import { accessVersion, versionResponse } from "../../../../../server/exports/http";
import { renderVersion } from "../../../../../server/exports/service";
import { isSameOriginRequest } from "../../../../../server/request";
import { getServiceClient } from "../../../../../server/supabase";

export const runtime = "nodejs";
export const maxDuration = 90;

export async function POST(http: Request, { params }: { params: Promise<{ versionId: string }> }) {
  if (!isSameOriginRequest(http)) return versionResponse("forbidden");
  const { versionId } = await params;
  const access = await accessVersion(versionId, true);
  if (access instanceof Response) return access;
  const writer = getServiceClient();
  if (!writer) return versionResponse("failed");
  const result = await renderVersion(access.db, writer, access.userId, versionId);
  return versionResponse(result.status, result.version ? { version: result.version } : {},
    result.version?.status === "rendering" ? 202 : undefined);
}
