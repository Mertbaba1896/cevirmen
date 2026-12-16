import "server-only";
import mammoth from "mammoth";
import { HttpError } from "./http";

export const ALLOWED_EXTENSIONS = [".txt", ".md", ".docx"] as const;

export interface ExtractedFile {
  title: string;
  text: string;
  format: "txt" | "md" | "docx";
}

/** Validates an uploaded file and extracts its text with paragraph structure. */
export async function extractUpload(file: File, maxBytes: number): Promise<ExtractedFile> {
  const name = file.name || "Untitled";
  const ext = name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? "";
  if (!ALLOWED_EXTENSIONS.includes(ext as (typeof ALLOWED_EXTENSIONS)[number])) {
    throw new HttpError(415, `Unsupported file type "${ext || "none"}". Upload .txt, .md or .docx files.`, "unsupported_type");
  }
  if (file.size === 0) throw new HttpError(400, "The file is empty.", "empty");
  if (file.size > maxBytes) {
    throw new HttpError(413, `The file is larger than ${(maxBytes / 1024 / 1024).toFixed(1)} MB.`, "too_large");
  }
  const buf = Buffer.from(await file.arrayBuffer());
  const title = name.replace(/\.[^.]+$/, "").slice(0, 200) || "Untitled";

  if (ext === ".docx") {
    if (buf[0] !== 0x50 || buf[1] !== 0x4b) throw new HttpError(400, "The file is not a valid .docx document.", "invalid_file");
    let html: string;
    try {
      html = (await mammoth.convertToHtml({ buffer: buf })).value;
    } catch {
      throw new HttpError(400, "The .docx file could not be read.", "invalid_file");
    }
    return { title, text: htmlToText(html), format: "docx" };
  }

  if (buf.includes(0)) throw new HttpError(400, "The file does not look like a text file.", "invalid_file");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    // Legacy encodings (e.g. Windows-1254 for Turkish, Windows-1252 for German).
    text = new TextDecoder("windows-1254").decode(buf);
  }
  text = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return { title, text, format: ext === ".md" ? "md" : "txt" };
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };

/** Converts mammoth's semantic HTML into plain text: headings as "#", list items as "- ", paragraphs separated by blank lines. */
export function htmlToText(html: string): string {
  const blocks: string[] = [];
  const re = /<(h[1-6]|p|li)[^>]*>([\s\S]*?)<\/\1>/g;
  for (const m of html.matchAll(re)) {
    const inner = m[2]
      .replace(/<br\s*\/?>/g, "\n")
      .replace(/<sup>\s*<a[^>]*>\[?(\d+)\]?<\/a>\s*<\/sup>/g, "[$1]")
      .replace(/<[^>]+>/g, "")
      .replace(/&(#?\w+);/g, (all, e) => ENTITIES[e] ?? (e.startsWith("#") ? String.fromCodePoint(Number(e.slice(1))) : all))
      .trim();
    if (!inner) continue;
    const tag = m[1];
    if (tag.startsWith("h")) blocks.push(`${"#".repeat(Number(tag[1]))} ${inner}`);
    else if (tag === "li") blocks.push(`- ${inner}`);
    else blocks.push(inner);
  }
  return blocks.join("\n\n");
}
