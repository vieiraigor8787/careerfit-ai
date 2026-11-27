import { describe, expect, it } from "vitest";
import { canonicalJobUrl, parseJobContent } from "../src/domain/job";
import { extractJobPosting } from "../src/server/job/extract";

const goodUrl = "https://cvortex.vagas.solides.com.br/vaga/1234";
const posting = {
  "@context": "https://schema.org", "@type": "JobPosting", title: "Engenharia de Software",
  hiringOrganization: { name: "Empresa Fictícia" },
  description: "<h2>Atividades</h2><p>Testes &amp; documentação.</p><script>REMOVER</script><ul><li>React</li><li>SQL</li></ul>",
};
const structured = (value: unknown) => `<script type="application/ld+json">${JSON.stringify(value).replaceAll("<", "\\u003c")}</script>`;

describe("vaga confirmada", () => {
  it("preserva quebras de linha e aceita empresa opcional", () => {
    expect(parseJobContent({ title: " Produto ", company: "", description: "Tarefa\r\nRequisito." }))
      .toEqual({ title: "Produto", company: "", description: "Tarefa\nRequisito." });
  });

  it("rejeita campos obrigatórios vazios, controles e descrição longa", () => {
    const valid = { title: "Produto", company: "", description: "Experiência" };
    expect(parseJobContent({ ...valid, title: "   " })).toBeNull();
    expect(parseJobContent({ ...valid, description: "a".repeat(30001) })).toBeNull();
    expect(parseJobContent({ ...valid, company: "A\nB" })).toBeNull();
  });

  it("reconstrói apenas a URL canônica e elimina parâmetros", () => {
    expect(canonicalJobUrl(" https://CVORTEX.vagas.solides.com.br:443/vaga/1234/?origem=privada#meio ")).toBe(goodUrl);
    for (const url of ["http://cvortex.vagas.solides.com.br/vaga/1234", "https://127.0.0.1/vaga/1234",
      "https://cvortex.vagas.solides.com.br.example.com/vaga/1234", "https://user@cvortex.vagas.solides.com.br/vaga/1234",
      "https://cvortex.vagas.solides.com.br:9443/vaga/1234", "https://cvortex.vagas.solides.com.br/outro/1234"]) {
      expect(canonicalJobUrl(url)).toBeNull();
    }
  });
});

describe("descrição no HTML", () => {
  it("extrai apenas a descrição estruturada e converte a formatação em texto", () => {
    expect(extractJobPosting(`<nav>Menu alheio</nav>${structured({ "@graph": [posting] })}`)).toEqual({
      title: "Engenharia de Software", company: "Empresa Fictícia",
      description: "Atividades\n\nTestes & documentação.\n\nReact\n\nSQL",
    });
  });

  it("oferece colagem quando o anúncio está ausente, vazio ou ambíguo", () => {
    expect(extractJobPosting('<main>Entre para ver a vaga</main><script type="application/ld+json">{</script>')).toBeNull();
    expect(extractJobPosting(structured({ ...posting, description: "<p> </p>" }))).toBeNull();
    expect(extractJobPosting(`${structured(posting)}${structured(posting)}`)).toBeNull();
  });
});
