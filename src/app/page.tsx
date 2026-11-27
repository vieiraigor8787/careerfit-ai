import Link from "next/link";

export default function HomePage() {
  return (
    <main className="intro">
      <p className="brand">CareerFit AI</p>
      <h1>Adapte seu currículo para cada vaga</h1>
      <p className="description">
        Destaque sua experiência mais relevante, revise as sugestões e aprove o
        currículo antes de gerar PDF e Word.
      </p>
      <Link className="button" href="/login">Entrar</Link>
    </main>
  );
}
