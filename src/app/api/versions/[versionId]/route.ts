import { accessVersion, versionResponse } from "../../../../server/exports/http";
import { versionStatus } from "../../../../server/exports/service";

export const runtime = "nodejs";

export async function GET(_http: Request, { params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params;
  const access = await accessVersion(versionId);
  if (access instanceof Response) return access;
  const result = await versionStatus(access.db, versionId);
  return versionResponse(result.status, result.version ? { version: result.version } : {});
}
