import Link from "next/link";
import { redirect } from "next/navigation";
import { getSignedInUser } from "../../server/supabase";
import { signIn } from "./actions";

const messages = new Map([
  ["credenciais", "Não foi possível entrar. Confira seu e-mail e sua senha."],
  ["configuracao", "O serviço de login ainda não foi configurado."],
  ["indisponivel", "O serviço de login está indisponível. Tente novamente em instantes."],
  ["limite", "Muitas tentativas em pouco tempo. Aguarde um pouco antes de tentar novamente."],
  ["confirmacao", "Se você confirmou o e-mail, entre com a senha cadastrada. Se o link expirou, solicite um novo cadastro."],
]);

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string | string[] }>;
}) {
  if (await getSignedInUser()) redirect("/painel");
  const { estado } = await searchParams;
  const message = typeof estado === "string" ? messages.get(estado) : undefined;

  return (
    <main className="intro account">
      <Link className="brand" href="/">CareerFit AI</Link>
      <h1>Entrar</h1>
      <form className="account-form" action={signIn}>
        {message && <p role="alert">{message}</p>}
        <label htmlFor="email">E-mail</label>
        <input id="email" name="email" type="email" autoComplete="username" maxLength={254} required />
        <label htmlFor="password">Senha</label>
        <input id="password" name="password" type="password" autoComplete="current-password" maxLength={1024} required />
        <button className="button" type="submit">Entrar</button>
      </form>
      <p>Ainda não tem conta? <Link href="/cadastro">Criar conta</Link></p>
    </main>
  );
}
