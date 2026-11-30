import { afterEach, describe, expect, it, vi } from "vitest";
import { emailSignupEnabled, registrationEmail, registrationPassword, signupRedirectUrl } from "../src/server/auth-registration";

afterEach(() => vi.unstubAllEnvs());

describe("cadastro com e-mail e senha", () => {
  it("exige ativação explícita em produção", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_EMAIL_SIGNUP_ENABLED", undefined);
    expect(emailSignupEnabled()).toBe(false);
    vi.stubEnv("AUTH_EMAIL_SIGNUP_ENABLED", "true");
    expect(emailSignupEnabled()).toBe(true);
  });

  it("habilita o ambiente de desenvolvimento e aceita desativação explícita", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("AUTH_EMAIL_SIGNUP_ENABLED", undefined);
    expect(emailSignupEnabled()).toBe(true);
    vi.stubEnv("AUTH_EMAIL_SIGNUP_ENABLED", "false");
    expect(emailSignupEnabled()).toBe(false);
  });

  it("só monta o retorno para a origem confiável configurada", () => {
    vi.stubEnv("AUTH_EMAIL_SIGNUP_ENABLED", "true");
    vi.stubEnv("AUTH_SIGNUP_ORIGIN", "https://careerfit.example");
    expect(signupRedirectUrl()).toBe("https://careerfit.example/auth/confirmacao");
    vi.stubEnv("AUTH_SIGNUP_ORIGIN", "http://careerfit.example");
    expect(signupRedirectUrl()).toBeNull();
    vi.stubEnv("AUTH_SIGNUP_ORIGIN", "https://careerfit.example/outra-rota");
    expect(signupRedirectUrl()).toBeNull();
  });

  it("valida e-mail e o comprimento da senha em bytes", () => {
    expect(registrationEmail(" pessoa@example.com ")).toBe("pessoa@example.com");
    expect(registrationEmail("pessoa@example")).toBeNull();
    expect(registrationEmail(new File(["pessoa@example.com"], "fixture.txt"))).toBeNull();
    expect(registrationPassword("abc12345")).toBe(true);
    expect(registrationPassword("abc123")).toBe(false);
    expect(registrationPassword("á".repeat(36))).toBe(true);
    expect(registrationPassword("á".repeat(37))).toBe(false);
  });
});
