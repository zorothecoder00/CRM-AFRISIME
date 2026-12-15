import JSZip from "jszip";
import ExcelJS from "exceljs";

// Apercu en lecture seule des documents Word (.docx) et Excel (.xlsx), calcule
// cote serveur : le navigateur ne sait pas les afficher et les proposerait au
// telechargement. Le resultat est une structure de donnees (jamais du HTML
// brut) rendue en composants React, donc sans risque d'injection.
// Fidelite volontairement simple : texte, titres, gras/italique/souligne,
// listes et tableaux pour Word ; valeurs affichees des cellules pour Excel.
// Les anciens formats binaires (.doc, .xls) ne sont pas pris en charge.

const MAX_BYTES = 16 * 1024 * 1024;

export async function fetchStoredFile(url: string): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    const length = Number(res.headers.get("content-length") ?? 0);
    if (length > MAX_BYTES) return null;
    const buffer = await res.arrayBuffer();
    return buffer.byteLength > MAX_BYTES ? null : buffer;
  } catch {
    return null;
  }
}

// ---------- Word ----------

export type DocxRun = { text: string; bold: boolean; italic: boolean; underline: boolean };
export type DocxParagraph = { kind: "p"; style: "h1" | "h2" | "h3" | "li" | "p"; runs: DocxRun[] };
export type DocxTable = { kind: "table"; rows: DocxBlock[][][] };
export type DocxBlock = DocxParagraph | DocxTable;
export type DocxPreview = { blocks: DocxBlock[]; truncated: boolean };

const MAX_DOCX_BLOCKS = 5000;

function decodeXml(text: string) {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}

function attr(attrs: string, name: string) {
  const m = attrs.match(new RegExp(`${name}="([^"]*)"`));
  return m ? m[1] : null;
}

function headingLevel(styleId: string): DocxParagraph["style"] | null {
  const m = styleId.match(/^(?:heading|titre)\s?(\d)$/i);
  if (m) {
    const level = Number(m[1]);
    return level <= 1 ? "h1" : level === 2 ? "h2" : "h3";
  }
  if (/^(title|titre)$/i.test(styleId)) return "h1";
  return null;
}

export async function parseDocx(buffer: ArrayBuffer): Promise<DocxPreview | null> {
  let xml: string | undefined;
  try {
    const zip = await JSZip.loadAsync(buffer);
    xml = await zip.file("word/document.xml")?.async("string");
  } catch {
    return null;
  }
  if (!xml) return null;

  const blocks: DocxBlock[] = [];
  let truncated = false;
  // Pile des tableaux ouverts (tableaux imbriques possibles).
  const tables: { table: DocxTable; row: DocxBlock[][] | null; cell: DocxBlock[] | null }[] = [];
  let para: DocxParagraph | null = null;
  let run: DocxRun | null = null;
  let inText = false;
  let fallbackDepth = 0;

  const push = (block: DocxBlock) => {
    const top = tables[tables.length - 1];
    if (top?.cell) top.cell.push(block);
    else if (blocks.length < MAX_DOCX_BLOCKS) blocks.push(block);
    else truncated = true;
  };

  const flag = (attrs: string) => {
    const val = attr(attrs, "w:val");
    return val === null || !["0", "false", "none"].includes(val);
  };

  const re =
    /<(\/?)(mc:Fallback|w:tbl|w:tr|w:tc|w:p|w:r|w:t|w:tab|w:br|w:cr|w:b|w:i|w:u|w:pStyle|w:numPr)(?=[\s/>])([^>]*?)(\/?)>|<[^>]+>|([^<]+)/g;
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const [, closing, tag, attrs = "", selfClosing, text] = m;
    if (tag === "mc:Fallback") {
      // Contenu de repli des zones de texte : doublon de mc:Choice.
      if (!selfClosing) fallbackDepth += closing ? -1 : 1;
      continue;
    }
    if (fallbackDepth > 0) continue;

    if (text !== undefined) {
      if (inText && run) run.text += decodeXml(text);
      continue;
    }
    if (!tag) continue;

    switch (tag) {
      case "w:tbl":
        if (closing) {
          const done = tables.pop();
          if (done) push(done.table);
        } else {
          tables.push({ table: { kind: "table", rows: [] }, row: null, cell: null });
        }
        break;
      case "w:tr": {
        const top = tables[tables.length - 1];
        if (!top) break;
        if (closing) top.row = null;
        else {
          top.row = [];
          top.table.rows.push(top.row);
        }
        break;
      }
      case "w:tc": {
        const top = tables[tables.length - 1];
        if (!top?.row) break;
        if (closing) top.cell = null;
        else {
          top.cell = [];
          top.row.push(top.cell);
        }
        break;
      }
      case "w:p":
        if (closing) {
          if (para) push(para);
          para = null;
        } else if (selfClosing) {
          push({ kind: "p", style: "p", runs: [] });
        } else {
          para = { kind: "p", style: "p", runs: [] };
        }
        break;
      case "w:pStyle": {
        const level = headingLevel(attr(attrs, "w:val") ?? "");
        if (para && level) para.style = level;
        break;
      }
      case "w:numPr":
        if (para && !closing && para.style === "p") para.style = "li";
        break;
      case "w:r":
        if (closing) {
          if (para && run?.text) para.runs.push(run);
          run = null;
        } else if (!selfClosing) {
          run = { text: "", bold: false, italic: false, underline: false };
        }
        break;
      case "w:b":
        if (run && !closing) run.bold = flag(attrs);
        break;
      case "w:i":
        if (run && !closing) run.italic = flag(attrs);
        break;
      case "w:u":
        if (run && !closing) run.underline = flag(attrs);
        break;
      case "w:t":
        inText = !closing && !selfClosing;
        break;
      case "w:tab":
        if (run && !closing) run.text += "\t";
        break;
      case "w:br":
      case "w:cr":
        if (run && !closing) run.text += "\n";
        break;
    }
  }

  return { blocks, truncated };
}

// ---------- Excel ----------

export type XlsxSheet = { name: string; rows: string[][]; truncatedRows: boolean; truncatedCols: boolean };
export type XlsxPreview = { sheets: XlsxSheet[]; truncatedSheets: boolean };

const MAX_SHEETS = 10;
const MAX_ROWS = 500;
const MAX_COLS = 40;

export async function parseXlsx(buffer: ArrayBuffer): Promise<XlsxPreview | null> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(Buffer.from(buffer) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  } catch {
    return null;
  }

  const visible = workbook.worksheets.filter((ws) => ws.state === "visible" || !ws.state);
  const sheets: XlsxSheet[] = visible.slice(0, MAX_SHEETS).map((ws) => {
    const colCount = Math.min(ws.actualColumnCount || ws.columnCount, MAX_COLS);
    const rows: string[][] = [];
    let truncatedRows = false;
    ws.eachRow({ includeEmpty: true }, (row, rowNumber) => {
      if (rowNumber > MAX_ROWS) {
        truncatedRows = true;
        return;
      }
      const cells: string[] = [];
      for (let c = 1; c <= colCount; c++) {
        let value = "";
        try {
          value = row.getCell(c).text ?? "";
        } catch {
          value = "";
        }
        cells.push(value);
      }
      rows.push(cells);
    });
    // Retire les lignes vides de fin.
    while (rows.length && rows[rows.length - 1].every((v) => v === "")) rows.pop();
    return {
      name: ws.name,
      rows,
      truncatedRows,
      truncatedCols: (ws.actualColumnCount || ws.columnCount) > MAX_COLS,
    };
  });

  return { sheets, truncatedSheets: visible.length > MAX_SHEETS };
}
