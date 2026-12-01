import { BorderStyle, Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { chromium } from "playwright";
import { skillCategory } from "../../domain/resume-layout";
import type { ResumeDocument } from "../../domain/export";

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function resumeHtml(document: ResumeDocument) {
  const contact = document.contactRows.map(line => '<p class="contact">' + escapeHtml(line) + "</p>").join("");
  const professionalTitle = document.professionalTitle ? '<p class="professional-title">' + escapeHtml(document.professionalTitle) + "</p>" : "";
  const sections = document.sections.map(section => {
    const body = section.blocks ? section.blocks.map(block => {
      if (block.kind === "list") return "<ul>" + block.items.map(item => "<li>" + escapeHtml(item) + "</li>").join("") + "</ul>";
      if (block.kind === "heading") return "<h3>" + escapeHtml(block.text) + "</h3>";
      if (block.kind === "detail") return '<p class="entry-detail">' + escapeHtml(block.text) + "</p>";
      if (block.kind === "space") return '<div class="gap" aria-hidden="true"></div>';
      const category = section.key === "skills" ? skillCategory(block.text) : undefined;
      return "<p>" + (category
        ? "<strong>" + escapeHtml(category[0]) + "</strong> " + escapeHtml(category[1])
        : escapeHtml(block.text)) + "</p>";
    }) : section.lines.map(line => "<p>" + (line ? escapeHtml(line) : "&nbsp;") + "</p>");
    return "<section><h2>" + escapeHtml(section.title) + "</h2>" + body.join("") + "</section>";
  }).join("");
  const typography = document.formatted ? `
@page { margin: 18mm 20mm; }
body { color: #20262d; font: 10.5pt/1.32 Arial, 'Liberation Sans', sans-serif; }
header { margin-bottom: 14pt; }
h1 { color: #161b20; font-size: 26pt; margin-bottom: 6pt; }
.contact { margin: 0 0 1pt; color: #424b55; font-size: 9.5pt; }
h2 { color: #17242c; font-size: 13pt; margin: 12pt 0 4pt; }
h3 { margin: 7pt 0 3pt; color: #20262d; font-size: 11pt; break-after: avoid; }
p { margin-bottom: 4pt; }
ul { margin: 0 0 5pt; padding-left: 15pt; }
li { padding-left: 1pt; margin-bottom: 3pt; orphans: 2; widows: 2; }
h3, li { overflow-wrap: anywhere; }
.gap { height: 4pt; }` : "";
  const modelTypography = document.model ? `
body { font: 11pt/1.37 Calibri, Carlito, Arial, sans-serif; color: #273342; }
header { margin-bottom: 15pt; }
h1 { color: #142d40; font-size: 29pt; font-weight: bold; margin: 0 0 5pt; }
.professional-title { color: #164e63; font-size: 14pt; font-weight: bold; margin: 0 0 4pt; }
.contact { color: #273342; font-size: 10pt; margin: 0 0 2pt; }
h2 { color: #164e63; font-size: 12pt; border-bottom: .55pt solid #cbd5e1; padding-bottom: 3pt; margin: 13pt 0 5pt; }
h3 { color: #273342; font-size: 12pt; margin: 5pt 0 1pt; }
.entry-detail { color: #273342; font-size: 10pt; margin: 0 0 3pt; break-after: avoid; }
ul { padding-left: 18pt; }
li { margin-bottom: 1.5pt; }` : "";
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
${typography}${modelTypography}</style></head><body><main><header><h1>${escapeHtml(document.name)}</h1>${professionalTitle}${contact}</header>${sections}</main></body></html>`;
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
  const font = document.model ? "Calibri" : "Arial";
  const paragraphs = [new Paragraph({ heading: HeadingLevel.TITLE, text: document.name, keepNext: true })];
  if (document.professionalTitle) paragraphs.push(new Paragraph({
    children: [new TextRun({ text: document.professionalTitle, size: 28, bold: true, color: "164E63" })],
    spacing: { after: 70 }, keepNext: true,
  }));
  for (const line of document.contactRows) {
    paragraphs.push(new Paragraph(document.formatted
      ? { children: [new TextRun({ text: line, size: document.model ? 20 : 19, color: document.model ? "273342" : "424B55" })], spacing: { after: 20 }, keepNext: true }
      : { text: line, keepNext: true }));
  }
  for (const section of document.sections) {
    paragraphs.push(new Paragraph({ heading: HeadingLevel.HEADING_1, text: section.title, keepNext: true,
      ...(document.model ? { border: { bottom: { color: "CBD5E1", style: BorderStyle.SINGLE, size: 4, space: 4 } } } : {}),
    }));
    if (!section.blocks) {
      paragraphs.push(...section.lines.map(line => new Paragraph({ children: [new TextRun(line)] })));
      continue;
    }
    for (const block of section.blocks) {
      if (block.kind === "list") {
        paragraphs.push(...block.items.map(text => new Paragraph({ text, bullet: { level: 0 }, spacing: { after: 60 } })));
      } else if (block.kind === "heading") {
        paragraphs.push(new Paragraph({ heading: HeadingLevel.HEADING_2, text: block.text, keepNext: true }));
      } else if (block.kind === "detail") {
        paragraphs.push(new Paragraph({ children: [new TextRun({ text: block.text, size: 20, color: "273342" })],
          spacing: { after: 50 }, keepNext: true }));
      } else {
        const category = section.key === "skills" ? skillCategory(block.text) : undefined;
        paragraphs.push(new Paragraph(category
          ? { children: [new TextRun({ text: category[0], bold: true }), new TextRun(" " + category[1])] }
          : { text: block.text, ...(block.kind === "space" ? { spacing: { line: 80, after: 0 } } : {}) }));
      }
    }
  }
  const word = new Document({
    title: document.name,
    styles: { default: {
      document: { run: { font, size: document.formatted && !document.model ? 21 : 22, color: document.model ? "273342" : "202226" }, paragraph: { spacing: { line: document.formatted ? 300 : 324, after: document.formatted ? 80 : 40 } } },
      title: { run: { font, size: document.model ? 58 : document.formatted ? 52 : 48, bold: true, color: document.model ? "142D40" : "1B1D20" }, paragraph: { spacing: { after: 80 } } },
      heading1: { run: { font, size: document.formatted && !document.model ? 26 : 24, bold: true, color: document.model ? "164E63" : "1B1D20" }, paragraph: { spacing: { before: 280, after: 80 } } },
      heading2: { run: { font, size: document.model ? 24 : 22, bold: true, color: document.model ? "273342" : "20262D" }, paragraph: { spacing: { before: 120, after: 50 } } },
    } },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: document.formatted
      ? { top: 1020, bottom: 1020, left: 1134, right: 1134 }
      : { top: 907, bottom: 907, left: 1020, right: 1020 } } },
      children: paragraphs }],
  });
  return Packer.toBuffer(word);
}
