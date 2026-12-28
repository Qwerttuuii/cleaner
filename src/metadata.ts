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

type OfficeKind = {
  label: string;
  marker: string;
  mime: string;
  commentsPattern: RegExp;
  trackedPattern?: RegExp;
};

const OFFICE_KINDS: Record<string, OfficeKind> = {
  ".docx": {
    label: "Word (.docx)",
    marker: "word/document.xml",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    commentsPattern: /^word\/comments\.xml$/,
    trackedPattern: /^word\/(document|header\d*|footer\d*)\.xml$/,
  },
  ".xlsx": {
    label: "Excel (.xlsx)",
    marker: "xl/workbook.xml",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    commentsPattern: /^xl\/comments\d*\.xml$/,
  },
  ".pptx": {
    label: "PowerPoint (.pptx)",
    marker: "ppt/presentation.xml",
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    commentsPattern: /^ppt\/comments\/comment\d*\.xml$/,
  },
};

async function cleanOffice(file: File, kind: OfficeKind) {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(await file.arrayBuffer());
  } catch {
    throw new Error(
      `Couldn't open this ${kind.label} file — it may be corrupted, password-protected, or not a valid Office document.`
    );
  }

  if (!zip.file(kind.marker)) {
    throw new Error(`This doesn't look like a valid ${kind.label} document.`);
  }

  for (const [path, xml] of Object.entries(BLANK)) {
    if (zip.file(path)) zip.file(path, xml);
  }

  const warnings: string[] = [];
  if (zip.file(kind.commentsPattern).length > 0) {
    warnings.push("It has comments, which can show names.");
  }
  if (kind.trackedPattern) {
    for (const part of zip.file(kind.trackedPattern)) {
      if (/<w:(ins|del|moveFrom|moveTo)\b/.test(await part.async("string"))) {
        warnings.push("It has tracked changes, which can show names and old text.");
        break;
      }
    }
  }

  const blob = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    mimeType: kind.mime,
  });
  return { blob, warnings };
}

async function cleanPdf(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (/encrypt|password/i.test(msg)) {
      throw new Error("This PDF is password-protected or encrypted. Unlock it first, then try again.");
    }
    throw new Error("Couldn't read this PDF — it may be corrupted or use an unsupported PDF format.");
  }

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
  return {
    blob,
    warnings: ["Comments, signatures and details inside embedded images need a separate check."],
  };
}

const PERSONAL = ["Author", "Artist", "Comment", "Copyright", "Creation Time"];

async function cleanPng(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (
    bytes.length < 8 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47
  ) {
    throw new Error("This file doesn't look like a valid PNG image (wrong file header).");
  }

  const view = new DataView(bytes.buffer);
  const latin = new TextDecoder("latin1");
  const parts: Uint8Array<ArrayBuffer>[] = [bytes.slice(0, 8)];

  for (let at = 8; at < bytes.length; ) {
    if (at + 12 > bytes.length) {
      throw new Error("This PNG file appears to be truncated or corrupted.");
    }
    const length = view.getUint32(at);
    const end = at + 12 + length;
    if (end > bytes.length) {
      throw new Error("This PNG file appears to be truncated or corrupted.");
    }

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

async function cleanJpeg(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error("This file doesn't look like a valid JPEG image (wrong file header).");
  }

  const view = new DataView(bytes.buffer);
  const latin = new TextDecoder("latin1");
  const parts: Uint8Array<ArrayBuffer>[] = [bytes.slice(0, 2)];

  let at = 2;
  while (at < bytes.length) {
    while (at < bytes.length && bytes[at] === 0xff) at++;
    if (at >= bytes.length) break;

    const marker = bytes[at];
    at++;

    if (marker === 0xda || marker === 0xd9) {
      parts.push(new Uint8Array([0xff, marker]), bytes.slice(at));
      return { blob: new Blob(parts, { type: "image/jpeg" }), warnings: [] as string[] };
    }

    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      parts.push(new Uint8Array([0xff, marker]));
      continue;
    }

    if (at + 2 > bytes.length) {
      throw new Error("This JPEG file appears to be truncated or corrupted.");
    }

    const segLen = view.getUint16(at);
    const segEnd = at + segLen;
    if (segLen < 2 || segEnd > bytes.length) {
      throw new Error("This JPEG file appears to be truncated or corrupted.");
    }

    const payload = bytes.subarray(at + 2, segEnd);
    const header = latin.decode(payload.subarray(0, 14));

    const isIcc = marker === 0xe2 && header.startsWith("ICC_PROFILE\0");
    const isAdobe = marker === 0xee && header.startsWith("Adobe");
    const isMetaApp =
      marker === 0xe1 ||
      (marker >= 0xe2 && marker <= 0xef && !isIcc && !isAdobe) ||
      marker === 0xfe;

    if (!isMetaApp) {
      parts.push(new Uint8Array([0xff, marker]), bytes.slice(at, segEnd));
    }
    at = segEnd;
  }

  return { blob: new Blob(parts, { type: "image/jpeg" }), warnings: [] as string[] };
}

async function cleanWebp(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const latin = new TextDecoder("latin1");
  if (
    bytes.length < 12 ||
    latin.decode(bytes.subarray(0, 4)) !== "RIFF" ||
    latin.decode(bytes.subarray(8, 12)) !== "WEBP"
  ) {
    throw new Error("This file doesn't look like a valid WebP image (wrong file header).");
  }

  const view = new DataView(bytes.buffer);
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let payloadSize = 4; // "WEBP"

  for (let at = 12; at < bytes.length; ) {
    if (at + 8 > bytes.length) {
      throw new Error("This WebP file appears to be truncated or corrupted.");
    }
    const fourcc = latin.decode(bytes.subarray(at, at + 4));
    const size = view.getUint32(at + 4, true);
    const padded = size + (size % 2);
    const end = at + 8 + padded;
    if (end > bytes.length) {
      throw new Error("This WebP file appears to be truncated or corrupted.");
    }

    if (fourcc !== "EXIF" && fourcc !== "XMP ") {
      const chunk = bytes.slice(at, end);
      // Clear XMP (0x04) and EXIF (0x08) flags in VP8X header if present
      if (fourcc === "VP8X" && size >= 1) {
        chunk[8] &= ~0x0c;
      }
      chunks.push(chunk);
      payloadSize += chunk.length;
    }
    at = end;
  }

  const header = bytes.slice(0, 12);
  new DataView(header.buffer).setUint32(4, payloadSize, true);

  return { blob: new Blob([header, ...chunks], { type: "image/webp" }), warnings: [] as string[] };
}

export function removeDetails(file: File) {
  if (file.size === 0) {
    return Promise.reject(new Error("This file is empty (0 bytes). Please choose a valid file."));
  }

  const name = file.name.toLowerCase();
  const ext = Object.keys(OFFICE_KINDS).find((k) => name.endsWith(k));
  if (ext) return cleanOffice(file, OFFICE_KINDS[ext]);
  if (name.endsWith(".pdf")) return cleanPdf(file);
  if (name.endsWith(".png")) return cleanPng(file);
  if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return cleanJpeg(file);
  if (name.endsWith(".webp")) return cleanWebp(file);
  if (name.endsWith(".doc")) {
    return Promise.reject(
      new Error("Legacy .doc files aren't supported. Save it as .docx in Word or Google Docs and try again.")
    );
  }
  return Promise.reject(
    new Error(
      "Unsupported file type. Please choose a .docx, .xlsx, .pptx, .pdf, .png, .jpg, .jpeg, or .webp file."
    )
  );
}
