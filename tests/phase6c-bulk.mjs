import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { test } from "node:test";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";

async function sheet(count, labelSize = 40) {
  const started = performance.now();
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 28.35;
  const points = (labelSize / 25.4) * 72;
  const columns = Math.floor((pageWidth - margin * 2) / points);
  const rows = Math.floor((pageHeight - margin * 2) / points);
  const perPage = columns * rows;
  for (let index = 0; index < count; index += 1) {
    if (index % perPage === 0) pdf.addPage([pageWidth, pageHeight]);
    const page = pdf.getPages().at(-1);
    const cell = index % perPage;
    const x = margin + (cell % columns) * points;
    const y = pageHeight - margin - (Math.floor(cell / columns) + 1) * points;
    const payload = `SPQ1.${randomBytes(32).toString("base64url")}`;
    const png = await QRCode.toDataURL(payload, { margin: 4, width: 240 });
    const image = await pdf.embedPng(png);
    const qrSize = points * 0.7;
    page.drawRectangle({
      x,
      y,
      width: points,
      height: points,
      borderWidth: 0.4,
      borderColor: rgb(0.75, 0.8, 0.78),
    });
    page.drawImage(image, {
      x: x + (points - qrSize) / 2,
      y: y + points * 0.25,
      width: qrSize,
      height: qrSize,
    });
    page.drawText("StayProof", {
      x: x + 4,
      y: y + points * 0.16,
      size: 7,
      font: bold,
    });
    page.drawText(`SP-${String(index + 1).padStart(6, "0")}`, {
      x: x + 4,
      y: y + points * 0.08,
      size: 6,
      font: regular,
    });
  }
  const bytes = await pdf.save();
  return {
    bytes,
    pages: pdf.getPageCount(),
    milliseconds: performance.now() - started,
  };
}

test("Phase 6C generates bounded A4 sheets for 10, 50 and 100 labels", async () => {
  const results = [];
  for (const count of [10, 50, 100]) {
    const result = await sheet(count);
    assert.equal(Buffer.from(result.bytes).subarray(0, 4).toString(), "%PDF");
    assert.ok(result.pages >= 1);
    assert.ok(result.bytes.byteLength < 10 * 1024 * 1024);
    results.push({
      count,
      pages: result.pages,
      bytes: result.bytes.byteLength,
      milliseconds: Math.round(result.milliseconds),
    });
    if (count === 10) {
      await mkdir("docs/qa", { recursive: true });
      await writeFile("docs/qa/phase6c-bulk-10-40mm.pdf", result.bytes);
    }
  }
  await writeFile(
    "docs/qa/phase6c-bulk-performance.json",
    `${JSON.stringify(results, null, 2)}\n`,
  );
});
