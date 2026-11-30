import { describe, expect, it } from "vitest";
import { blankResume, isRevisionId, maxResumeCharacters, organizeImportedCopy, parseResumeContent } from "../src/domain/resume";

describe("currículo base", () => {
  it("preserva fatos e acentos e normaliza espaços e quebras", () => {
    const input = { ...blankResume(), name: "  Pessoa de Teste ", other: " Integração\r\nTestes  " };
    expect(parseResumeContent(input)).toEqual({
      ...blankResume(), name: "Pessoa de Teste", other: "Integração\nTestes",
    });
  });

  it("recusa entradas sem nome, sem conteúdo, com e-mail inválido ou grandes demais", () => {
    const input = { ...blankResume(), name: "Pessoa de Teste", other: "Experiência" };
    expect(parseResumeContent({ ...input, name: " " })).toBeNull();
    expect(parseResumeContent({ ...input, other: "" })).toBeNull();
    expect(parseResumeContent({ ...input, email: "invalido" })).toBeNull();
    expect(parseResumeContent({ ...input, skills: "a".repeat(maxResumeCharacters) })).toBeNull();
    expect(parseResumeContent({ ...input, skills: [false] })).toBeNull();
  });

  it("valida identificadores de revisão", () => {
    expect(isRevisionId("d62cdbd1-6f72-4cc8-a257-0822a230a90f")).toBe(true);
    expect(isRevisionId("revisão 2")).toBe(false);
    expect(isRevisionId(null)).toBe(false);
  });

  it("prefere seções revisadas e aproveita formação e idiomas da cópia importada", () => {
    const base = { ...blankResume(), name: "Pessoa Fictícia", email: "cv@example.com",
      summary: "Resumo ajustado.", experience: "Desenvolvi interfaces em React.",
      other: "PESSOA FICTÍCIA\ncv@example.com\nResumo profissional\nResumo antigo.\nExperiência Profissional\nExperiência antiga.\nFormação Acadêmica\nComputação\nIdiomas\nPessoa Fictícia\nInglês",
    };
    expect(organizeImportedCopy(base)).toEqual({
      content: { ...base, education: "Computação", other: "Idiomas\nInglês" },
      importedEvidence: [{ section: "summary", text: "Resumo antigo." }, { section: "experience", text: "Experiência antiga." }],
    });
    expect(base.other).toContain("Resumo antigo.");
  });

  it("organiza um currículo inteiramente importado e preserva texto livre sem estrutura", () => {
    const importedOnly = { ...blankResume(), name: "Pessoa Fictícia", other: "Pessoa Fictícia\nResumo\nAtuação web.\nExperiência\nFiz interfaces." };
    expect(organizeImportedCopy(importedOnly)).toEqual({
      content: { ...importedOnly, summary: "Atuação web.", experience: "Fiz interfaces.", other: "" }, importedEvidence: [],
    });
    const notes = { ...importedOnly, summary: "Atuação web.", other: "Mensagens de acessibilidade\nArtigo de exemplo" };
    expect(organizeImportedCopy(notes).content).toBe(notes);
  });
});
