import JSZip from "jszip";
import { PDFDocument, PDFName, PDFRef } from "pdf-lib";

const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns = "http://schemas.openxmlformats.org";

// Each properties file is swapped for an empty one
const BLANK: Record<string, string> = {
  "docProps/core.xml": `${head}<cp:coreProperties xmlns:cp="${ns}/package/2006/metadata/core-properties"/>`,
  "docProps/app.xml": `${head}<Properties xmlns="${ns}/officeDocument/2006/extended-properties"/>`,
  "docProps/custom.xml": `${head}<Properties xmlns="${ns}/officeDocument/2006/custom-properties"/>`,
};

async function cleanDocx(file: File) {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  if (!zip.file("word/document.xml")) throw new Error("Not a Word file");

  for (const [path, xml] of Object.entries(BLANK)) {
    if (zip.file(path)) zip.file(path, xml);
  }

  const warnings: string[] = [];
  if (zip.file("word/comments.xml")) {
    warnings.push("It has comments, which can show names.");
  }
  for (const part of zip.file(/^word\/(document|header\d*|footer\d*)\.xml$/)) {
    if (/<w:(ins|del|moveFrom|moveTo)\b/.test(await part.async("string"))) {
      warnings.push("It has tracked changes, which can show names and old text.");
      break;
    }
  }

  const blob = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  return { blob, warnings };
}

async function cleanPdf(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());

  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const { context, catalog } = doc;

  const info = context.trailerInfo.Info;
  if (info instanceof PDFRef) context.delete(info);
  context.trailerInfo.Info = undefined;

  const key = PDFName.of("Metadata");
  const xmp = catalog.get(key);
  if (xmp instanceof PDFRef) context.delete(xmp);
  catalog.delete(key);

  const out = await doc.save();
  const blob = new Blob([new Uint8Array(out)], { type: "application/pdf" });
  return { blob, warnings: ["Comments, signatures and details inside images need a separate check."] };
}

const PERSONAL = ["Author", "Artist", "Comment", "Copyright", "Creation Time"];

async function cleanPng(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] !== 0x89 || bytes[1] !== 0x50) throw new Error("Not a PNG file");

  const view = new DataView(bytes.buffer);
  const latin = new TextDecoder("latin1");
  const parts: Uint8Array<ArrayBuffer>[] = [bytes.slice(0, 8)];

  for (let at = 8; at < bytes.length; ) {
    const length = view.getUint32(at);
    const end = at + 12 + length;
    const type = latin.decode(bytes.subarray(at + 4, at + 8));
    const data = latin.decode(bytes.subarray(at + 8, end - 4));
    const isText = ["tEXt", "iTXt", "zTXt"].includes(type);
    const name = isText ? data.split("\0")[0] : "";
    const isXmp = name === "XML:com.adobe.xmp";
    const isAiTag = type === "caBX" || (isText && /digitalsourcetype/i.test(data));

    const personal =
      type === "eXIf" || type === "tIME" || isXmp || isAiTag || PERSONAL.includes(name);
    if (!personal) parts.push(bytes.slice(at, end));
    at = end;
  }

  return { blob: new Blob(parts, { type: "image/png" }), warnings: [] as string[] };
}

export function removeDetails(file: File) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".docx")) return cleanDocx(file);
  if (name.endsWith(".pdf")) return cleanPdf(file);
  if (name.endsWith(".png")) return cleanPng(file);
  return Promise.reject(new Error("Choose a .docx, .pdf or .png file."));
}