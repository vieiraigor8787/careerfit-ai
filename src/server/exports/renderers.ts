import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { chromium } from "playwright";
import type { ResumeDocument } from "../../domain/export";

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function resumeHtml(document: ResumeDocument) {
  const contact = document.email ? `<p class="contact">${escapeHtml(document.email)}</p>` : "";
  const sections = document.sections.map(section => `<section><h2>${escapeHtml(section.title)}</h2>${section.lines
    .map(line => `<p>${line ? escapeHtml(line) : "&nbsp;"}</p>`).join("")}</section>`).join("");
  return `<!doctype html><html lang="${document.language}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escapeHtml(document.name)}</title><style>
@page { size: A4; margin: 16mm 18mm; }
body { margin: 0; color: #202226; font: 11pt/1.35 Arial, 'Liberation Sans', sans-serif; }
h1, h2, p { overflow-wrap: anywhere; }
h1 { margin: 0 0 4pt; color: #1b1d20; font-size: 24pt; line-height: 1.14; }
.contact { color: #363c41; }
h2 { margin: 14pt 0 4pt; color: #1b1d20; font-size: 12pt; break-after: avoid; }
p { margin: 0 0 2pt; white-space: pre-wrap; orphans: 2; widows: 2; }
</style></head><body><main><header><h1>${escapeHtml(document.name)}</h1>${contact}</header>${sections}</main></body></html>`;
}

export async function renderPdf(document: ResumeDocument, signal?: AbortSignal) {
  const lowCpu = process.env.PREVIEW_LOW_CPU === "true";
  const timeout = lowCpu ? 30000 : 12000;
  const deadline = signal ?? AbortSignal.timeout(lowCpu ? 60000 : 30000);
  const browser = await chromium.launch({ timeout });
  const cancel = () => { void browser.close().catch(() => {}); };
  try {
    deadline.throwIfAborted();
    deadline.addEventListener("abort", cancel, { once: true });
    const context = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: "block" });
    await context.route("**/*", route => route.abort());
    const page = await context.newPage();
    await page.setContent(resumeHtml(document), { waitUntil: "load", timeout });
    return await page.pdf({ preferCSSPageSize: true, tagged: true });
  } finally {
    deadline.removeEventListener("abort", cancel);
    await browser.close();
  }
}

export function renderDocx(document: ResumeDocument) {
  const paragraphs = [new Paragraph({ heading: HeadingLevel.TITLE, text: document.name, keepNext: true })];
  if (document.email) paragraphs.push(new Paragraph({ text: document.email, keepNext: true }));
  for (const section of document.sections) {
    paragraphs.push(new Paragraph({ heading: HeadingLevel.HEADING_1, text: section.title, keepNext: true }));
    paragraphs.push(...section.lines.map(line => new Paragraph({ children: [new TextRun(line)] })));
  }
  const word = new Document({
    title: document.name,
    styles: { default: {
      document: { run: { font: "Arial", size: 22, color: "202226" }, paragraph: { spacing: { line: 324, after: 40 } } },
      title: { run: { font: "Arial", size: 48, bold: true, color: "1B1D20" }, paragraph: { spacing: { after: 80 } } },
      heading1: { run: { font: "Arial", size: 24, bold: true, color: "1B1D20" }, paragraph: { spacing: { before: 280, after: 80 } } },
    } },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 907, bottom: 907, left: 1020, right: 1020 } } },
      children: paragraphs }],
  });
  return Packer.toBuffer(word);
}
