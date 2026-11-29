import { isRevisionId } from "../../domain/resume";
import { getSessionClient } from "../supabase";

const codes: Record<string, number> = { unauthorized: 401, unavailable: 404, forbidden: 403, failed: 503 };
export const filesCacheControl = "private, no-store";

export function versionResponse(status: string, result = {}, code?: number) {
  return Response.json({ status, ...result }, { status: code ?? codes[status] ?? 200, headers: { "Cache-Control": filesCacheControl } });
}

export async function accessVersion(id: string, writable = false) {
  const db = await getSessionClient(writable);
  if (!db) return versionResponse("unauthorized");
  const identity = await db.auth.getUser();
  if (identity.error || !identity.data.user || identity.data.user.is_anonymous) return versionResponse("unauthorized");
  if (!isRevisionId(id)) return versionResponse("unavailable");
  return { db, userId: identity.data.user.id };
}
