import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { prepareProposalInput, validateProposal } from "../src/domain/proposal";
import { blankResume } from "../src/domain/resume";
import { consolidateReview, parseApprovalRequest, parseReviewRequest, readReviewContent } from "../src/domain/review";

const base = { ...blankResume(), name: "Pessoa Fictícia", email: "pessoa@example.com",
  experience: "Agência A · 2020–2024\n\nContato: pessoa@example.com\n Implementei React com 3 pessoas.\nDocumentei o deploy.",
  skills: "CSS\nSQL",
};
const input = prepareProposalInput(base, "React\nSQL", "pt-BR");
const output = validateProposal({ schemaVersion: 1,
  requirements: [
    { id: "r1", priority: "required", quote: "React", state: "evidenced", evidenceIds: ["experience:4"] },
    { id: "r2", priority: "required", quote: "SQL", state: "evidenced", evidenceIds: ["skills:2"] },
  ],
  changes: [
    { id: "c1", operation: "promote_fact", factId: "experience:4", requirementIds: ["r1"] },
    { id: "c2", operation: "promote_fact", factId: "skills:2", requirementIds: ["r2"] },
  ],
}, input);
if (!output) throw Error("A proposta fictícia precisa passar no contrato.");

describe("revisão da proposta", () => {
  it("mantém alterações recusadas e preserva contato, datas, métricas e linhas vazias", () => {
    const result = consolidateReview(base, input, output, ["c1"]);
    expect(result).toEqual({ acceptedIds: ["c1"], content: { ...base,
      experience: " Implementei React com 3 pessoas.\n\nContato: pessoa@example.com\nAgência A · 2020–2024\nDocumentei o deploy.",
    } });
    expect(consolidateReview(base, input, output, [])?.content).toEqual(base);
  });

  it("usa a ordem canônica dos IDs e rejeita IDs fora da proposta ou repetidos", () => {
    expect(consolidateReview(base, input, output, ["c2", "c1"])?.acceptedIds).toEqual(["c1", "c2"]);
    expect(consolidateReview(base, input, output, ["c3"])).toBeNull();
    expect(consolidateReview(base, input, output, ["c1", "c1"])).toBeNull();
  });

  it("rejeita qualquer referência que deixou de apontar para o trecho literal", () => {
    expect(consolidateReview({ ...base, experience: "Outro texto\nOutro trecho" }, input, output, ["c1"])).toBeNull();
  });

  it("reabre o preview com o texto exato registrado, incluindo a indentação do trecho movido", () => {
    const result = consolidateReview(base, input, output, ["c1"]);
    expect(result?.content.experience).toMatch(/^ Implementei/);
    expect(readReviewContent(result?.content)).toEqual(result?.content);
    expect(readReviewContent({ name: "Inválido" })).toBeNull();
  });

  it("aceita uma revisão sem mudanças e exige IDs e hash válidos para aprovar", () => {
    expect(parseReviewRequest({ acceptedIds: [], expectedReviewId: null })).toEqual({ acceptedIds: [], expectedReviewId: null });
    expect(parseReviewRequest({ acceptedIds: ["c1"], expectedReviewId: "abc" })).toBeNull();
    const approval = { reviewId: randomUUID(), reviewHash: "ab".repeat(32), idempotencyKey: randomUUID() };
    expect(parseApprovalRequest(approval)).toEqual(approval);
    expect(parseApprovalRequest({ ...approval, reviewHash: "c1" })).toBeNull();
  });
});
