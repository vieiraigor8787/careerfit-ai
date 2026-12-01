import { describe, expect, it, vi } from "vitest";
import { prepareProposalInput, presentProposal, validateProposal, type ProposalInput } from "../src/domain/proposal";
import { consolidateReview } from "../src/domain/review";
import { blankResume } from "../src/domain/resume";
import { configuredProvider } from "../src/server/proposals/config";
import { createOpenRouterProvider, externalInputFits, prepareExternalInput } from "../src/server/proposals/openrouter";
import { runProvider } from "../src/server/proposals/service";

const base = { ...blankResume(), name: "Pessoa Fictícia", email: "cv@example.com", summary: "Desenvolvimento web.",
  experience: "Engenheira de Software · Estúdio Exemplo · 2020–2024\n- Desenvolvi interfaces com React para 12 produtos.\nAutomatizei testes de componentes.\nRua Teste, 42",
  skills: "Docker", other: "Cidade: Vila Exemplo\nNacionalidade: brasileira\n33 anos",
};
function makeInput(description: string, examples = "") {
  return prepareExternalInput(prepareProposalInput(base, description, "pt-BR", [], examples), base);
}
const input = makeInput("React\nTestes de componentes\nExperiência com Docker\nKubernetes obrigatório\nPessoa Fictícia\nEnvie para vaga@example.com\n11 912345678");
const react = { id: "r1", quote: "React", priority: "required", state: "evidenced", evidenceIds: ["experience:2"], relatedEvidenceIds: [] };
const tests = { ...react, id: "r2", quote: "Testes de componentes", evidenceIds: ["experience:3"] };
const summary = { id: "c1", operation: "focus_summary", factId: "experience:2", supportingFactIds: ["experience:3"], requirementIds: ["r1", "r2"],
  replacement: "Desenvolvimento de interfaces em React para 12 produtos, com experiência em automação de testes de componentes." };
const rewrite = { id: "c2", operation: "rewrite_fact", factId: "experience:2", supportingFactIds: [], requirementIds: ["r1"],
  replacement: "Construí interfaces para 12 produtos usando React." };
const proposal = { schemaVersion: 4, requirements: [react, tests], changes: [summary, rewrite] };

function response(output: unknown, finish_reason = "stop") {
  return Response.json({ model: "qwen/example-model", usage: { prompt_tokens: 180, completion_tokens: 120, cost: 0.001 },
    choices: [{ finish_reason, message: { content: JSON.stringify(output) } }] });
}

function transport(output: unknown, supportedIds: string[] = []) {
  return vi.fn<typeof fetch>().mockResolvedValueOnce(response(output)).mockResolvedValueOnce(response({ supportedIds }));
}

describe("OpenRouter", () => {
  it("só ativa o adaptador remoto com configuração explícita e aceita modelo específico", () => {
    expect(configuredProvider(undefined, "ficticio")?.provider).toBe("synthetic");
    expect(configuredProvider("openrouter", "ficticio")?.model).toBe("openrouter/auto");
    expect(configuredProvider("openrouter", "ficticio", "qwen/example-model")?.model).toBe("qwen/example-model");
    expect(configuredProvider("openrouter", "ficticio", "nome inválido")).toBeNull();
  });

  it("guarda a nova redação auditada com evidências, preserva a vaga e aplica só o aceite", async () => {
    const fetcher = transport({ ...proposal, requirements: [react, { ...tests, relatedEvidenceIds: ["skills:1"] }], changes: [
      { ...summary, factId: "summary:1", supportingFactIds: ["summary:1", "experience:2", "experience:3"] },
      { ...rewrite, supportingFactIds: ["experience:2"] },
    ] }, ["c1", "c2"]);
    const { output, metrics } = await runProvider(input, createOpenRouterProvider("ficticio", "openrouter/auto", fetcher));
    const [url, request] = fetcher.mock.calls[0];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(request).toMatchObject({ method: "POST", redirect: "error", signal: expect.any(AbortSignal) });
    const body = JSON.parse(String(request?.body));
    expect(body).not.toHaveProperty("max_tokens");
    expect(body).toMatchObject({ response_format: { type: "json_schema", json_schema: { strict: true } },
      provider: { zdr: true, data_collection: "deny", require_parameters: true, max_price: { prompt: 0.5, completion: 2, request: 0 } } });
    expect(JSON.parse(body.messages[1].content)).toEqual(input);
    expect(body.messages[1].content).not.toMatch(/Pessoa Fictícia|example\.com|Rua Teste|912345678|Vila Exemplo|Nacionalidade|33 anos/);
    const audit = JSON.parse(String(fetcher.mock.calls[1][1]?.body));
    expect(JSON.parse(audit.messages[1].content)).toEqual({ drafts: [
      { id: "c1", text: summary.replacement, sources: [base.summary, "- Desenvolvi interfaces com React para 12 produtos.", "Automatizei testes de componentes."] },
      { id: "c2", text: rewrite.replacement, sources: ["- Desenvolvi interfaces com React para 12 produtos."] },
    ] });
    expect(audit.response_format.json_schema.name).toBe("resume_evidence_audit");
    expect(metrics).toMatchObject({ outcome: "success", resolvedModel: "qwen/example-model", inputTokens: 360, outputTokens: 240, costUsd: 0.002 });
    if (!output) throw Error("A resposta deveria gerar uma proposta.");
    expect(validateProposal(output, input)).toEqual(output);
    expect(presentProposal(output, input, base.summary).changes[0]).toMatchObject({ before: base.summary, after: summary.replacement });
    expect(consolidateReview(base, input, output, ["c2"])?.content).toMatchObject({ summary: base.summary,
      experience: base.experience.replace("Desenvolvi interfaces com React para 12 produtos.", rewrite.replacement) });
    expect(consolidateReview(base, input, output, [])?.content).toEqual(base);
  });

  it("descarta métricas inventadas antes da auditoria e não guarda texto rejeitado", async () => {
    const bad = { ...rewrite, replacement: "Liderei uma migração para Kubernetes." };
    const fetcher = transport({ ...proposal, changes: [
      { ...summary, replacement: "Desenvolvi interfaces para 400 produtos." }, bad,
    ] }, []);
    const { output } = await runProvider(input, createOpenRouterProvider("ficticio", "openrouter/free", fetcher));
    const audit = JSON.parse(String(fetcher.mock.calls[1][1]?.body));
    expect(JSON.parse(audit.messages[1].content).drafts.map(({ id }: { id: string }) => id)).toEqual(["c2"]);
    expect(audit.provider.max_price).toEqual({ prompt: 0, completion: 0, request: 0 });
    expect(output?.changes).toEqual([]);
  });

  it("usa experiência transferível em texto novo mantendo a lacuna", async () => {
    const prepared = makeInput("Jenkins obrigatório", "Automatizei pipelines com GitHub Actions em um projeto pessoal.");
    const requirement = { ...react, quote: "Jenkins obrigatório", state: "gap", evidenceIds: [], relatedEvidenceIds: ["example:1"] };
    const project = { ...rewrite, operation: "include_imported_fact", factId: "example:1",
      replacement: "Em um projeto pessoal, automatizei a execução de pipelines usando GitHub Actions." };
    const fetcher = transport({ schemaVersion: 4, requirements: [requirement], changes: [project] }, ["c2"]);
    const { output } = await runProvider(prepared, createOpenRouterProvider("ficticio", "openrouter/auto", fetcher));
    if (!output) throw Error("Proposta esperada");
    expect(output.requirements[0]).toMatchObject({ state: "gap", evidenceIds: [] });
    expect(presentProposal(output, prepared).changes[0]).toMatchObject({ exampleAddition: true, after: project.replacement });
    expect(consolidateReview(base, prepared, output, ["c2"])?.content.other).toContain(project.replacement);
  });

  it("mantém revisões antigas e guarda cargos e datas fora dos campos reescritos", () => {
    expect(validateProposal({ schemaVersion: 3, requirements: [react], changes: [
      { id: "c1", operation: "rewrite_fact", factId: "experience:2", requirementIds: ["r1"] },
    ] }, input)?.schemaVersion).toBe(3);
    const heading = { ...react, evidenceIds: ["experience:1"] };
    expect(validateProposal({ schemaVersion: 4, requirements: [heading], changes: [
      { ...rewrite, factId: "experience:1", replacement: "Experiência com desenvolvimento web." },
    ] }, input)?.changes).toEqual([]);
  });

  it("normaliza erro de geração e impede aprovação de auditoria incompleta", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("private body", { status: 429 }))
      .mockResolvedValueOnce(response(proposal, "content_filter"))
      .mockResolvedValueOnce(response(proposal, "length"))
      .mockResolvedValueOnce(response(proposal))
      .mockResolvedValueOnce(response({ supportedIds: ["indefinido"] }));
    const run = () => runProvider(input, createOpenRouterProvider("ficticio", "openrouter/auto", fetcher));
    await expect(run()).resolves.toMatchObject({ output: null, metrics: { outcome: "rate_limited" } });
    await expect(run()).resolves.toMatchObject({ output: null, metrics: { outcome: "refused" } });
    await expect(run()).resolves.toMatchObject({ output: null, metrics: { outcome: "incomplete" } });
    await expect(run()).resolves.toMatchObject({ output: null, metrics: { outcome: "incomplete" } });
  });

  it("bloqueia o envio de entrada acima do orçamento estimado", () => {
    const long: ProposalInput = { ...input, description: "é".repeat(15000) };
    expect(externalInputFits(input)).toBe(true);
    expect(externalInputFits(long)).toBe(false);
  });
});
