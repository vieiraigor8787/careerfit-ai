import { expect, it } from "vitest";
import { resumeDocument, reviewTemplateForLanguage } from "../src/domain/export";
import { prepareProposalInput } from "../src/domain/proposal";
import { editableResume, mergeResumeImport, readResumeEntries, suggestImportedResume, writeResumeEntries } from "../src/domain/resume-editor";
import { blankResume, parseResumeContent, resumeModelFields } from "../src/domain/resume";
import { consolidateReview, readReviewContent } from "../src/domain/review";
import { syntheticProvider } from "../src/server/proposals/provider";
import { runProvider } from "../src/server/proposals/service";
import { renderDocx, resumeHtml } from "../src/server/exports/renderers";
import { extractDocument } from "../src/server/resume/extract-document.mjs";

const content = ["Pessoa Fictícia", "Desenvolvedora Front-End",
  "Recife, PE | (81) 90000-0000 | fake@example.com", "LinkedIn: https://example.com/perfil",
  "RESUMO PROFISSIONAL", "Desenvolvimento de interfaces web.",
  "COMPETÊNCIAS TÉCNICAS", "Front-end: React",
  "EXPERIÊNCIA PROFISSIONAL", "Empresa Fictícia | Desenvolvedora", "Julho de 2021 – Atual | Remoto",
  "• Desenvolvi interfaces.",
  "PROJETOS RELEVANTES", "Criei uma ferramenta de suporte.",
  "FORMAÇÃO ACADÊMICA", "Sistemas de Informação",
  "IDIOMAS E CERTIFICAÇÕES", "Inglês intermediário.",
].join("\n");

it("distribui seções e contatos do arquivo e conserva os campos preenchidos", () => {
  const parsed = suggestImportedResume(content);
  expect(parsed).toMatchObject({ name: "Pessoa Fictícia", professionalTitle: "Desenvolvedora Front-End", city: "Recife, PE",
    phone: "(81) 90000-0000", email: "fake@example.com", linkedin: "https://example.com/perfil",
    projects: "Criei uma ferramenta de suporte.", education: "Sistemas de Informação", languages: "Inglês intermediário." });
  const existing = { ...blankResume(), name: parsed.name, summary: "Meu resumo.", other: content };
  expect(editableResume(existing)).toMatchObject({ summary: "Meu resumo.", projects: parsed.projects });
  const entries = readResumeEntries(parsed.experience, "experience");
  expect(entries).toEqual([{ label: "Empresa Fictícia | Desenvolvedora", detail: "Julho de 2021 – Atual | Remoto", notes: "• Desenvolvi interfaces." }]);
  expect(readResumeEntries(writeResumeEntries(entries), "experience")).toEqual(entries);
  expect(mergeResumeImport(existing, parsed).other).toContain("Desenvolvimento de interfaces web.");
  expect(suggestImportedResume("Um trecho avulso.").other).toBe("Um trecho avulso.");
});

it("preserva o modelo na revisão e gera a ordem, as fontes e as seções previstas", async () => {
  const parsed = suggestImportedResume(content);
  const saved = parseResumeContent({ ...Object.fromEntries(resumeModelFields.map(({ key }) => [key, ""])),
    ...parsed, modelVersion: 1, experience: writeResumeEntries(readResumeEntries(parsed.experience, "experience")),
    projects: "## Projeto um\n> https://example.com/projeto\nCriei um painel.\n\n## Projeto dois\nCriei uma ferramenta de suporte com React.",
    certifications: "Certificação de exemplo.",
  });
  if (!saved) throw Error("O modelo preenchido deveria ser válido.");
  expect(readReviewContent(saved)).toEqual(saved);
  const document = resumeDocument(saved, reviewTemplateForLanguage("pt-BR"), "pt-BR");
  if (!document) throw Error("O modelo preenchido deveria renderizar.");
  expect(document.sections.map(section => section.title)).toEqual(["RESUMO PROFISSIONAL", "COMPETÊNCIAS TÉCNICAS",
    "EXPERIÊNCIA PROFISSIONAL", "PROJETOS RELEVANTES", "FORMAÇÃO ACADÊMICA", "IDIOMAS E CERTIFICAÇÕES"]);
  expect(resumeHtml(document)).toContain('<p class="entry-detail">Julho de 2021 – Atual | Remoto</p>');
  expect(resumeHtml(document)).toContain("font-size: 29pt");
  const word = await extractDocument(await renderDocx(document), "docx");
  expect(word.text).toContain("Desenvolvedora Front-End");
  expect(word.text).toContain("Certificação de exemplo.");
  const input = prepareProposalInput(saved, "React", "pt-BR");
  const { facts } = input;
  expect(facts.some(item => item.section === "projects" && item.text.includes("ferramenta"))).toBe(true);
  const { output } = await runProvider(input, syntheticProvider);
  if (!output) throw Error("A proposta de teste deveria ser válida.");
  const approved = consolidateReview(saved, input, output, output.changes.map(change => change.id));
  expect(approved?.content.projects).toBe(saved.projects);
  expect(facts.map(item => item.text).join(" ")).not.toMatch(/90000|Recife|fake@example|Julho/);
});
