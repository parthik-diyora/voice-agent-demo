// Page-level PDF text extraction with pdfjs. Keeps line breaks so tables and
// parameter lists survive chunking reasonably well.
import fs from "node:fs/promises";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export interface PageText {
  page: number; // 1-based
  text: string;
}

export async function extractPages(
  filePath: string,
  onProgress?: (done: number, total: number) => void,
): Promise<PageText[]> {
  const data = new Uint8Array(await fs.readFile(filePath));
  const task = getDocument({ data, useSystemFonts: true });
  const pdf = await task.promise;
  const pages: PageText[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    let text = "";
    let lastY: number | null = null;
    for (const item of content.items as any[]) {
      if (typeof item.str !== "string") continue;
      const y = item.transform?.[5];
      if (lastY !== null && y !== undefined && Math.abs(y - lastY) > 2) {
        if (!text.endsWith("\n")) text += "\n";
      } else if (text && !/[\s]$/.test(text) && item.str && !item.str.startsWith(" ")) text += " ";
      text += item.str;
      if (item.hasEOL) text += "\n";
      if (y !== undefined) lastY = y;
    }
    text = text
      .replace(/[ \t]+/g, " ")
      .replace(/\n\s*\n\s*\n+/g, "\n\n")
      .trim();
    pages.push({ page: i, text });
    page.cleanup();
    onProgress?.(i, pdf.numPages);
  }
  await task.destroy();
  return pages;
}
