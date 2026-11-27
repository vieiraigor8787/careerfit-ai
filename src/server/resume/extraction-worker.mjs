import { parentPort, workerData } from "node:worker_threads";
import { extractDocument } from "./extract-document.mjs";

try {
  parentPort.postMessage(await extractDocument(workerData.bytes, workerData.format));
} catch {
  parentPort.postMessage({ status: "manual_required" });
}
