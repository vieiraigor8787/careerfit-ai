import { signupRedirectUrl } from "../../../server/auth-registration";
import { getSessionClient } from "../../../server/supabase";

function redirectAfterConfirmation(location: "/login?estado=confirmacao" | "/painel") {
  return new Response(null, { status: 303, headers: {
    Location: location, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
  } });
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  if (!signupRedirectUrl() || !code || code.length > 1024 || params.getAll("code").length !== 1 || params.has("error")) {
    return redirectAfterConfirmation("/login?estado=confirmacao");
  }

  const supabase = await getSessionClient(true);
  if (!supabase) return redirectAfterConfirmation("/login?estado=confirmacao");
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  return redirectAfterConfirmation(error || !data.session || !data.user || data.user.is_anonymous ? "/login?estado=confirmacao" : "/painel");
}
