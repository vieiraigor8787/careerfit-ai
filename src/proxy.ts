import { type NextRequest, NextResponse } from "next/server";
import { createSessionClient } from "./server/supabase";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createSessionClient({
    getAll: () => request.cookies.getAll(),
    setAll: (updates, headers) => {
      for (const { name, value } of updates) request.cookies.set(name, value);
      const refreshed = NextResponse.next({ request });
      for (const cookie of response.cookies.getAll()) refreshed.cookies.set(cookie);
      for (const { name, value, options } of updates) refreshed.cookies.set(name, value, options);
      for (const [key, value] of Object.entries(headers)) refreshed.headers.set(key, value);
      response = refreshed;
    },
  });

  if (request.method === "GET" || request.method === "HEAD") await supabase?.auth.getClaims();
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = { matcher: ["/login", "/cadastro", "/painel/:path*"] };
