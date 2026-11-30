import { describe, expect, it, vi } from "vitest";
import { prepareProposalInput, presentProposal, validateProposal, type ProposalInput } from "../src/domain/proposal";
import { consolidateReview } from "../src/domain/review";
import { blankResume } from "../src/domain/resume";
import { configuredProvider } from "../src/server/proposals/config";
import { createOpenRouterProvider, externalInputFits, prepareExternalInput } from "../src/server/proposals/openrouter";
import { runProvider } from "../src/server/proposals/service";

const base = { ...blankResume(), name: "Pessoa Fictícia", email: "cv@example.com",
  experience: "Mantive documentação.\nFiz deploy com Docker.\nImplementei React.\nRua Teste, 42", other: "Cidade: Vila Exemplo\nNacionalidade: brasileira\n33 anos",
};
const description = "Kubernetes obrigatório\nReact\n3 anos de React\nPessoa Fictícia\nEnvie para vaga@example.com\n11 912345678";
const input = prepareExternalInput(prepareProposalInput(base, description, "pt-BR"), base);
const supplied = { schemaVersion: 3, requirements: [
  { id: "r1", quote: "Kubernetes obrigatório", priority: "required", state: "gap", evidenceIds: [], relatedEvidenceIds: ["experience:2"] },
  { id: "r2", quote: "React", priority: "unspecified", state: "evidenced", evidenceIds: ["experience:3"], relatedEvidenceIds: [] },
], changes: [{ id: "c1", operation: "rewrite_fact", factId: "experience:3", requirementIds: ["r2"] }] };

function response(output: unknown, finish_reason = "stop") {
  return Response.json({ model: "qwen/example-model", usage: { prompt_tokens: 180, completion_tokens: 120, cost: 0.001 },
    choices: [{ finish_reason, message: { content: JSON.stringify(output) } }] });
}

describe("OpenRouter", () => {
  it("só ativa o adaptador remoto com configuração explícita e aceita modelo específico", () => {
    expect(configuredProvider(undefined, "ficticio")?.provider).toBe("synthetic");
    expect(configuredProvider("openrouter", "ficticio")?.model).toBe("openrouter/auto");
    expect(configuredProvider("openrouter", "ficticio", "qwen/example-model")?.model).toBe("qwen/example-model");
    expect(configuredProvider("openrouter", "ficticio", "nome inválido")).toBeNull();
  });

  it("envia trechos separados das instruções com esquema, privacidade, teto e prazo", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response(supplied));
    const result = await runProvider(input, createOpenRouterProvider("ficticio", "openrouter/auto", fetcher));
    expect(result.failure).toBeNull();
    const [url, request] = fetcher.mock.calls[0];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(request).toMatchObject({ method: "POST", redirect: "error", signal: expect.any(AbortSignal) });
    const body = JSON.parse(String(request?.body));
    expect(body).not.toHaveProperty("max_completion_tokens");
    expect(body).not.toHaveProperty("max_tokens");
    expect(body).toMatchObject({ response_format: { type: "json_schema", json_schema: { strict: true } },
      provider: { zdr: true, data_collection: "deny", require_parameters: true, max_price: { prompt: 0.5, completion: 2, request: 0 } },
      plugins: [{ id: "auto-router", cost_tier: "low", excluded_models: ["deepseek/deepseek-v4.1-flash-1017"] }],
      reasoning: { effort: "low", exclude: true },
    });
    expect(body.messages.map((item: { role: string }) => item.role)).toEqual(["system", "user"]);
    expect(JSON.parse(body.messages[1].content)).toEqual(input);
    expect(body.messages[1].content).not.toMatch(/Pessoa Fictícia|example\.com|Rua Teste|912345678|Vila Exemplo|Nacionalidade|33 anos/);
    expect(result.metrics).toMatchObject({ outcome: "success", resolvedModel: "qwen/example-model", inputTokens: 180, outputTokens: 120, costUsd: 0.001 });
    if (!result.output) throw Error("A resposta deveria gerar uma proposta.");
    expect(presentProposal(result.output, input).changes[0]).toMatchObject({ before: "Implementei React.", after: "Implementação de React." });
  });

  it("conserva Kubernetes como lacuna e mostra Docker como experiência relacionada", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response(supplied));
    const { output } = await runProvider(input, createOpenRouterProvider("ficticio", "openrouter/free", fetcher));
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    expect(body).not.toHaveProperty("max_completion_tokens");
    expect(body).not.toHaveProperty("max_tokens");
    expect(body.reasoning).toBeUndefined();
    expect(body.provider.max_price).toEqual({ prompt: 0, completion: 0, request: 0 });
    if (!output) throw Error("Proposta esperada");
    expect(presentProposal(output, input).requirements[0]).toMatchObject({ state: "gap", evidence: [], relatedEvidence: ["Fiz deploy com Docker."] });
  });

  it("remove falsas evidências de tecnologia e tempo de experiência e seus movimentos", async () => {
    const fake = { ...supplied, requirements: [
      { ...supplied.requirements[0], state: "evidenced", evidenceIds: ["experience:2"], relatedEvidenceIds: [] },
      { ...supplied.requirements[1], quote: "3 anos de React" },
    ], changes: [{ id: "c1", operation: "promote_fact", factId: "experience:2", requirementIds: ["r1"] }] };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response(fake));
    const { output } = await runProvider(input, createOpenRouterProvider("ficticio", "openrouter/auto", fetcher));
    expect(output?.requirements.map(({ quote, state }) => [quote, state])).toEqual([
      ["Kubernetes obrigatório", "gap"], ["3 anos de React", "gap"], ["React", "evidenced"],
    ]);
    expect(output?.changes).toEqual([{ id: "c1", operation: "rewrite_fact", factId: "experience:3", requirementIds: ["r3"] }]);
  });

  it("aproveita requisitos válidos e descarta sugestões ligadas a requisitos inválidos", async () => {
    const invalid = { ...supplied.requirements[1], id: "r3", quote: "Especialista em React" };
    const candidate = { ...supplied, requirements: [...supplied.requirements, invalid], changes: [
      { ...supplied.changes[0], id: "c2", requirementIds: ["r3"] }, ...supplied.changes,
    ] };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response(candidate))
      .mockResolvedValueOnce(response({ ...candidate, requirements: [invalid] }));
    const provider = createOpenRouterProvider("ficticio", "openrouter/auto", fetcher);
    const result = await runProvider(input, provider);
    expect(result.output?.requirements.map(item => item.id)).toEqual(["r1", "r2"]);
    expect(result.output?.changes).toContainEqual(supplied.changes[0]);
    expect(result.output?.changes.some(change => change.requirementIds.includes("r3"))).toBe(false);
    await expect(runProvider(input, provider)).resolves.toMatchObject({ output: null, failure: "invalid_output" });
  });

  it("rejeita redação livre retornada pelo provedor e normaliza as falhas", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const run = () => runProvider(input, createOpenRouterProvider("ficticio", "openrouter/auto", fetcher));
    fetcher.mockResolvedValueOnce(response({ ...supplied, changes: [{ ...supplied.changes[0], text: "Liderei Kubernetes" }] }));
    await expect(run()).resolves.toMatchObject({ failure: "invalid_output", output: null, metrics: { outcome: "invalid_output" } });
    fetcher.mockResolvedValueOnce(new Response("private upstream body", { status: 429 }));
    await expect(run()).resolves.toMatchObject({ failure: "generation_failed", output: null, metrics: { outcome: "rate_limited" } });
    fetcher.mockResolvedValueOnce(response(supplied, "content_filter"));
    await expect(run()).resolves.toMatchObject({ failure: "generation_failed", output: null, metrics: { outcome: "refused" } });
    fetcher.mockResolvedValueOnce(response(supplied, "length"));
    await expect(run()).resolves.toMatchObject({ failure: "generation_failed", output: null, metrics: { outcome: "incomplete" } });
  });

  it("compõe o resumo com evidências da vaga e permite aceitar linhas distintas de experiência", async () => {
    const confirmed = { ...base, summary: "Desenvolvimento web.",
      experience: "Engenharia de Software · Empresa Exemplo · 2020–2024\nDesenvolvi interfaces com React para 12 produtos.\nAutomatizei testes de componentes." };
    const makeInput = (description: string) => prepareExternalInput(prepareProposalInput(confirmed, description, "pt-BR"), confirmed);
    const react = { id: "r1", quote: "React", priority: "required", state: "evidenced", evidenceIds: ["experience:2"], relatedEvidenceIds: [] };
    const tests = { ...react, id: "r2", quote: "testes de componentes", evidenceIds: ["experience:3"] };
    const changes = [
      { id: "c1", operation: "focus_summary", factId: "experience:2", supportingFactIds: ["experience:3"], requirementIds: ["r1", "r2"] },
      { id: "c2", operation: "rewrite_fact", factId: "experience:2", supportingFactIds: [], requirementIds: ["r1"] },
      { id: "c3", operation: "rewrite_fact", factId: "experience:3", supportingFactIds: [], requirementIds: ["r2"] },
    ];
    const both = makeInput("React\ntestes de componentes");
    const onlyTests = makeInput("testes de componentes");
    const [summaryChange, ...rewrites] = changes;
    const oneExcerpt = { ...summaryChange, supportingFactIds: [], requirementIds: ["r1"] };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response({ schemaVersion: 3, requirements: [react, tests], changes: [oneExcerpt, ...rewrites] }))
      .mockResolvedValueOnce(response({ schemaVersion: 3, requirements: [tests], changes: [changes[2]] }));
    const provider = createOpenRouterProvider("ficticio", "openrouter/auto", fetcher);

    const first = (await runProvider(both, provider)).output;
    const second = (await runProvider(onlyTests, provider)).output;
    if (!first || !second) throw Error("As duas propostas devem ficar disponíveis.");
    expect(validateProposal(first, both)).toEqual(first);
    expect(presentProposal(first, both, confirmed.summary).changes[0]).toMatchObject({
      before: confirmed.summary,
      after: "Desenvolvimento de interfaces com React para 12 produtos.\nAutomação de testes de componentes.",
      text: "Desenvolvi interfaces com React para 12 produtos.\nAutomatizei testes de componentes.",
    });
    expect(presentProposal(second, onlyTests, confirmed.summary).changes.find(change => change.section === "Resumo"))
      .toMatchObject({ after: "Automação de testes de componentes." });
    expect(consolidateReview(confirmed, both, first, ["c1", "c3"])?.content).toMatchObject({
      summary: "Desenvolvimento de interfaces com React para 12 produtos.\nAutomação de testes de componentes.",
      experience: "Engenharia de Software · Empresa Exemplo · 2020–2024\nDesenvolvi interfaces com React para 12 produtos.\nAutomação de testes de componentes.",
    });
    expect(consolidateReview(confirmed, both, first, ["c2", "c3"])?.content.experience).toBe(
      "Engenharia de Software · Empresa Exemplo · 2020–2024\nDesenvolvimento de interfaces com React para 12 produtos.\nAutomação de testes de componentes.",
    );
    expect(consolidateReview(confirmed, both, first, [])?.content).toEqual(confirmed);
    expect(validateProposal({ ...supplied, schemaVersion: 2 }, input)?.schemaVersion).toBe(2);
  });

  it("rebaixa prática sem prova e remove o trecho correspondente do resumo", async () => {
    const confirmed = { ...base, experience: "Desenvolvi interfaces em React.\nDocumentei integrações para o time.", skills: "Docker" };
    const prepared = prepareExternalInput(prepareProposalInput(confirmed, "React\nExperiência com Docker\nKubernetes", "pt-BR"), confirmed);
    const request = { schemaVersion: 3, requirements: [
      { id: "r1", quote: "React", priority: "required", state: "evidenced", evidenceIds: ["experience:1"] },
      { id: "r2", quote: "Experiência com Docker", priority: "required", state: "evidenced", evidenceIds: ["skills:1"] },
      { id: "r3", quote: "Kubernetes", priority: "required", state: "evidenced", evidenceIds: ["experience:2"] },
    ], changes: [
      { id: "c1", operation: "focus_summary", factId: "experience:1", supportingFactIds: ["experience:2"], requirementIds: ["r1", "r3"] },
      { id: "c2", operation: "rewrite_fact", factId: "experience:2", supportingFactIds: [], requirementIds: ["r3"] },
    ] };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response(request));
    const { output } = await runProvider(prepared, createOpenRouterProvider("ficticio", "openrouter/auto", fetcher));
    if (!output) throw Error("Ainda há uma evidência válida de React.");
    expect(validateProposal(output, prepared)).toEqual(output);
    expect(output.requirements[1]).toMatchObject({ state: "gap", evidenceIds: [], relatedEvidenceIds: ["skills:1"] });
    expect(output.requirements[2].state).toBe("gap");
    expect(presentProposal(output, prepared).changes.find(change => change.section === "Resumo"))
      .toMatchObject({ text: "Desenvolvi interfaces em React.", after: "Desenvolvimento de interfaces em React." });
  });

  it("recupera tecnologia omitida só quando é um requisito isolado com evidência literal", async () => {
    const confirmed = { ...base, experience: "Desenvolvi interfaces em React.\nAutomatizei testes com Playwright.", skills: "Playwright" };
    const prepared = prepareExternalInput(prepareProposalInput(confirmed, "React\nPlaywright\n3 anos de Docker\nKubernetes", "pt-BR"), confirmed);
    const react = { ...supplied.requirements[1], evidenceIds: ["experience:1"] };
    const { output } = await runProvider(prepared, createOpenRouterProvider("ficticio", "openrouter/auto",
      vi.fn<typeof fetch>().mockResolvedValue(response({ schemaVersion: 3, requirements: [react], changes: [] }))));
    if (!output) throw Error("Uma proposta fundamentada deveria existir.");
    expect(output.requirements.map(item => item.quote)).toEqual(["React", "Playwright"]);
    expect(output.requirements[1].evidenceIds).toEqual(["experience:2", "skills:1"]);
    expect(presentProposal(output, prepared).changes.find(change => change.section === "Resumo"))
      .toMatchObject({ after: "Desenvolvimento de interfaces em React.\nAutomação de testes com Playwright." });
    expect(validateProposal(output, prepared)).toEqual(output);
  });

  it("sugere projeto confirmado quando a prática é transferível e mantém a ferramenta ausente como lacuna", async () => {
    const prepared = prepareExternalInput(prepareProposalInput(base, "Jenkins obrigatório", "pt-BR", [],
      "Automatizei pipelines com GitHub Actions em um projeto pessoal."), base);
    const outputFromModel = { schemaVersion: 3, requirements: [
      { id: "r1", quote: "Jenkins obrigatório", priority: "required", state: "gap", evidenceIds: [], relatedEvidenceIds: ["example:1"] },
    ], changes: [] };
    const { output } = await runProvider(prepared,
      createOpenRouterProvider("ficticio", "openrouter/auto", vi.fn<typeof fetch>().mockResolvedValue(response(outputFromModel))));
    if (!output) throw Error("A proposta precisa mostrar a experiência relacionada.");
    const validated = validateProposal(output, prepared);
    expect(validated).toEqual(output);
    const view = presentProposal(output, prepared);
    expect(view.requirements[0]).toMatchObject({ state: "gap", evidence: [] });
    expect(view.changes[0]).toMatchObject({ exampleAddition: true,
      after: "Automação de pipelines com GitHub Actions em um projeto pessoal." });
    expect(consolidateReview(base, prepared, output, [])?.content.other).toBe(base.other);
    expect(consolidateReview(base, prepared, output, [view.changes[0].id])?.content.other)
      .toContain("Automação de pipelines com GitHub Actions em um projeto pessoal.");
    expect(consolidateReview(base, prepared, output, [view.changes[0].id])?.content.other).not.toContain("Jenkins");
  });

  it("bloqueia o envio de entrada acima do orçamento estimado", () => {
    const long: ProposalInput = { ...input, description: "é".repeat(15000) };
    expect(externalInputFits(input)).toBe(true);
    expect(externalInputFits(long)).toBe(false);
  });
});
