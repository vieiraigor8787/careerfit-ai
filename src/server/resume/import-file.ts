import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { maxResumeFileBytes } from "../../domain/resume";

type ImportResult = { status: "ok"; text: string } | { status: "manual_required" | "invalid" };

export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;

  try {
    const source = new URL(origin);
    const target = new URL(request.url);
    return source.origin === origin && source.protocol === target.protocol && source.host === host.toLowerCase();
  } catch {
    return false;
  }
}

export async function readUpload(request: Request): Promise<Uint8Array | null> {
  const length = request.headers.get("content-length");
  if (length !== null && Number(length) > maxResumeFileBytes) return null;
  if (!request.body) return new Uint8Array();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxResumeFileBytes) {
        void reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size);
}

export async function importFile(bytes: Uint8Array, format: "pdf" | "docx"): Promise<ImportResult> {
  return new Promise((resolve) => {
    const worker = new Worker(join(process.cwd(), "src/server/resume/extraction-worker.mjs"), {
      workerData: { bytes, format },
      env: {},
      execArgv: [],
      stderr: true,
      stdout: true,
      resourceLimits: { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 16 },
    });
    worker.stdout.resume();
    worker.stderr?.resume();

    let finished = false;
    const finish = (result: ImportResult) => {
      if (finished) return;
      finished = true;
      clearTimeout(deadline);
      void worker.terminate().catch(() => {});
      resolve(result);
    };
    const fallback: ImportResult = { status: "manual_required" };
    const deadline = setTimeout(() => finish(fallback), 5000);
    worker.once("message", finish);
    worker.once("error", () => finish(fallback));
    worker.once("exit", () => finish(fallback));
  });
}
