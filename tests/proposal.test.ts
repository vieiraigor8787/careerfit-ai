import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseProposalRequest, prepareProposalInput, presentProposal, validateProposal } from "../src/domain/proposal";
import { blankResume } from "../src/domain/resume";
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

  it("prepara trechos estáveis e exclui os contatos reconhecidos", () => {
    expect(input.facts).toEqual([
      { id: "experience:1", section: "experience", text: "Documentei testes." },
      { id: "experience:2", section: "experience", text: "Construí uma interface com React." },
    ]);
  });

  it("vai de requisito a evidência e mudança de posição, preservando a lacuna", async () => {
    const result = await runProvider(input, syntheticProvider);
    expect(result.failure).toBeNull();
    if (!result.output) throw new Error("A fixture deveria gerar uma proposta.");
    const view = presentProposal(result.output, input);
    expect(view.requirements).toEqual([
      { id: "r1", state: "evidenced", priority: "unspecified", quote: "React", evidence: [base.experience.split("\n")[1]] },
      { id: "r2", state: "gap", priority: "required", quote: "Kubernetes obrigatório", evidence: [] },
    ]);
    expect(view.changes).toEqual([
      { id: "c1", section: "Experiência", text: "Construí uma interface com React.", before: 2, after: 1 },
    ]);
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
