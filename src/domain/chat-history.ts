export const maxChatHistoryBytes = 30 * 1024 * 1024;

export type ChatExcerpt = { id: string; title: string; text: string };

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function messageNodes(thread: Record<string, unknown>, limit: number): unknown[] {
  const mapping = record(thread.mapping);
  if (!mapping) return [];
  if (typeof thread.current_node !== "string" || !Object.hasOwn(mapping, thread.current_node)) {
    return Object.values(mapping).slice(0, limit);
  }
  const nodes: unknown[] = [];
  const visited = new Set<string>();
  let cursor: string | null = thread.current_node;
  while (cursor && !visited.has(cursor) && nodes.length < limit) {
    visited.add(cursor);
    const node: Record<string, unknown> | null = Object.hasOwn(mapping, cursor) ? record(mapping[cursor]) : null;
    if (!node) break;
    nodes.push(node);
    cursor = typeof node.parent === "string" ? node.parent : null;
  }
  return nodes;
}

export function readChatHistory(json: unknown): ChatExcerpt[] {
  const threads = Array.isArray(json) ? json : record(json)?.conversations;
  if (!Array.isArray(threads)) return [];
  const excerpts: ChatExcerpt[] = [];
  for (const [index, item] of threads.slice(0, 6000).entries()) {
    const thread = record(item);
    if (!thread) continue;
    const title = typeof thread.title === "string" && thread.title.trim() ? thread.title.trim().slice(0, 160) : "Conversa sem título";
    for (const [number, itemNode] of messageNodes(thread, 1500).entries()) {
      const message = record(record(itemNode)?.message);
      if (record(message?.author)?.role !== "user") continue;
      const content = record(message?.content);
      if (!Array.isArray(content?.parts)) continue;
      const text = content.parts.filter((part): part is string => typeof part === "string").join("\n").trim().slice(0, 2000);
      if (text) excerpts.push({ id: index + ":" + number, title, text });
      if (excerpts.length >= 10000) return excerpts;
    }
  }
  return excerpts;
}

function normalized(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

export function findChatExcerpts(excerpts: ChatExcerpt[], query: string): ChatExcerpt[] {
  const terms = normalized(query.trim()).split(/\s+/).filter(term => term.length > 1);
  if (!terms.length) return [];
  const matches: ChatExcerpt[] = [];
  for (const excerpt of excerpts) {
    const content = normalized(excerpt.title + "\n" + excerpt.text);
    if (terms.every(term => content.includes(term))) matches.push(excerpt);
    if (matches.length === 8) break;
  }
  return matches;
}
