// Writes a table as CSV or as an Excel workbook (.xlsx), without a library.
//
// A table is a list of columns and a list of rows. Each column is
//   { header, value: (row) => ..., type }
// where type is "text" (the default), "number", "money" or "date" (a Date,
// shown in the time zone passed in). Empty values (null, undefined, "")
// leave the cell blank.
import zlib from "node:zlib";

// "YYYY-MM-DD HH:MM" in a time zone, or the parts of it.
const wallClock = (date, timeZone) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type) => Number(parts.find((p) => p.type === type).value);
  return {
    year: part("year"),
    month: part("month"),
    day: part("day"),
    hour: part("hour"),
    minute: part("minute"),
  };
};

const pad = (n) => String(n).padStart(2, "0");

const dateText = (date, timeZone) => {
  const t = wallClock(date, timeZone);
  return `${t.year}-${pad(t.month)}-${pad(t.day)} ${pad(t.hour)}:${pad(t.minute)}`;
};

const isEmpty = (value) => value === null || value === undefined || value === "";

const isDate = (value) => value instanceof Date && !Number.isNaN(value.getTime());

// Each cell of the table as { kind: "blank" | "text" | "number" | "date", value }.
const cellsOf = (columns, rows) =>
  rows.map((row) =>
    columns.map((column) => {
      const value = column.value(row);
      if (isEmpty(value)) return { kind: "blank" };
      const type = column.type ?? "text";
      if (type === "date") return isDate(value) ? { kind: "date", value } : { kind: "blank" };
      if ((type === "number" || type === "money") && Number.isFinite(Number(value))) {
        return { kind: "number", value: Number(value), money: type === "money" };
      }
      return { kind: "text", value: String(value) };
    })
  );

// ---- CSV ----

// Text that starts like a formula would run as one when the file is opened
// in Excel or Sheets, so it gets a leading apostrophe.
const FORMULA_START = /^[=+\-@\t\r]/;

const csvField = (text) => {
  const safe = FORMULA_START.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

// UTF-8 with a byte order mark, so Excel reads accented letters and symbols
// correctly, and Windows line endings.
export const toCsv = (columns, rows, { timeZone = "UTC" } = {}) => {
  const lines = [columns.map((column) => csvField(column.header)).join(",")];
  for (const cells of cellsOf(columns, rows)) {
    lines.push(
      cells
        .map((cell) => {
          if (cell.kind === "blank") return "";
          if (cell.kind === "number") return String(cell.value);
          if (cell.kind === "date") return dateText(cell.value, timeZone);
          return csvField(cell.value);
        })
        .join(",")
    );
  }
  return Buffer.from(`\uFEFF${lines.join("\r\n")}\r\n`, "utf8");
};

// ---- XLSX ----

// Characters XML 1.0 does not allow are dropped; Excel cells hold at most
// 32,767 characters.
const xmlText = (text) =>
  String(text)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .slice(0, 32767)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

// "A", "B", ... "Z", "AA", ...
const columnName = (index) => {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return name;
};

// Excel counts days from 1899-12-30; the time is a fraction of a day. Dates
// are stored as the wall-clock time in the time zone, as Excel has none.
const excelDate = (date, timeZone) => {
  const t = wallClock(date, timeZone);
  return (Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute) - Date.UTC(1899, 11, 30)) / 86_400_000;
};

// Cell styles, by their place in styles.xml's cellXfs.
const STYLE = { plain: 0, header: 1, date: 2, money: 3 };

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd hh:mm"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const sheetXml = (columns, rows, timeZone) => {
  const cells = cellsOf(columns, rows);

  // Column widths from the longest text in each, within reason.
  const widths = columns.map((column, c) => {
    let longest = column.header.length;
    for (const row of cells) {
      const cell = row[c];
      const length =
        cell.kind === "text" ? Math.max(...cell.value.split("\n").map((line) => line.length))
        : cell.kind === "date" ? 16
        : cell.kind === "number" ? cell.value.toLocaleString("en-US").length
        : 0;
      longest = Math.max(longest, length);
    }
    return Math.min(Math.max(longest + 2, 8), 60);
  });

  const header = columns
    .map((column, c) => `<c r="${columnName(c)}1" s="${STYLE.header}" t="inlineStr"><is><t>${xmlText(column.header)}</t></is></c>`)
    .join("");
  const body = cells
    .map((row, r) => {
      const ref = (c) => `${columnName(c)}${r + 2}`;
      const xml = row
        .map((cell, c) => {
          if (cell.kind === "number") {
            return `<c r="${ref(c)}"${cell.money ? ` s="${STYLE.money}"` : ""}><v>${cell.value}</v></c>`;
          }
          if (cell.kind === "date") {
            return `<c r="${ref(c)}" s="${STYLE.date}"><v>${excelDate(cell.value, timeZone)}</v></c>`;
          }
          if (cell.kind === "text") {
            return `<c r="${ref(c)}" t="inlineStr"><is><t xml:space="preserve">${xmlText(cell.value)}</t></is></c>`;
          }
          return "";
        })
        .join("");
      return `<row r="${r + 2}">${xml}</row>`;
    })
    .join("");
  const last = `${columnName(columns.length - 1)}${rows.length + 1}`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<dimension ref="A1:${last}"/>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${widths.map((width, c) => `<col min="${c + 1}" max="${c + 1}" width="${width}" customWidth="1"/>`).join("")}</cols>
<sheetData><row r="1">${header}</row>${body}</sheetData>
<autoFilter ref="A1:${last}"/>
</worksheet>`;
};

// Sheet names: at most 31 characters, none of \ / ? * [ ] :
const sheetName = (name) => name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Sheet1";

// ---- ZIP (the container an .xlsx file is) ----

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

const crc32 = (buffer) => {
  if (zlib.crc32) return zlib.crc32(buffer);
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

// The files as one zip, each compressed with deflate. Dates in the zip are
// a fixed 1980-01-01 so the same data always gives the same bytes.
const zip = (files) => {
  const DOS_DATE = (0 << 9) | (1 << 5) | 1;
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const { name, data } of files) {
    const nameBytes = Buffer.from(name, "utf8");
    const packed = zlib.deflateRawSync(data);
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // names are UTF-8
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(0, 10); // time
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBytes, packed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // made by
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBytes);

    offset += local.length + nameBytes.length + packed.length;
  }

  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
};

// A workbook with one sheet: bold header row that stays in view while
// scrolling, a filter on every column, dates and prices formatted.
export const toXlsx = (columns, rows, { timeZone = "UTC", sheet = "Sheet1" } = {}) => {
  const files = {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="${xmlText(sheetName(sheet))}" sheetId="1" r:id="rId1"/></sheets>
<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${xmlText(sheetName(sheet)).replace(/'/g, "''")}'!$A$1:$${columnName(columns.length - 1)}$${rows.length + 1}</definedName></definedNames>
</workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    "xl/styles.xml": STYLES_XML,
    "xl/worksheets/sheet1.xml": sheetXml(columns, rows, timeZone),
  };
  return zip(Object.entries(files).map(([name, text]) => ({ name, data: Buffer.from(text, "utf8") })));
};
