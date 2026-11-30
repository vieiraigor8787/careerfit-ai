import { describe, expect, it, vi } from "vitest";
import { prepareProposalInput, presentProposal, type ProposalInput } from "../src/domain/proposal";
import { blankResume } from "../src/domain/resume";
import { configuredProvider } from "../src/server/proposals/config";
import { createOpenRouterProvider, externalInputFits, prepareExternalInput } from "../src/server/proposals/openrouter";
import { runProvider } from "../src/server/proposals/service";

const base = { ...blankResume(), name: "Pessoa Fictícia", email: "cv@example.com",
  experience: "Mantive documentação.\nFiz deploy com Docker.\nImplementei React.\nRua Teste, 42",
};
const description = "Kubernetes obrigatório\nReact\n3 anos de React\nPessoa Fictícia\nEnvie para vaga@example.com\n11 912345678";
const input = prepareExternalInput(prepareProposalInput(base, description, "pt-BR"), base);
const supplied = { schemaVersion: 2, requirements: [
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
    expect(body.messages[1].content).not.toMatch(/Pessoa Fictícia|example\.com|Rua Teste|912345678/);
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
    expect(output?.requirements.map(item => item.state)).toEqual(["gap", "gap"]);
    expect(output?.changes).toEqual([]);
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

  it("bloqueia o envio de entrada acima do orçamento estimado", () => {
    const long: ProposalInput = { ...input, description: "é".repeat(15000) };
    expect(externalInputFits(input)).toBe(true);
    expect(externalInputFits(long)).toBe(false);
  });
});
