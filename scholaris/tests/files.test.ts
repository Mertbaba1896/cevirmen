import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { contentDisposition, renderDocx, renderPdf, renderTxt, toBlocks } from "@/lib/export/render";
import { extractUpload, htmlToText } from "@/lib/upload";

const TEXT = "# Giriş\n\nBu çalışma, öğrencilerin İngilizce “akademik yazım” becerilerini inceler (Yılmaz, 2019).\n\n- Birinci madde\n\nZweiter Absatz: Größe, Übung, Straße.";

describe("export", () => {
  it("parses heading, list and paragraph blocks", () => {
    expect(toBlocks(TEXT).map((b) => b.kind)).toEqual(["heading", "paragraph", "bullet", "paragraph"]);
  });

  it("round-trips DOCX export through DOCX import", async () => {
    const buf = await renderDocx("Başlık", TEXT, "tr");
    expect(buf.subarray(0, 2).toString()).toBe("PK");
    const file = new File([new Uint8Array(buf)], "Deneme.docx");
    const extracted = await extractUpload(file, 5 * 1024 * 1024);
    expect(extracted.format).toBe("docx");
    expect(extracted.text).toBe("Başlık\n\n" + TEXT); // Word "Title" style imports as a plain paragraph
  });

  it("renders a PDF with Turkish and German characters intact", async () => {
    const buf = await renderPdf("Başlık – Größe", TEXT);
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
    const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pdf-")), "x.pdf");
    fs.writeFileSync(tmp, buf);
    let extracted = "";
    try {
      extracted = execFileSync("pdftotext", [tmp, "-"]).toString();
    } catch {
      return; // pdftotext not installed; structural check above still ran
    }
    for (const w of ["Başlık", "öğrencilerin", "İngilizce", "Yılmaz", "Größe", "Straße"]) expect(extracted).toContain(w);
  });

  it("exports TXT verbatim and builds safe filenames", () => {
    expect(renderTxt("a\r\nb").toString()).toBe("a\nb");
    expect(contentDisposition('Çalışma "v2"', "pdf")).toContain("filename*=UTF-8''%C3%87al%C4%B1%C5%9Fma%20%22v2%22.pdf");
  });
});

describe("upload validation", () => {
  const max = 1024;
  it("rejects unsupported, empty, oversized and binary files", async () => {
    await expect(extractUpload(new File(["x"], "a.pdf"), max)).rejects.toMatchObject({ status: 415 });
    await expect(extractUpload(new File([""], "a.txt"), max)).rejects.toMatchObject({ status: 400 });
    await expect(extractUpload(new File(["x".repeat(2000)], "a.txt"), max)).rejects.toMatchObject({ status: 413 });
    await expect(extractUpload(new File([new Uint8Array([1, 0, 2])], "a.txt"), max)).rejects.toMatchObject({ status: 400 });
    await expect(extractUpload(new File(["not a zip"], "a.docx"), max)).rejects.toMatchObject({ status: 400 });
  });
  it("reads UTF-8 and legacy Turkish encodings", async () => {
    expect((await extractUpload(new File(["﻿Merhaba\r\n\r\n\r\nDünya"], "a.txt"), max)).text).toBe("Merhaba\n\nDünya");
    const cp1254 = new Uint8Array([0x44, 0xfd, 0xfe]); // "Dış" in Windows-1254
    expect((await extractUpload(new File([cp1254], "b.txt"), max)).text).toBe("Dış");
  });
  it("converts docx HTML to structured text", () => {
    expect(htmlToText("<h2>Title</h2><p>One &amp; two<br/>line</p><ul><li>Item</li></ul>")).toBe("## Title\n\nOne & two\nline\n\n- Item");
  });
});

describe("download names", () => {
  it("gives a readable ASCII fallback next to the UTF-8 name", () => {
    expect(contentDisposition("Çalışma – Größe", "docx")).toMatch(/^attachment; filename="Calisma - Groesse\.docx"; filename\*=UTF-8''/);
  });
});
