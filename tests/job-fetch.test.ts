import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchJobHtml, isPublicIPv4 } from "../src/server/job/fetch";

const mocked = vi.hoisted(() => ({ resolve: vi.fn(), request: vi.fn(), cancel: vi.fn() }));
vi.mock("node:dns/promises", () => ({ Resolver: class { resolve4 = mocked.resolve; cancel = mocked.cancel; } }));
vi.mock("node:https", () => ({ request: mocked.request, Agent: class { destroy() {} } }));

const url = "https://cvortex.vagas.solides.com.br/vaga/1234";
const publicAddress = "8.8.4.4";

function response(statusCode: number, headers: Record<string, string>, chunks: Buffer[] = []) {
  mocked.request.mockImplementation((_options, onResponse) => {
    return Object.assign(new EventEmitter(), {
      end: () => onResponse(Object.assign(Readable.from(chunks), { statusCode, headers })),
    });
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocked.resolve.mockResolvedValue([publicAddress]);
});

describe("saída de rede da importação", () => {
  it("bloqueia IPv6 e endereços IPv4 locais, reservados e compartilhados", () => {
    for (const address of ["::1", "::ffff:127.0.0.1", "127.0.0.1", "169.254.169.254", "10.0.0.1",
      "172.19.0.1", "192.168.0.1", "100.64.1.1", "198.18.0.1", "203.0.113.1", "224.0.0.1", "255.255.255.255"]) {
      expect(isPublicIPv4(address)).toBe(false);
    }
    expect(isPublicIPv4(publicAddress)).toBe(true);
  });

  it("mantém o nome da origem no TLS e conecta diretamente ao endereço validado", async () => {
    response(200, { "content-type": "text/html; charset=utf-8" }, [Buffer.from("<p>Descrição</p>")]);
    expect(await fetchJobHtml(url)).toBe("<p>Descrição</p>");
    expect(mocked.resolve).toHaveBeenCalledTimes(1);
    expect(mocked.request.mock.calls[0][0]).toMatchObject({
      hostname: publicAddress, servername: "cvortex.vagas.solides.com.br", rejectUnauthorized: true,
      port: 443, path: "/vaga/1234", headers: { Host: "cvortex.vagas.solides.com.br", "Accept-Encoding": "identity" },
    });
  });

  it("rejeita host desconhecido antes do DNS e resposta DNS mista antes do socket", async () => {
    expect(await fetchJobHtml("https://example.com/vaga/1234")).toBeNull();
    expect(mocked.resolve).not.toHaveBeenCalled();
    mocked.resolve.mockResolvedValue([publicAddress, "192.168.0.1"]);
    expect(await fetchJobHtml(url)).toBeNull();
    expect(mocked.request).not.toHaveBeenCalled();
  });

  it("encerra no redirecionamento ou conteúdo diferente de HTML sem descompactar", async () => {
    response(302, { location: "https://example.com/" });
    expect(await fetchJobHtml(url)).toBeNull();
    expect(mocked.request).toHaveBeenCalledTimes(1);
    response(200, { "content-type": "application/json" });
    expect(await fetchJobHtml(url)).toBeNull();
    response(200, { "content-type": "text/html", "content-encoding": "gzip" });
    expect(await fetchJobHtml(url)).toBeNull();
  });

  it("aplica o limite também quando a origem omite o tamanho", async () => {
    response(200, { "content-type": "text/html" }, [Buffer.alloc(1024 * 1024), Buffer.from("x")]);
    expect(await fetchJobHtml(url)).toBeNull();
  });

  it("cancela o DNS ao atingir o prazo e conserva a colagem como fallback", async () => {
    const controller = new AbortController();
    const deadline = vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(controller.signal);
    try {
      mocked.resolve.mockImplementation(() => new Promise((_resolve, reject) => {
        mocked.cancel.mockImplementation(() => reject(new Error("Consulta cancelada")));
      }));
      const pending = fetchJobHtml(url);
      controller.abort();
      await expect(pending).resolves.toBeNull();
      expect(deadline).toHaveBeenCalledWith(5000);
      expect(mocked.cancel).toHaveBeenCalledOnce();
      expect(mocked.request).not.toHaveBeenCalled();
    } finally {
      deadline.mockRestore();
    }
  });
});
