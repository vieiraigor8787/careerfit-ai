import { DOMParser } from "@xmldom/xmldom";
import yauzl from "yauzl";
import { extractText, getDocumentProxy } from "unpdf";

const maxPages = 20;
const maxArchiveEntries = 256;
const maxArchiveBytes = 24 * 1024 * 1024;
const maxDocumentXml = 2 * 1024 * 1024;
const maxCharacters = 30000;

const wordNamespaces = [
  "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
  "http://purl.oclc.org/ooxml/wordprocessingml/main",
];

function readWordXml(bytes) {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(bytes, { lazyEntries: true, autoClose: false }, (error, archive) => {
      if (error) return reject(error);

      let totalBytes = 0;
      let documentEntry;
      let hasContentTypes = false;

      const fail = (reason) => {
        archive.close();
        reject(reason);
      };
      archive.on("error", fail);
      archive.on("entry", (entry) => {
        totalBytes += entry.uncompressedSize;
        if (totalBytes > maxArchiveBytes || /^word\/vbaProject\.bin$/i.test(entry.fileName)) {
          return fail(new Error("Unsupported Word archive"));
        }
        if (entry.fileName === "[Content_Types].xml") hasContentTypes = true;
        if (entry.fileName === "word/document.xml") {
          if (documentEntry || entry.uncompressedSize > maxDocumentXml) {
            return fail(new Error("Unsupported Word document size"));
          }
          documentEntry = entry;
        }
        archive.readEntry();
      });
      archive.once("end", () => {
        if (!documentEntry || !hasContentTypes) return fail(new Error("Missing Word document"));
        archive.openReadStream(documentEntry, async (streamError, stream) => {
          if (streamError) return fail(streamError);
          try {
            const chunks = [];
            let length = 0;
            for await (const chunk of stream) {
              length += chunk.length;
              if (length > maxDocumentXml) throw new Error("Unsupported Word document size");
              chunks.push(chunk);
            }
            archive.close();
            resolve(Buffer.concat(chunks).toString("utf8"));
          } catch (streamFailure) {
            fail(streamFailure);
          }
        });
      });

      if (archive.entryCount > maxArchiveEntries) return fail(new Error("Too many Word entries"));
      archive.readEntry();
    });
  });
}

async function extractWord(bytes) {
  const xml = await readWordXml(bytes);
  if (/<!DOCTYPE/i.test(xml)) throw new Error("Unsupported XML declaration");

  const document = new DOMParser({
    onError: () => { throw new Error("Invalid Word XML"); },
  }).parseFromString(xml, "application/xml");
  const namespace = document.documentElement?.namespaceURI;
  if (!wordNamespaces.includes(namespace) || document.documentElement.localName !== "document") {
    throw new Error("Invalid Word document");
  }
  const body = document.getElementsByTagNameNS(namespace, "body").item(0);
  if (!body) throw new Error("Missing Word document body");

  return Array.from(body.getElementsByTagNameNS(namespace, "p"))
    .map(paragraph => Array.from(paragraph.getElementsByTagNameNS(namespace, "t"))
      .filter(node => {
        let parent = node.parentNode;
        while (parent && parent !== paragraph) {
          if (parent.namespaceURI === namespace && parent.localName === "del") return false;
          if (parent.namespaceURI === namespace && parent.localName === "p") return false;
          parent = parent.parentNode;
        }
        return true;
      })
      .map(node => node.textContent).join(""))
    .join("\n");
}

export async function extractDocument(bytes, format) {
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let text;
  if (format === "pdf" && data.subarray(0, 5).toString("ascii") === "%PDF-") {
    const document = await getDocumentProxy(new Uint8Array(data), {
      useSystemFonts: false,
      disableFontFace: true,
      useWorkerFetch: false,
      stopAtErrors: true,
    });
    try {
      if (document.numPages > maxPages) return { status: "manual_required" };
      const extracted = await extractText(document, { mergePages: false });
      text = extracted.text.join("\n\n");
    } finally {
      await document.loadingTask.destroy();
    }
  } else if (format === "docx" && data.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4]))) {
    text = await extractWord(data);
  } else {
    return { status: "invalid" };
  }

  const normalized = text.replace(/\0/g, "").trim();
  if (!normalized || normalized.length > maxCharacters) return { status: "manual_required" };
  return { status: "ok", text: normalized };
}
