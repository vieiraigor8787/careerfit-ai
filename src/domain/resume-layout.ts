export type ResumeLine = { kind: "heading" | "bullet" | "paragraph" | "space" | "detail"; text: string };
export type ResumeSection = "summary" | "experience" | "education" | "skills" | "other" | "projects" | "languages" | "certifications";

export function resumeLine(section: ResumeSection, line: string, model = false): ResumeLine {
  const text = line.trim();
  if (!text) return { kind: "space", text };
  if (model && /^>\s/u.test(text)) return { kind: "detail", text: text.slice(2).replace(/^\|\s*/u, "") };
  if (model && /^##\s/u.test(text)) return { kind: "heading", text: text.slice(3).replace(/^\|\s*/u, "") };
  const bullet = text.match(/^(?:[-*•▪◦‣]\s*|\d+[.)]\s+)(.+)$/u);
  if (bullet) return { kind: "bullet", text: bullet[1] };
  if (section !== "experience" && section !== "education") return { kind: "paragraph", text };
  const dateOrYear = /\b(?:19|20)\d{2}\b/u;
  const label = text.replace(/^#{1,4}\s+/u, "");
  const datedHeading = dateOrYear.test(label) && !/[.!?]$/u.test(label) && label.length <= 160 &&
    (/[·|–—]/u.test(label) || /(?:^|\s)[-–]\s*(?:19|20)\d{2}\s*$/u.test(label));
  const jobOrDegree = /^(?:(?:senior|sênior|junior|júnior|staff|lead)\s+)?(?:(?:front[- ]?end|back[- ]?end|full[- ]?stack|software|web|qa)\s+)?(?:developer|engineer|designer|analyst|desenvolvedor\w*|engenheir\w*|analista|bacharelado|licenciatura|tecn[oó]logo|master(?:'s)?|bachelor(?:'s)?|mba)\b/iu;
  if (label !== text || datedHeading || (label.length <= 140 && !/[.!?]$/u.test(label) && jobOrDegree.test(label))) {
    return { kind: "heading", text: label };
  }
  return { kind: section === "experience" ? "bullet" : "paragraph", text };
}

export type ResumeBlock = { kind: "list"; items: string[] } |
  { kind: "heading" | "paragraph" | "space" | "detail"; text: string };

export function resumeBlocks(section: ResumeSection, lines: string[], model = false): ResumeBlock[] {
  const blocks: ResumeBlock[] = [];
  for (const line of lines) {
    const { kind, text } = resumeLine(section, line, model);
    if (kind !== "bullet") {
      if (kind !== "space" || (blocks.length && blocks.at(-1)?.kind !== "space")) blocks.push({ kind, text });
      continue;
    }
    const previous = blocks.at(-1);
    if (previous?.kind === "list") previous.items.push(text);
    else blocks.push({ kind: "list", items: [text] });
  }
  if (blocks.at(-1)?.kind === "space") blocks.pop();
  return blocks;
}

export function skillCategory(line: string) {
  return line.match(/^([^:]{1,45}:)\s+(.+)$/u)?.slice(1);
}
