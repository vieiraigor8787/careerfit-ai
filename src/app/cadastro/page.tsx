import Link from "next/link";
import { redirect } from "next/navigation";
import { signupRedirectUrl } from "../../server/auth-registration";
import { getSignedInUser } from "../../server/supabase";
import { register } from "./actions";

const messages = new Map([
  ["dados", "Confira o e-mail e use uma senha de pelo menos 8 caracteres e até 72 bytes."],
  ["indisponivel", "Não foi possível enviar o e-mail de confirmação. Tente novamente mais tarde."],
  ["destinatario", "O serviço de e-mail deste ambiente ainda não envia para esse endereço."],
  ["limite", "Muitas tentativas em pouco tempo. Aguarde antes de tentar novamente."],
]);

export default async function RegistrationPage({ searchParams }: {
  searchParams: Promise<{ estado?: string | string[] }>;
}) {
  if (await getSignedInUser()) redirect("/painel");
  const { estado } = await searchParams;
  const status = typeof estado === "string" ? estado : "";
  const message = messages.get(status);

  return (
    <main className="intro account">
      <Link className="brand" href="/">CareerFit AI</Link>
      <h1>Criar conta</h1>
      {message && <p role="alert">{message}</p>}
      {status === "email" ? (
        <>
          <p role="status">Confira sua caixa de entrada e abra o link de confirmação.</p>
          <p><Link href="/cadastro">Voltar ao cadastro</Link></p>
        </>
      ) : signupRedirectUrl() ? (
        <form className="account-form" action={register}>
          <label htmlFor="email">E-mail</label>
          <input id="email" name="email" type="email" autoComplete="username" maxLength={254} required />
          <label htmlFor="password">Senha</label>
          <input id="password" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={72}
            aria-describedby="password-help" required />
          <small id="password-help">Use pelo menos 8 caracteres.</small>
          <button className="button" type="submit">Criar conta</button>
        </form>
      ) : <p>O cadastro por e-mail está indisponível neste ambiente.</p>}
      <p><Link href="/login">Ir para o login</Link></p>
    </main>
  );
}
