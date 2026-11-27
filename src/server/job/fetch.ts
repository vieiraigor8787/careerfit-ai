import { Resolver } from "node:dns/promises";
import { Agent, request } from "node:https";
import { BlockList, isIPv4 } from "node:net";
import { canonicalJobUrl } from "../../domain/job";

const maximumBytes = 1024 * 1024;
const specialAddresses = new BlockList();
for (const [address, mask] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.31.196.0", 24], ["192.52.193.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["192.175.48.0", 24], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24],
  ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) specialAddresses.addSubnet(address, mask);

export function isPublicIPv4(address: string): boolean {
  return isIPv4(address) && !specialAddresses.check(address);
}

async function resolvePublicAddress(hostname: string, signal: AbortSignal): Promise<string | null> {
  signal.throwIfAborted();
  const resolver = new Resolver();
  const cancel = () => resolver.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const addresses = await resolver.resolve4(hostname);
    return addresses.length && addresses.every(isPublicIPv4) ? addresses[0] : null;
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

export async function fetchJobHtml(candidate: string): Promise<string | null> {
  const canonical = canonicalJobUrl(candidate);
  if (!canonical || canonical !== candidate) return null;
  const url = new URL(canonical);
  const signal = AbortSignal.timeout(5000);
  const agent = new Agent({ keepAlive: false, proxyEnv: { NODE_ENV: "production" } });
  try {
    const address = await resolvePublicAddress(url.hostname, signal);
    if (!address) return null;
    // Connect to the validated address and retain the origin name for TLS verification and HTTP.
    return await new Promise<string | null>((resolve) => {
      const outgoing = request({
        hostname: address, servername: url.hostname, port: 443, path: url.pathname, method: "GET", agent, signal,
        rejectUnauthorized: true,
        headers: { Host: url.hostname, Accept: "text/html", "Accept-Encoding": "identity" },
      }, async (response) => {
        try {
          const encoding = response.headers["content-encoding"];
          if (response.statusCode !== 200 || (encoding && encoding !== "identity") ||
            !/^text\/html(?:\s*;|$)/i.test(response.headers["content-type"] ?? "") ||
            Number(response.headers["content-length"]) > maximumBytes) {
            resolve(null);
            response.destroy();
            return;
          }
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of response) {
            size += chunk.length;
            if (size > maximumBytes) {
              resolve(null);
              response.destroy();
              return;
            }
            chunks.push(chunk);
          }
          resolve(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks, size)));
        } catch { resolve(null); }
      });
      outgoing.once("error", () => resolve(null));
      outgoing.end();
    });
  } catch {
    return null;
  } finally {
    agent.destroy();
  }
}
