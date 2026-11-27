import { describe, expect, it } from "vitest";
import { maxResumeFileBytes } from "../src/domain/resume";
import { importFile, isSameOriginRequest, readUpload } from "../src/server/resume/import-file";
import { pdfFixture, wordFixture } from "./fixtures/resume-documents";

describe("importação de currículo", () => {
  it("valida a origem pelo host HTTP mesmo quando o Next usa um endereço interno", () => {
    const request = (origin: string) => new Request("http://localhost:3001/api/base/import", {
      headers: { origin, host: "127.0.0.1:3001" },
    });
    expect(isSameOriginRequest(request("http://127.0.0.1:3001"))).toBe(true);
    expect(isSameOriginRequest(request("http://localhost:3001"))).toBe(false);
    expect(isSameOriginRequest(request("https://127.0.0.1:3001"))).toBe(false);
    expect(isSameOriginRequest(request("null"))).toBe(false);
  });

  it("extrai texto de PDF, inclusive acentos, pelo worker", async () => {
    await expect(importFile(pdfFixture(), "pdf")).resolves.toEqual({
      status: "ok", text: "Experiência sintética",
    });
  });

  it("extrai texto de Word e preserva a ordem dos parágrafos", async () => {
    await expect(importFile(wordFixture(), "docx")).resolves.toEqual({
      status: "ok", text: "Currículo sintético\nIntegração e documentação & testes",
    });
  });

  it("oferece colagem para PDF sem camada de texto", async () => {
    await expect(importFile(pdfFixture(false), "pdf")).resolves.toEqual({ status: "manual_required" });
  });

  it("recusa assinatura de arquivo incompatível com o formato escolhido", async () => {
    await expect(importFile(wordFixture(), "pdf")).resolves.toEqual({ status: "invalid" });
  });

  it("lê um upload válido e limita o total recebido", async () => {
    const simulated = (size: number, length?: string) => ({
      headers: new Headers(length ? { "content-length": length } : {}),
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(size));
          controller.close();
        },
      }),
    }) as Request;
    await expect(readUpload(simulated(3))).resolves.toHaveLength(3);
    await expect(readUpload(simulated(maxResumeFileBytes + 1))).resolves.toBeNull();
    await expect(readUpload(simulated(1, String(maxResumeFileBytes + 1)))).resolves.toBeNull();
  });
});
