import { describe, expect, it } from "vitest";
import { blankResume, isRevisionId, maxResumeCharacters, parseResumeContent } from "../src/domain/resume";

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
});
