import { describe, expect, it } from "vitest";
import { isResumeFormat, resumeDocument, resumeHistoryCursor, reviewTemplateForLanguage } from "../src/domain/export";
import { blankResume } from "../src/domain/resume";
import { resumeHtml, renderDocx } from "../src/server/exports/renderers";
import { extractDocument } from "../src/server/resume/extract-document.mjs";

const base = { ...blankResume(), name: "Lúcia de Sá", email: "ficticia@example.com", experience: "2023–2025\n  Criação de aplicações",
  skills: "SQL & React", other: '<img src="https://example.com/ficticia">',
};
const document = resumeDocument(base, "ats-standard-v1", "pt-BR");
if (!document) throw Error("O currículo fictício deve usar o template padrão.");

describe("exportação ATS", () => {
  it("deriva a ordem e a indentação do preview e identifica os dois formatos", () => {
    expect(document.sections).toEqual([
      { title: "Experiência", lines: ["2023–2025", "  Criação de aplicações"] },
      { title: "Competências", lines: ["SQL & React"] },
      { title: "Texto do currículo", lines: [base.other] },
    ]);
    expect(resumeDocument(base, "modelo-inexistente", "pt-BR")).toBeNull();
    expect(["pdf", "docx", "xlsx"].filter(isResumeFormat)).toEqual(["pdf", "docx"]);
  });

  it("imprime o texto aprovado com os caracteres escapados e bloqueia recursos externos", () => {
    const html = resumeHtml(document);
    expect(html).toContain("<h1>Lúcia de Sá</h1>");
    expect(html).toContain("SQL &amp; React");
    expect(html).toContain("&lt;img src=&quot;https://example.com/ficticia&quot;&gt;");
    expect(html).not.toContain("<img");
    expect(html).toContain("default-src 'none'");
  });

  it("escreve parágrafos editáveis com contatos, acentos e ordem do preview", async () => {
    const word = await renderDocx(document);
    const result = await extractDocument(word, "docx");
    expect(result.status).toBe("ok");
    expect(result.text?.replace(/\s+/g, " ")).toBe([
      base.name, base.email, "Experiência", "2023–2025", "Criação de aplicações", "Competências", base.skills,
      "Texto do currículo", base.other,
    ].join(" "));
  });

  it("formata novas propostas com subtítulos, listas e contatos sem perder texto", async () => {
    const formatted = resumeDocument({ ...base, experience: "Front-end Engineer · Estúdio Exemplo · 2022–2025\n- Desenvolvi interfaces em React.\nAutomatizei testes.", other: "Cidade: Recife\nLinkedIn: exemplo" },
      "ats-standard-v1", "pt-BR", 4);
    if (!formatted) throw Error("O documento precisa de um template válido.");
    expect(formatted.contact).toEqual(["Cidade: Recife", "LinkedIn: exemplo"]);
    expect(resumeHtml(formatted)).toContain("<h3>Front-end Engineer · Estúdio Exemplo · 2022–2025</h3><ul><li>Desenvolvi interfaces em React.</li>");
    const result = await extractDocument(await renderDocx(formatted), "docx");
    expect(result.text?.replace(/\s+/gu, " ")).toContain("Cidade: Recife LinkedIn: exemplo Experiência Front-end Engineer");
    expect(result.text).toContain("Automatizei testes.");
  });

  it("renderiza os títulos em inglês com conteúdo fiel e preserva o template antigo", async () => {
    const englishBase = { ...blankResume(), name: "Lúcia de Sá", summary: "Front-end Engineer",
      experience: "Made interfaces at Estúdio Árvore · 2020–2024", skills: "React\nCSS" };
    const english = resumeDocument(englishBase, reviewTemplateForLanguage("en"), "en");
    if (!english) throw Error("O documento em inglês precisa de um template válido.");
    expect(english.sections.map(item => item.title)).toEqual(["Summary", "Experience", "Skills"]);
    expect(resumeHtml(english)).toContain('<html lang="en">');
    expect(resumeDocument(englishBase, reviewTemplateForLanguage("en"), "pt-BR")).toBeNull();
    expect(resumeDocument(englishBase, "ats-standard-v1", "en")?.sections[0].title).toBe("Resumo");
    const result = await extractDocument(await renderDocx(english), "docx");
    expect(result.text?.replace(/\s+/g, " ")).toBe(`Lúcia de Sá Summary Front-end Engineer Experience ${englishBase.experience} Skills React CSS`);
  });
});

describe("paginação do histórico", () => {
  it("aceita números de versão e ignora filtros fora do intervalo da coluna do banco", () => {
    expect(resumeHistoryCursor("1")).toBe(1);
    expect(resumeHistoryCursor("2147483647")).toBe(2147483647);
    for (const value of [undefined, ["1", "2"], "", "0", "-1", "3.1", "3e1", "2147483648"]) {
      expect(resumeHistoryCursor(value)).toBeNull();
    }
  });
});
