import { parse, parseFragment, type DefaultTreeAdapterTypes } from "parse5";
import { parseJobContent, type JobContent } from "../../domain/job";

type Node = DefaultTreeAdapterTypes.Node;
const ignoredTags = new Set(["script", "style", "template", "noscript"]);
const blockTags = new Set(["br", "p", "li", "ul", "ol", "div", "section", "h1", "h2", "h3", "h4", "tr"]);

function plainText(fragment: string): string {
  const chunks: string[] = [];
  const pending: (Node | string)[] = [parseFragment(fragment)];
  while (pending.length) {
    const node = pending.pop()!;
    if (typeof node === "string") { chunks.push(node); continue; }
    if ("value" in node) { chunks.push(node.value); continue; }
    if ("tagName" in node && ignoredTags.has(node.tagName)) continue;
    const block = "tagName" in node && blockTags.has(node.tagName);
    if (block) { chunks.push("\n"); pending.push("\n"); }
    if ("childNodes" in node) {
      for (let i = node.childNodes.length - 1; i >= 0; i--) pending.push(node.childNodes[i]);
    }
  }
  return chunks.join("").split(/\r?\n/).map(line => line.replace(/[^\S\r\n]+/g, " ").trim())
    .join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function readPosting(value: unknown): JobContent | null {
  const root = record(value);
  const entries = Array.isArray(value) ? value : Array.isArray(root["@graph"]) ? root["@graph"] : [root];
  const postings = entries.map(record).filter(item => item["@type"] === "JobPosting");
  if (postings.length !== 1) return null;
  const { title, description, hiringOrganization } = postings[0];
  if (typeof title !== "string" || typeof description !== "string") return null;
  const company = record(hiringOrganization).name;
  return parseJobContent({ title, company: typeof company === "string" ? company : "", description: plainText(description) });
}

export function extractJobPosting(html: string): JobContent | null {
  const pending: Node[] = [parse(html)];
  let result: JobContent | null = null;
  while (pending.length) {
    const node = pending.pop()!;
    if ("tagName" in node && node.tagName === "script" &&
      node.attrs.some(({ name, value }) => name === "type" && value === "application/ld+json")) {
      const source = node.childNodes.find(child => "value" in child);
      if (!source || !("value" in source)) continue;
      let parsed: unknown;
      try { parsed = JSON.parse(source.value); } catch { continue; }
      const posting = readPosting(parsed);
      if (!posting) continue;
      if (result) return null;
      result = posting;
    } else if ("childNodes" in node) {
      for (const child of node.childNodes) pending.push(child);
    }
  }
  return result;
}
