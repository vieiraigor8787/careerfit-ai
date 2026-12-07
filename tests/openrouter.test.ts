import { describe, expect, it, vi } from "vitest";
import { resumeDocument, reviewTemplateForLanguage } from "../src/domain/export";
import { englishProposalSchemaVersion, prepareProposalInput, presentProposal, validateProposal, type ProposalInput } from "../src/domain/proposal";
import { consolidateReview } from "../src/domain/review";
import { blankResume, parseResumeContent, resumeModelFields } from "../src/domain/resume";
import { renderDocx, resumeHtml } from "../src/server/exports/renderers";
import { configuredProvider } from "../src/server/proposals/config";
import { createOpenRouterProvider, externalInputFits, prepareExternalInput } from "../src/server/proposals/openrouter";
import { runProvider } from "../src/server/proposals/service";
import { extractDocument } from "../src/server/resume/extract-document.mjs";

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

const cxBase = {
  ...base, other: "", skills: "Node.js, Grafana, React", summary: "Desenvolvimento de produtos digitais.",
  experience: "Software Engineer · Oficina Exemplo · 2021–2025\n- Trabalhei no desenvolvimento de APIs em Node.js para conectar o atendimento ao CRM.\n- Configurei alertas de 3 serviços no Grafana.\n- Desenvolvi interfaces acessíveis com React.",
  education: "Bacharelado em Sistemas de Informação.",
};
const cxDescription = "Senior backend development with Node.js or Go, AWS and system integrations are mandatory.\nBuild and consume APIs.\nGrafana for monitoring.\nAdvanced English.";
const cxTranslations = [
  { factId: "summary:1", text: "Digital product development." },
  { factId: "experience:2", text: "Developed Node.js APIs to connect the support platform to the CRM." },
  { factId: "experience:3", text: "Configured alerts for 3 services in Grafana." },
  { factId: "experience:4", text: "Developed accessible interfaces with React." },
  { factId: "education:1", text: "Bachelor’s degree in Information Systems." },
  { factId: "skills:1", text: "Node.js, Grafana, React" },
];
const translationIds = cxTranslations.map(({ factId }) => `t:${factId}`);

const cxRequirements = [
  { ...react, quote: cxDescription.split("\n")[0], state: "gap", evidenceIds: [], relatedEvidenceIds: ["experience:2"] },
  { ...tests, quote: "Advanced English.", state: "gap", evidenceIds: [] },
];

const englishInput = (description: string) => prepareExternalInput(prepareProposalInput(cxBase, description, "en"), cxBase, true, true);

describe("OpenRouter", () => {
  it("aprimora fatos confirmados para a vaga, separa a orientação e exige aceite para cada inclusão", async () => {
    const notes = { guidance: "Enfatize a investigação de incidentes.",
      facts: "Usei AWS CloudWatch algumas vezes para consultar logs durante a investigação de falhas.\nConsultei objetos no AWS S3 para conferir arquivos de uma integração." };
    const local = prepareProposalInput(base, "Experiência com AWS CloudWatch\nConsulta ao AWS S3", "pt-BR", [], "", notes);
    const prepared = prepareExternalInput(local, base);
    const requirements = [
      { ...react, quote: "AWS CloudWatch", evidenceIds: ["observation:1"] },
      { ...tests, quote: "AWS S3", evidenceIds: ["observation:2"] },
    ];
    const changes = [
      { ...rewrite, id: "c1", operation: "include_imported_fact", factId: "observation:1",
        replacement: "Utilizei pontualmente o AWS CloudWatch para consultar logs e apoiar a investigação de falhas." },
      { ...rewrite, id: "c2", operation: "include_imported_fact", factId: "observation:2", requirementIds: ["r2"],
        replacement: "Verifiquei arquivos de uma integração consultando objetos no AWS S3." },
    ];
    const fetcher = transport({ schemaVersion: 4, requirements, changes }, ["c1", "c2"]);
    const { output } = await runProvider(prepared, createOpenRouterProvider("ficticio", "anthropic/claude-opus-4.8", fetcher));
    if (!output) throw Error("A proposta deve reter as inclusões conferidas");
    const [generation, audit] = fetcher.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(generation).toMatchObject({ model: "anthropic/claude-opus-4.8", max_tokens: 6000,
      provider: { zdr: true, data_collection: "deny", max_price: { prompt: 5, completion: 25 } } });
    expect(audit).toMatchObject({ model: "anthropic/claude-sonnet-4.6", max_tokens: 3000, provider: { max_price: { prompt: 3, completion: 15 } } });
    expect(JSON.parse(generation.messages[1].content).guidance).toBe(notes.guidance);
    expect(JSON.parse(audit.messages[1].content).drafts[0]).toMatchObject({ observation: true, sources: [notes.facts.split("\n")[0]] });
    expect(audit.messages[1].content).not.toContain(notes.guidance);
    expect(presentProposal(output, prepared).changes[0]).toMatchObject({ observationAddition: true, text: notes.facts.split("\n")[0] });
    expect(consolidateReview(base, prepared, output, [])?.content).toEqual(base);
    expect(consolidateReview(base, prepared, output, ["c1"])?.content.other).toBe(base.other + "\n- " + changes[0].replacement);
    const approved = consolidateReview(base, prepared, output, ["c1", "c2"]);
    expect(approved?.content.other).toContain("- " + changes[1].replacement);
    expect(approved?.content.experience).toBe(base.experience);
  });

  it("mantém notas descartadas e informações privadas fora da proposta", async () => {
    const notes = { guidance: "Envie para pessoa@example.com", facts: "Usei AWS pontualmente.\nTelefone: (11) 98888-7777" };
    const prepared = prepareExternalInput(prepareProposalInput(base, "AWS", "pt-BR", [], "", notes), base);
    expect(prepared.guidance).toBeUndefined();
    expect(prepared.facts.filter(fact => fact.id.startsWith("observation:"))).toMatchObject([{ id: "observation:1", text: "Usei AWS pontualmente." }]);
    const requirement = { ...react, quote: "AWS", evidenceIds: ["observation:1"] };
    const rejected = { ...rewrite, operation: "include_imported_fact", factId: "observation:1", replacement: "Arquitetei serviços de produção na AWS." };
    const fetcher = transport({ schemaVersion: 4, requirements: [requirement], changes: [rejected] }, []);
    const { output } = await runProvider(prepared, createOpenRouterProvider("ficticio", "openrouter/auto", fetcher));
    expect(output?.changes).toEqual([]);
  });

  it("gera dois currículos inteiramente em inglês e muda a ênfase entre CX Tech e uma vaga de interfaces", async () => {
    const cases = [
      { description: cxDescription, requirements: cxRequirements, skill: "Node.js" },
      { description: "Accessible React interfaces.", requirements: [{ ...react, quote: "React", evidenceIds: ["experience:4"] }], skill: "React" },
    ];
    const reviews = await Promise.all(cases.map(async ({ description, requirements, skill }) => {
      const prepared = englishInput(description);
      const fetcher = transport({ schemaVersion: englishProposalSchemaVersion, requirements, changes: [], translations: cxTranslations }, translationIds);
      const { output } = await runProvider(prepared, createOpenRouterProvider("ficticio", "anthropic/claude-opus-4.8", fetcher));
      if (!output) throw Error("A vaga deve gerar uma proposta em inglês");
      expect(validateProposal(JSON.parse(JSON.stringify(output)), prepared)).toEqual(output);
      const audit = JSON.parse(JSON.parse(String(fetcher.mock.calls[1][1]?.body)).messages[1].content);
      expect(audit.drafts).toContainEqual({ id: "t:experience:2", language: "en", translation: true,
        text: cxTranslations[1].text, sources: ["Trabalhei no desenvolvimento de APIs em Node.js para conectar o atendimento ao CRM."] });
      const generation = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
      expect(generation.max_tokens).toBe(10000);
      expect(generation.response_format.json_schema.schema.required).toContain("translations");
      expect(generation.messages[1].content).not.toMatch(/Pessoa Fictícia|example\.com/);
      const review = consolidateReview(cxBase, prepared, output, output.changes.map(({ id }) => id));
      if (!review) throw Error("A revisão em inglês deve poder ser salva");
      expect(review.content.summary).toContain(skill);
      expect(review.content.summary).not.toBe(cxTranslations[0].text);
      if (skill === "Node.js") {
        expect(output.requirements[0]).toMatchObject({ state: "gap", evidenceIds: [] });
        expect(output.requirements[1]).toMatchObject({ quote: "Advanced English.", state: "gap" });
        expect(output.requirements).toContainEqual(expect.objectContaining({ quote: "Node.js", evidenceIds: expect.arrayContaining(["experience:2"]) }));
      }
      const document = resumeDocument(review.content, reviewTemplateForLanguage("en"), "en", output.schemaVersion);
      if (!document) throw Error("Documento em inglês esperado");
      expect(resumeHtml(document)).toContain('<html lang="en">');
      const extracted = await extractDocument(await renderDocx(document), "docx");
      expect(extracted.text).toContain("Bachelor’s degree in Information Systems.");
      expect(extracted.text).toContain("Software Engineer · Oficina Exemplo · 2021–2025");
      expect(extracted.text).not.toMatch(/AWS|Bacharelado|Trabalhei no|Advanced English/);
      return review.content;
    }));
    expect(reviews[0].summary).not.toEqual(reviews[1].summary);
    expect(reviews[0].experience).not.toEqual(reviews[1].experience);
  });

  it("rejeita inglês incompleto, em português ou com tradução sem suporte", async () => {
    const prepared = englishInput(cxDescription);
    const result = { schemaVersion: englishProposalSchemaVersion, requirements: cxRequirements, changes: [], translations: cxTranslations };
    const portuguese = cxTranslations.map(item => item.factId === "summary:1" ? { ...item, text: cxBase.summary } : item);
    for (const [output, supported] of [
      [{ ...result, translations: cxTranslations.slice(1) }, translationIds],
      [{ ...result, translations: portuguese }, translationIds],
      [result, translationIds.slice(1)],
    ] as const) {
      const fetcher = transport(output, [...supported]);
      await expect(runProvider(prepared, createOpenRouterProvider("ficticio", "openrouter/auto", fetcher)))
        .resolves.toMatchObject({ output: null, failure: "invalid_output" });
    }
    const legacy = { schemaVersion: 4 as const, requirements: [], changes: [] };
    expect(consolidateReview(cxBase, prepared, legacy, [])).toBeNull();
  });

  it("só ativa o adaptador remoto com configuração explícita e aceita modelo específico", () => {
    expect(configuredProvider(undefined, "ficticio")?.provider).toBe("synthetic");
    expect(configuredProvider("openrouter", "ficticio")?.model).toBe("anthropic/claude-opus-4.8");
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
    expect(output?.changes.map(change => change.operation)).toEqual(["focus_summary", "rewrite_fact"]);
    expect(presentProposal(output!, input, base.summary).changes.map(change => change.after)).not.toEqual(expect.arrayContaining([bad.replacement]));
    expect(JSON.stringify(output)).not.toMatch(/400 produtos|migração para Kubernetes/);
  });

  it("personaliza duas vagas com os fatos confirmados quando o modelo omite a redação", async () => {
    const jobs = [
      { description: "React\nKubernetes obrigatório", requirement: react, expected: "Desenvolvimento de interfaces com React para 12 produtos." },
      { description: "Testes de componentes\nKubernetes obrigatório", requirement: tests, expected: "Automação de testes de componentes." },
    ];
    const reviews = await Promise.all(jobs.map(async ({ description, requirement, expected }) => {
      const prepared = makeInput(description);
      const gap = { ...react, id: "r3", quote: "Kubernetes obrigatório", state: "gap", evidenceIds: [] };
      const fetcher = transport({ schemaVersion: 4, requirements: [gap, requirement], changes: [] });
      const { output } = await runProvider(prepared, createOpenRouterProvider("ficticio", "openrouter/auto", fetcher));
      expect(fetcher).toHaveBeenCalledTimes(1);
      if (!output) throw Error("Proposta esperada");
      const reopened = validateProposal(JSON.parse(JSON.stringify(output)), prepared);
      if (!reopened) throw Error("A proposta salva deve reabrir");
      expect(reopened).toEqual(output);
      expect(validateProposal(reopened, prepared, "provider")?.changes).toEqual([]);
      const preview = presentProposal(reopened, prepared, base.summary);
      expect(preview.changes[0]).toMatchObject({ before: base.summary, after: expected });
      expect(preview.requirements[0]).toMatchObject({ state: "gap", evidence: [] });
      const review = consolidateReview(base, prepared, reopened, preview.changes.map(({ id }) => id));
      expect(review?.content).toMatchObject({ summary: expected, email: base.email });
      expect(review?.content.experience).toContain("Engenheira de Software · Estúdio Exemplo · 2020–2024");
      if (!review) throw Error("A revisão deve consolidar as alterações");
      const document = resumeDocument(review.content, reviewTemplateForLanguage(prepared.language), prepared.language, reopened.schemaVersion);
      if (!document) throw Error("A revisão deve gerar o documento aprovado");
      expect(document.sections.find(section => section.title === "Resumo")?.lines).toEqual([expected]);
      expect(resumeHtml(document)).toContain(expected);
      expect((await extractDocument(await renderDocx(document), "docx")).text).toContain(expected);
      return review.content;
    }));
    expect(reviews[0].summary).not.toEqual(reviews[1].summary);
    expect(reviews[0].experience).not.toEqual(reviews[1].experience);
  });

  it("destaca um projeto confirmado e preserva seus dados estruturados", async () => {
    const confirmed = parseResumeContent({ ...base, ...Object.fromEntries(resumeModelFields.map(({ key }) => [key, ""])),
      modelVersion: 1, projects: "## Projeto de qualidade\n> 2024\n- Automatizei testes com Playwright." });
    if (!confirmed) throw Error("A base da fixture deve ser válida");
    const prepared = prepareExternalInput(prepareProposalInput(confirmed, "Playwright", "pt-BR"), confirmed);
    const requirement = { ...react, quote: "Playwright", evidenceIds: ["projects:3"] };
    const { output } = await runProvider(prepared,
      createOpenRouterProvider("ficticio", "openrouter/auto", transport({ schemaVersion: 4, requirements: [requirement], changes: [] })));
    if (!output) throw Error("Proposta esperada");
    const review = consolidateReview(confirmed, prepared, output, output.changes.map(({ id }) => id));
    expect(review?.content).toMatchObject({ summary: "Automação de testes com Playwright.",
      projects: "## Projeto de qualidade\n> 2024\n- Automação de testes com Playwright." });
  });

  it("prioriza requisitos diferentes no mesmo trecho confirmado", async () => {
    const confirmed = { ...base, experience: "Desenvolvi interfaces com React e escrevi testes de componentes." };
    for (const [quote, headline] of [
      ["React obrigatório", "Desenvolvimento de interfaces com React"],
      ["Experiência com testes de componentes", "Escrita de testes de componentes"],
    ]) {
      const prepared = prepareExternalInput(prepareProposalInput(confirmed, quote, "pt-BR"), confirmed);
      const requirement = { ...react, quote, evidenceIds: ["experience:1"] };
      const { output } = await runProvider(prepared,
        createOpenRouterProvider("ficticio", "openrouter/auto", transport({ schemaVersion: 4, requirements: [requirement], changes: [] })));
      if (!output) throw Error("Proposta esperada");
      const review = consolidateReview(confirmed, prepared, output, output.changes.map(({ id }) => id));
      expect(review?.content.summary.startsWith(headline)).toBe(true);
    }
  });

  it("mantém a base se a vaga só tem uma lacuna com evidência relacionada", async () => {
    const prepared = makeInput("Experiência com Docker");
    const requirement = { ...react, quote: "Experiência com Docker", state: "gap", evidenceIds: [], relatedEvidenceIds: ["skills:1"] };
    const fetcher = transport({ schemaVersion: 4, requirements: [requirement], changes: [] });
    const { output } = await runProvider(prepared, createOpenRouterProvider("ficticio", "openrouter/auto", fetcher));
    expect(output).toMatchObject({ requirements: [requirement], changes: [] });
    if (!output) throw Error("A lacuna deve poder ser revisada");
    expect(consolidateReview(base, prepared, output, [])?.content).toEqual(base);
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
