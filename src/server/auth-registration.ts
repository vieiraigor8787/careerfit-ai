export function emailSignupEnabled(): boolean {
  return (process.env.AUTH_EMAIL_SIGNUP_ENABLED ?? String(process.env.NODE_ENV === "development")) === "true";
}

export function signupRedirectUrl(): string | null {
  if (!emailSignupEnabled()) return null;
  try {
    const localOrigin = process.env.NODE_ENV === "development" ? "http://127.0.0.1:3000" : "";
    const url = new URL(process.env.AUTH_SIGNUP_ORIGIN || localOrigin);
    const local = url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
    if ((!local && url.protocol !== "https:") || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    return new URL("/auth/confirmacao", url).href;
  } catch {
    return null;
  }
}

export function registrationEmail(value: FormDataEntryValue | null): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim();
  return email.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : null;
}

export function registrationPassword(value: FormDataEntryValue | null): value is string {
  return typeof value === "string" && value.length >= 8 && value.length <= 72 && Buffer.byteLength(value, "utf8") <= 72;
}
