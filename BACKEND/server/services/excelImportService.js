const AdmZip = require("adm-zip");
const { DOMParser } = require("@xmldom/xmldom");

const parser = new DOMParser();

const normalizeHeader = (value) => String(value || "")
  .replace(/\u00a0/g, " ")
  .replace(/\*/g, "")
  .replace(/[^a-zA-Z0-9]+/g, " ")
  .trim()
  .toLowerCase();

const columnNameToIndex = (cellRef) => {
  const letters = String(cellRef || "").replace(/[0-9]/g, "").toUpperCase();
  let index = 0;
  for (const letter of letters) {
    index = index * 26 + letter.charCodeAt(0) - 64;
  }
  return index - 1;
};

const getText = (node) => {
  if (!node) return "";
  const parts = [];
  const textNodes = node.getElementsByTagName("t");
  for (let i = 0; i < textNodes.length; i += 1) {
    parts.push(textNodes.item(i).textContent || "");
  }
  return parts.join("");
};

const getEntryText = (zip, path) => {
  const entry = zip.getEntry(path);
  if (!entry) return null;
  return entry.getData().toString("utf8");
};

const readSharedStrings = (zip) => {
  const xml = getEntryText(zip, "xl/sharedStrings.xml");
  if (!xml) return [];

  const doc = parser.parseFromString(xml, "text/xml");
  const strings = [];
  const items = doc.getElementsByTagName("si");
  for (let i = 0; i < items.length; i += 1) {
    strings.push(getText(items.item(i)));
  }
  return strings;
};

const readWorkbookSheets = (zip) => {
  const workbookXml = getEntryText(zip, "xl/workbook.xml");
  const relsXml = getEntryText(zip, "xl/_rels/workbook.xml.rels");
  if (!workbookXml || !relsXml) throw new Error("Invalid workbook");

  const workbook = parser.parseFromString(workbookXml, "text/xml");
  const rels = parser.parseFromString(relsXml, "text/xml");
  const relMap = new Map();

  const relNodes = rels.getElementsByTagName("Relationship");
  for (let i = 0; i < relNodes.length; i += 1) {
    const rel = relNodes.item(i);
    relMap.set(rel.getAttribute("Id"), rel.getAttribute("Target"));
  }

  const sheets = [];
  const sheetNodes = workbook.getElementsByTagName("sheet");
  for (let i = 0; i < sheetNodes.length; i += 1) {
    const sheet = sheetNodes.item(i);
    const relationshipId = sheet.getAttribute("r:id");
    const target = relMap.get(relationshipId);
    if (target) {
      sheets.push({
        name: sheet.getAttribute("name"),
        path: `xl/${target.replace(/^\/?xl\//, "")}`,
      });
    }
  }

  return sheets;
};

const getCellValue = (cell, sharedStrings) => {
  const type = cell.getAttribute("t");
  const valueNode = cell.getElementsByTagName("v").item(0);
  const inlineNode = cell.getElementsByTagName("is").item(0);

  if (type === "inlineStr") return getText(inlineNode);
  if (!valueNode) return "";

  const rawValue = valueNode.textContent || "";
  if (type === "s") return sharedStrings[Number(rawValue)] || "";
  if (type === "b") return rawValue === "1";
  return rawValue;
};

const readSheetRows = (zip, sheetPath, sharedStrings) => {
  const xml = getEntryText(zip, sheetPath);
  if (!xml) return [];

  const doc = parser.parseFromString(xml, "text/xml");
  const rowNodes = doc.getElementsByTagName("row");
  const rows = [];

  for (let i = 0; i < rowNodes.length; i += 1) {
    const row = rowNodes.item(i);
    const cells = [];
    const cellNodes = row.getElementsByTagName("c");
    let maxColIndex = -1;

    for (let j = 0; j < cellNodes.length; j += 1) {
      const cell = cellNodes.item(j);
      const parsedColIndex = columnNameToIndex(cell.getAttribute("r"));
      const colIndex = parsedColIndex >= 0 ? parsedColIndex : j;
      cells[colIndex] = getCellValue(cell, sharedStrings);
      maxColIndex = Math.max(maxColIndex, colIndex);
    }

    rows.push(Array.from({ length: maxColIndex + 1 }, (_, index) => cells[index] ?? ""));
  }

  return rows;
};

const parseWorkbookRows = (buffer) => {
  const zip = new AdmZip(buffer);
  const sharedStrings = readSharedStrings(zip);
  const sheets = readWorkbookSheets(zip);

  return sheets.map((sheet) => ({
    name: sheet.name,
    rows: readSheetRows(zip, sheet.path, sharedStrings),
  }));
};

const getSheetRows = (buffer, preferredNames, fallbackIndex = 0) => {
  const workbookSheets = parseWorkbookRows(buffer);
  const wanted = preferredNames.map(normalizeHeader);
  const sheet = workbookSheets.find((item) => wanted.includes(normalizeHeader(item.name)))
    || workbookSheets[fallbackIndex]
    || workbookSheets[0];

  if (!sheet) return [];
  return sheet.rows;
};

const rowsToObjects = (rows, aliases) => {
  if (!rows.length) return [];

  const normalizedAliases = Object.fromEntries(
    Object.entries(aliases).map(([field, values]) => [
      field,
      values.map(normalizeHeader),
    ])
  );
  const aliasHeaders = new Set(Object.values(normalizedAliases).flat());

  let headerRowIndex = 0;
  let bestScore = 0;

  rows.forEach((row, index) => {
    const score = row
      .map(normalizeHeader)
      .filter((header) => aliasHeaders.has(header)).length;

    if (score > bestScore) {
      bestScore = score;
      headerRowIndex = index;
    }
  });

  if (bestScore === 0) return [];

  const headers = rows[headerRowIndex].map(normalizeHeader);

  return rows.slice(headerRowIndex + 1)
    .filter((row) => row.some((value) => String(value || "").trim() !== ""))
    .map((row, index) => {
      const mapped = { rowNumber: headerRowIndex + index + 2 };

      headers.forEach((header, colIndex) => {
        for (const [field, fieldAliases] of Object.entries(normalizedAliases)) {
          if (fieldAliases.includes(header)) {
            mapped[field] = row[colIndex];
          }
        }
      });

      return mapped;
    });
};

const workbookToObjects = (buffer, preferredNames, fallbackIndex, aliases) => {
  const workbookSheets = parseWorkbookRows(buffer);
  const wanted = preferredNames.map(normalizeHeader);

  const rankedSheets = workbookSheets
    .map((sheet, index) => ({
      sheet,
      index,
      preferred: wanted.includes(normalizeHeader(sheet.name)),
      rowCount: rowsToObjects(sheet.rows, aliases).length,
    }))
    .sort((a, b) => {
      if (b.rowCount !== a.rowCount) return b.rowCount - a.rowCount;
      if (Number(b.preferred) !== Number(a.preferred)) return Number(b.preferred) - Number(a.preferred);
      if (a.index === fallbackIndex) return -1;
      if (b.index === fallbackIndex) return 1;
      return a.index - b.index;
    });

  const selected = rankedSheets[0]?.sheet;
  return selected ? rowsToObjects(selected.rows, aliases) : [];
};

const excelSerialToDate = (value) => {
  const serial = Number(value);
  if (!Number.isFinite(serial)) return null;
  const date = new Date(Date.UTC(1899, 11, 30));
  date.setUTCDate(date.getUTCDate() + Math.floor(serial));
  return date.toISOString().slice(0, 10);
};

const toDateString = (value) => {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }

  const text = String(value).trim();
  if (!text) return null;
  if (/^\d+(\.\d+)?$/.test(text)) return excelSerialToDate(text);
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);

  const dayFirstMatch = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dayFirstMatch) {
    const [, p1, p2, year] = dayFirstMatch;
    const val1 = parseInt(p1, 10);
    const val2 = parseInt(p2, 10);
    if (val2 > 12) {
      // Must be MM/DD/YYYY because month cannot be > 12
      return `${year}-${p1.padStart(2, "0")}-${p2.padStart(2, "0")}`;
    }
    // Default to DD-MM-YYYY
    return `${year}-${p2.padStart(2, "0")}-${p1.padStart(2, "0")}`;
  }

  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);

  return text;
};

const cleanText = (value) => String(value || "").replace(/\s+/g, " ").trim();

const compactText = (value) => String(value || "").replace(/\s+/g, "").trim();

const digitsOnly = (value) => String(value || "").replace(/\D/g, "");

const toBooleanStatus = (value, defaultValue = true) => {
  if (value === undefined || value === null || value === "") return defaultValue;
  if (typeof value === "boolean") return value;

  const text = String(value).trim().toLowerCase();
  if (["active", "true", "yes", "1"].includes(text)) return true;
  if (["inactive", "false", "no", "0"].includes(text)) return false;
  return defaultValue;
};

const toOptionalInteger = (value) => {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const parsed = parseInt(value, 10);
  return Number.isNaN(parsed) ? null : parsed;
};

module.exports = {
  getSheetRows,
  rowsToObjects,
  workbookToObjects,
  toBooleanStatus,
  toDateString,
  toOptionalInteger,
  cleanText,
  compactText,
  digitsOnly,
};
