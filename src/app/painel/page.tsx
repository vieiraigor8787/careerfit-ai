import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionClient } from "../../server/supabase";
import { signOut } from "./actions";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string | string[] }>;
}) {
  const supabase = await getSessionClient();
  if (!supabase) redirect("/login");
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user || data.user.is_anonymous) redirect("/login");
  const { data: base } = await supabase.from("resume_bases").select("active_revision_id").maybeSingle();
  const { estado } = await searchParams;

  return (
    <main className="intro account resume-page flow-page">
      <p className="brand">CareerFit AI</p>
      <h1>Adapte seu currículo à vaga</h1>
      <p className="description">Use seu currículo base para destacar experiências relevantes em cada candidatura.</p>
      <section className="resume-section flow-card" aria-label="Começar">
        {base?.active_revision_id ? (
          <>
            <Link className="button" href="/painel/vagas">Adaptar para uma vaga</Link>
            <Link href="/painel/base">Editar meu currículo base</Link>
          </>
        ) : (
          <>
            <p>Salve seu currículo base uma vez para usar nas próximas vagas.</p>
            <Link className="button" href="/painel/base?voltar=vagas">Preparar meu currículo base</Link>
            <Link href="/painel/vagas">Ver minhas vagas</Link>
          </>
        )}
      </section>
      {estado === "saida" && <p role="alert">Não foi possível sair. Tente novamente.</p>}
      <form action={signOut}>
        <button className="flow-quiet-button" type="submit">Sair</button>
      </form>
    </main>
  );
}
