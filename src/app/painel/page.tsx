import Link from "next/link";
import { redirect } from "next/navigation";
import { getSignedInUser } from "../../server/supabase";
import { signOut } from "./actions";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string | string[] }>;
}) {
  const user = await getSignedInUser();
  if (!user) redirect("/login");
  const { estado } = await searchParams;

  return (
    <main className="intro account">
      <p className="brand">CareerFit AI</p>
      <h1>Seu painel</h1>
      {user.email && <p className="description">{user.email}</p>}
      <Link className="button" href="/painel/base">Currículo base</Link>
      <Link className="button" href="/painel/vagas">Vagas</Link>
      {estado === "saida" && <p role="alert">Não foi possível sair. Tente novamente.</p>}
      <form action={signOut}>
        <button className="button" type="submit">Sair</button>
      </form>
    </main>
  );
}
