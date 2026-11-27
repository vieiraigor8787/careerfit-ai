import { strToU8, zipSync } from "fflate";

const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

export function wordFixture() {
  return zipSync({
    "[Content_Types].xml": strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    "word/document.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="${ns}"><w:body>
      <w:p><w:r><w:t>Currículo sintético</w:t></w:r></w:p>
      <w:p><w:r><w:t>Integração e documentação &amp; testes</w:t></w:r></w:p>
    </w:body></w:document>`),
  });
}

export function pdfFixture(withText = true) {
  const stream = withText
    ? "BT /F1 12 Tf 72 720 Td (Experi\\352ncia sint\\351tica) Tj ET"
    : "q 1 0 0 1 72 720 cm BI /W 1 /H 1 /BPC 8 /CS /G ID x EI Q";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(offset).padStart(10, "0")} 00000 n \n`;
  });
  const start = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}
