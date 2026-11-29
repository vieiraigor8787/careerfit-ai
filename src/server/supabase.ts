import { createServerClient, type CookieMethodsServer, type CookieOptions } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

export function createSessionClient(cookieAdapter: CookieMethodsServer) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

  if (!url || !publishableKey) return null;

  const cookieOptions: CookieOptions = {
    httpOnly: true,
    sameSite: "lax",
    secure: new URL(url).protocol === "https:" && process.env.NODE_ENV === "production",
  };

  return createServerClient(url, publishableKey, { cookies: cookieAdapter, cookieOptions });
}

export async function getSessionClient(writable = false) {
  const store = await cookies();

  return createSessionClient({
    getAll: () => store.getAll(),
    setAll: (updates) => {
      if (writable) {
        for (const { name, value, options } of updates) store.set(name, value, options);
      }
    },
  });
}

export async function getSignedInUser() {
  const supabase = await getSessionClient();
  if (!supabase) return null;

  const { data, error } = await supabase.auth.getUser();
  return error || data.user?.is_anonymous ? null : data.user;
}

export function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const secret = process.env.SUPABASE_SECRET_KEY?.trim();
  return url && secret ? createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}
