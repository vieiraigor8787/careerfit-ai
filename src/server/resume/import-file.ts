import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { maxResumeFileBytes } from "../../domain/resume";
import { readLimitedBody } from "../request";

type ImportResult = { status: "ok"; text: string } | { status: "manual_required" | "invalid" };

export { isSameOriginRequest } from "../request";

export function readUpload(request: Request): Promise<Uint8Array | null> {
  return readLimitedBody(request, maxResumeFileBytes);
}

export async function importFile(bytes: Uint8Array, format: "pdf" | "docx"): Promise<ImportResult> {
  const timeout = process.env.PREVIEW_LOW_CPU === "true" ? 15000 : 5000;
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
    const deadline = setTimeout(() => finish(fallback), timeout);
    worker.once("message", finish);
    worker.once("error", () => finish(fallback));
    worker.once("exit", () => finish(fallback));
  });
}
