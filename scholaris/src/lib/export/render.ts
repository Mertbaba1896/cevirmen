import "server-only";
import fs from "node:fs";
import path from "node:path";
import { AlignmentType, Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import PDFDocument from "pdfkit";
import type { LanguageId } from "../options";
import { splitParagraphs } from "../text/segment";

export type Block = { kind: "heading"; level: number; text: string } | { kind: "bullet"; text: string } | { kind: "paragraph"; text: string };

/** Interprets the editor's plain-text conventions: "# " headings, "- " list items, blank-line paragraphs. */
export function toBlocks(text: string): Block[] {
  return splitParagraphs(text).map(({ text: p }) => {
    const h = /^(#{1,6})\s+(.+)$/s.exec(p);
    if (h) return { kind: "heading", level: h[1].length, text: h[2].trim() };
    const b = /^[-•*]\s+(.+)$/s.exec(p);
    if (b) return { kind: "bullet", text: b[1].trim() };
    return { kind: "paragraph", text: p };
  });
}

const LANG_TAG: Record<LanguageId, string> = { en: "en-GB", tr: "tr-TR", de: "de-DE" };

export function renderTxt(text: string): Buffer {
  return Buffer.from(text.replace(/\r\n?/g, "\n"), "utf-8");
}

export async function renderDocx(title: string, text: string, language: LanguageId): Promise<Buffer> {
  const runs = (s: string) =>
    s.split("\n").map((line, i) => new TextRun({ text: line, break: i > 0 ? 1 : 0, language: { value: LANG_TAG[language] } }));
  const headingLevels = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];
  const children: Paragraph[] = [new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(title)] })];
  for (const b of toBlocks(text)) {
    if (b.kind === "heading") children.push(new Paragraph({ heading: headingLevels[b.level - 1], children: runs(b.text) }));
    else if (b.kind === "bullet") children.push(new Paragraph({ bullet: { level: 0 }, children: runs(b.text) }));
    else children.push(new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { after: 160, line: 360 }, children: runs(b.text) }));
  }
  const doc = new Document({
    creator: "Scholaris",
    title,
    styles: { default: { document: { run: { font: "Times New Roman", size: 24 } } } },
    sections: [{ children }],
  });
  return Packer.toBuffer(doc);
}

const FONT_DIR = path.join(process.cwd(), "fonts");

export async function renderPdf(title: string, text: string): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margins: { top: 72, bottom: 72, left: 72, right: 72 }, info: { Title: title, Creator: "Scholaris" }, bufferPages: true });
  doc.registerFont("body", fs.readFileSync(path.join(FONT_DIR, "DejaVuSerif.ttf")));
  doc.registerFont("bold", fs.readFileSync(path.join(FONT_DIR, "DejaVuSerif-Bold.ttf")));
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  doc.font("bold").fontSize(17).text(title, { align: "left" });
  doc.moveDown(1);
  for (const b of toBlocks(text)) {
    if (b.kind === "heading") {
      doc.moveDown(0.4).font("bold").fontSize(Math.max(11, 15 - b.level)).text(b.text).moveDown(0.3);
    } else if (b.kind === "bullet") {
      doc.font("body").fontSize(10.5).text(`•  ${b.text}`, { indent: 12, lineGap: 3 }).moveDown(0.2);
    } else {
      doc.font("body").fontSize(10.5).text(b.text, { align: "justify", lineGap: 4 }).moveDown(0.6);
    }
  }
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font("body").fontSize(8.5).fillColor("#666").text(`${i + 1} / ${range.count}`, 0, doc.page.height - 40, { align: "center", width: doc.page.width });
    doc.page.margins.bottom = bottom;
  }
  doc.end();
  return done;
}

export function contentDisposition(title: string, ext: string): string {
  const base = title.trim() || "document";
  const ascii =
    base
      .replace(/[ıİ]/g, (c) => (c === "ı" ? "i" : "I"))
      .replace(/ß/g, "ss")
      .replace(/[äÄöÖüÜ]/g, (c) => ({ ä: "ae", Ä: "Ae", ö: "oe", Ö: "Oe", ü: "ue", Ü: "Ue" })[c] ?? c)
      .replace(/[–—]/g, "-")
      .normalize("NFKD")
      .replace(/[^\x20-\x7e]/g, "")
      .replace(/["\\/:*?<>|]+/g, "")
      .replace(/\s+/g, " ")
      .trim() || "document";
  return `attachment; filename="${ascii}.${ext}"; filename*=UTF-8''${encodeURIComponent(base)}.${ext}`;
}
