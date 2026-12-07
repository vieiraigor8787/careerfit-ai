import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseProposalRequest, prepareProposalInput, presentProposal, validateProposal } from "../src/domain/proposal";
import { blankResume, organizeImportedCopy } from "../src/domain/resume";
import { consolidateReview } from "../src/domain/review";
import { configuredProvider } from "../src/server/proposals/config";
import { syntheticProvider } from "../src/server/proposals/provider";
import { runProvider } from "../src/server/proposals/service";

const base = {
  ...blankResume(), name: "Pessoa Fictícia", email: "pessoa@example.com",
  experience: "Documentei testes.\nConstruí uma interface com React.",
  other: "Pessoa Fictícia\nContato: pessoa@example.com\n(11) 98888-7777\nhttps://example.com/perfil",
};
const input = prepareProposalInput(base, "- React\n- Kubernetes obrigatório", "pt-BR");

describe("proposta de adaptação", () => {
  it("usa IDs das versões e aceita apenas os idiomas previstos", () => {
    const request = { snapshotId: randomUUID(), baseRevisionId: randomUUID(), idempotencyKey: randomUUID(), language: "pt-BR" };
    expect(parseProposalRequest(request)).toEqual(request);
    expect(parseProposalRequest({ ...request, language: "es" })).toBeNull();
    expect(parseProposalRequest({ ...request, snapshotId: "texto colado" })).toBeNull();
  });

  it("só aceita fatos das observações com confirmação explícita", () => {
    const request = { snapshotId: randomUUID(), baseRevisionId: randomUUID(), idempotencyKey: randomUUID(), language: "pt-BR" };
    const observations = { guidance: "  Destaque investigações.  ", facts: "\nUsei AWS para consultar logs.\r\n\n" };
    expect(parseProposalRequest({ ...request, observations })).toBeNull();
    expect(parseProposalRequest({ ...request, observations, observationsConfirmed: true })?.observations)
      .toEqual({ guidance: "Destaque investigações.", facts: "Usei AWS para consultar logs." });
    expect(parseProposalRequest({ ...request, observations: { guidance: "Priorize integrações." } })).not.toBeNull();
    expect(parseProposalRequest({ ...request, observations: { facts: "x".repeat(421) }, observationsConfirmed: true })).toBeNull();
  });

  it("prepara trechos estáveis e exclui os contatos reconhecidos", () => {
    expect(input.facts).toEqual([
      { id: "experience:1", section: "experience", text: "Documentei testes." },
      { id: "experience:2", section: "experience", text: "Construí uma interface com React." },
    ]);
  });

  it("vai de requisito a evidência e propõe redação, preservando a lacuna", async () => {
    const result = await runProvider(input, syntheticProvider);
    expect(result.failure).toBeNull();
    if (!result.output) throw new Error("A fixture deveria gerar uma proposta.");
    const view = presentProposal(result.output, input);
    expect(view.requirements).toEqual([
      { id: "r1", state: "evidenced", priority: "unspecified", quote: "React", evidence: [base.experience.split("\n")[1]] },
      { id: "r2", state: "gap", priority: "required", quote: "Kubernetes obrigatório", evidence: [] },
    ]);
    expect(view.changes).toEqual([
      { id: "c1", section: "Resumo", text: "Construí uma interface com React.", before: "", after: "Construção de uma interface com React." },
      { id: "c2", section: "Experiência", text: "Construí uma interface com React.", before: "Construí uma interface com React.", after: "Construção de uma interface com React." },
    ]);
  });

  it("adapta a mesma base a duas vagas distintas com antes, sugestão e evidência", async () => {
    const original = "Desenvolvi interfaces em React e escrevi testes de componentes.";
    const confirmed = { ...base, summary: "Atuação em produtos digitais.", experience: `Empresa A · 2020–2024\n- ${original}` };
    const design = prepareProposalInput(confirmed, "Atue na construção de interfaces com React.", "pt-BR");
    const quality = prepareProposalInput(confirmed, "Trabalhe com testes de componentes e garanta a qualidade.\nCypress obrigatório", "pt-BR");
    const [forDesign, forQuality] = await Promise.all([runProvider(design, syntheticProvider), runProvider(quality, syntheticProvider)]);
    if (!forDesign.output || !forQuality.output) throw Error("As duas vagas devem gerar sugestões.");
    const first = presentProposal(forDesign.output, design, confirmed.summary);
    const second = presentProposal(forQuality.output, quality, confirmed.summary);
    expect(first.changes[0]).toMatchObject({ before: confirmed.summary, after: "Desenvolvimento de interfaces em React e escrita de testes de componentes.", text: `- ${original}` });
    expect(second.changes[0]).toMatchObject({ before: confirmed.summary, after: "Escrita de testes de componentes e desenvolvimento de interfaces em React.", text: `- ${original}` });
    expect(second.requirements.find(item => item.quote === "Cypress obrigatório")).toMatchObject({ state: "gap", evidence: [] });
    const accepted = consolidateReview(confirmed, quality, forQuality.output, [second.changes[1].id]);
    expect(accepted?.content).toEqual({ ...confirmed, experience: `Empresa A · 2020–2024\n- ${second.changes[0].after}` });
    expect(consolidateReview(confirmed, quality, forQuality.output, [])?.content).toEqual(confirmed);
    expect(confirmed.experience).toContain(original);
  });

  it("adapta o texto de um currículo importado sem mover dados de contato para o resumo", async () => {
    const imported = { ...base, experience: "", summary: "Contato: cv@example.com",
      other: "Agência A · 2020–2024\nImplementei interfaces com React e documentei testes de componentes." };
    const importedInput = prepareProposalInput(imported, "React", "pt-BR");
    const { output } = await runProvider(importedInput, syntheticProvider);
    expect(output?.changes.map(change => change.operation)).toEqual(["rewrite_fact"]);
    if (!output) throw Error("A experiência importada deveria ter uma sugestão.");
    expect(consolidateReview(imported, importedInput, output, [output.changes[0].id])?.content.summary).toBe(imported.summary);
  });

  it("prioriza evidência em inglês e preserva empresa, cargo, datas e métricas", async () => {
    const confirmed = { ...base, summary: "Front-end development.",
      experience: "Front-end Engineer · Estúdio Árvore · 2020–2024\nDeveloped interfaces in React and wrote component tests for 12 components.", other: "" };
    const english = prepareProposalInput(confirmed, "We need component tests.\nCypress required", "en");
    const { output } = await runProvider(english, syntheticProvider);
    if (!output) throw Error("A fixture inglesa precisa de sugestões.");
    const view = presentProposal(output, english, confirmed.summary);
    expect(view.requirements.find(item => item.quote.includes("Cypress"))).toMatchObject({ state: "gap", evidence: [] });
    const result = consolidateReview(confirmed, english, output, view.changes.map(item => item.id));
    expect(result?.content.summary).toBe("Writing of component tests for 12 components and development of interfaces in React.");
    expect(result?.content.experience).toBe(`Front-end Engineer · Estúdio Árvore · 2020–2024\n${result?.content.summary}`);
    expect(result?.content.email).toBe(confirmed.email);
  });

  it("bloqueia referências de outra base, trechos ausentes e operações de escrita", async () => {
    const { output } = await runProvider(input, syntheticProvider);
    if (!output) throw new Error("A fixture deveria gerar uma proposta.");
    const requirement = output.requirements[0];
    expect(validateProposal({ ...output, requirements: [{ ...requirement, evidenceIds: ["other:1"] }] }, input)).toBeNull();
    expect(validateProposal({ ...output, requirements: [{ ...requirement, quote: "Terraform" }] }, input)).toBeNull();
    expect(validateProposal({ ...output, changes: [{ ...output.changes[0], operation: "rewrite" }] }, input)).toBeNull();
    expect(validateProposal({ ...output, changes: [{ ...output.changes[0], requirementIds: ["r2"] }] }, input)).toBeNull();
  });

  it("mantém lacuna quando o trecho menciona a tecnologia como ausente", async () => {
    const request = prepareProposalInput({ ...base, experience: "Ainda não trabalhei com React." }, "React obrigatório", "pt-BR");
    const { output } = await runProvider(request, syntheticProvider);
    expect(output?.requirements[0]).toMatchObject({ priority: "required", state: "gap", evidenceIds: [] });
  });

  it("verifica tecnologias de uma lista separadamente e preserva um requisito de duração", async () => {
    const verified = { ...base, experience: "Implementei interfaces no React.\nDesenvolvi automações com TypeScript." };
    const request = prepareProposalInput(verified, "Experiência com React, TypeScript e Cypress.\n3 anos de React obrigatório", "pt-BR");
    const { output } = await runProvider(request, syntheticProvider);
    expect(output?.requirements.map(({ quote, state }) => [quote, state])).toEqual([
      ["React", "evidenced"], ["TypeScript", "evidenced"], ["Cypress", "gap"], ["3 anos de React obrigatório", "gap"],
    ]);
    expect(output?.requirements.at(-1)).toMatchObject({ evidenceIds: [], relatedEvidenceIds: ["experience:1"] });
  });

  it("separa requisitos unidos e só inclui um trecho importado quando a pessoa o aceita", async () => {
    const original = { ...base, name: "Pessoa Fictícia", summary: "Atuação web.",
      experience: "Desenvolvi interfaces com Svelte.\nImplementei telas em Angular.",
      other: "Pessoa Fictícia\nResumo profissional\nAtuação web.\nExperiência profissional\nImplementei endpoints em Node.js.\nIdiomas\nInglês",
    };
    const { content, importedEvidence } = organizeImportedCopy(original);
    const prepared = prepareProposalInput(content,
      "Experiência com Svelte Experiência com Angular\nExperiência com Node.js", "pt-BR", importedEvidence);
    const { output } = await runProvider(prepared, syntheticProvider);
    if (!output) throw Error("Proposta esperada.");
    expect(output.requirements.map(({ quote, state }) => [quote, state])).toEqual([
      ["Experiência com Svelte", "evidenced"], ["Experiência com Angular", "evidenced"], ["Experiência com Node.js", "evidenced"],
    ]);
    const addition = output.changes.find(item => item.operation === "include_imported_fact");
    expect(addition).toMatchObject({ factId: "imported:1" });
    if (!addition) throw Error("Inclusão esperada.");
    expect(validateProposal(output, prepared)).toEqual(output);
    expect(consolidateReview(content, prepared, output, [])?.content.other).toBe("Idiomas\nInglês");
    expect(consolidateReview(content, prepared, output, [addition.id])?.content.experience).toBe(
      original.experience + "\nImplementei endpoints em Node.js.",
    );
    expect(original.other).toContain("Resumo profissional");
  });

  it("apresenta uma competência listada como evidência parcial quando a vaga pede prática", async () => {
    const input = prepareProposalInput({ ...base, skills: "TypeScript" }, "Experiência com TypeScript", "pt-BR");
    const { output } = await runProvider(input, syntheticProvider);
    expect(output?.requirements.find(item => item.quote === "Experiência com TypeScript")).toMatchObject({
      state: "gap", evidenceIds: [], relatedEvidenceIds: ["skills:1"],
    });
  });

  it("transforma resposta inválida e exceção em falhas sem conteúdo publicável", async () => {
    const invalid = { ...syntheticProvider, generate: async () => ({ content: { schemaVersion: 1, requirements: [], changes: [] } }) };
    const failed = { ...syntheticProvider, generate: async () => { throw new Error("segredo fictício"); } };
    await expect(runProvider(input, invalid)).resolves.toMatchObject({ output: null, failure: "invalid_output" });
    await expect(runProvider(input, failed)).resolves.toMatchObject({ output: null, failure: "generation_failed" });
  });

  it("usa o modo de teste quando a configuração está vazia e recusa provedor indisponível", () => {
    expect(configuredProvider(undefined)).toBe(syntheticProvider);
    expect(configuredProvider("synthetic")).toBe(syntheticProvider);
    expect(configuredProvider("openrouter")).toBeNull();
  });
});
