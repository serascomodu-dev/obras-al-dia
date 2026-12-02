/* semanal.js — lee y genera el Excel semanal de obras (hojas Wnn).
   Trabaja directamente sobre el XML del .xlsx para conservar formato,
   formato condicional, validaciones y vínculos externos.
   Necesita JSZip (global). Funciona en navegador y en Node. */
(function (root) {
  'use strict';
  const COLS = ['A','B','C','D','E','F','G','H','I','J','K','L','M','N','O','P'];
  // campo de la app -> columna del Excel
  const MAP = { codigo:'A', proyecto:'B', asignado:'C', inicio:'D', inicioDep:'E', fin:'F', finDep:'G',
    tecElec:'H', tecClima:'I', tecPci:'J', jornadas:'K', duracion:'L', comentario:'M', actualizado:'N' };
  const DATE_COLS = new Set(['D','F','N']);
  const NUM_COLS = new Set(['H','I','J','K']);

  const xmlUnesc = s => s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&#(\d+);/g,(m,n)=>String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi,(m,n)=>String.fromCharCode(parseInt(n,16))).replace(/&amp;/g,'&');
  const xmlEsc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const attr = (tag, name) => { const m = tag.match(new RegExp('\\s' + name + '="([^"]*)"')); return m ? m[1] : null; };

  // fechas: serial de Excel <-> 'YYYY-MM-DD'
  function serialToIso(n) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 864e5); return d.toISOString().slice(0, 10); }
  function isoToSerial(s) { const [y, m, d] = s.split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5); }

  function isoWeek(d) { const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(x.getUTCFullYear(), 0, 1)); return Math.ceil(((x - y0) / 864e5 + 1) / 7); }

  async function open(data) {
    const zip = await JSZip.loadAsync(data, typeof data === 'string' ? { base64: true } : {});
    const wb = await zip.file('xl/workbook.xml').async('string');
    const rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
    const relMap = {};
    for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) relMap[attr(m[0], 'Id')] = attr(m[0], 'Target');
    const sheets = [];
    for (const m of wb.matchAll(/<sheet\b[^>]*\/>/g)) {
      const t = m[0];
      const target = relMap[attr(t, 'r:id')];
      sheets.push({ name: xmlUnesc(attr(t, 'name')), sheetId: +attr(t, 'sheetId'), rid: attr(t, 'r:id'),
        path: target.startsWith('/') ? target.slice(1) : 'xl/' + target });
    }
    let shared = [];
    const ssf = zip.file('xl/sharedStrings.xml');
    if (ssf) {
      const ss = await ssf.async('string');
      shared = [...ss.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => xmlUnesc([...m[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('')));
    }
    const weeks = sheets.filter(s => /^W\d+$/i.test(s.name));
    // la hoja más reciente es la primera Wnn de la lista (así las ordenas tú)
    const latest = weeks[0];
    return { zip, wb, rels, sheets, shared, latest };
  }

  function colNum(c) { let n = 0; for (const ch of c) n = n * 26 + ch.charCodeAt(0) - 64; return n; }
  function colName(n) { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
  /** Desplaza las referencias relativas de una fórmula (como hace Excel al copiar), sin tocar textos entre comillas ni las absolutas ($). */
  function shiftRefs(f, dr, dc) {
    if (!dr && !dc) return f;
    return f.split(/(&quot;[\s\S]*?&quot;|"[^"]*"|&apos;[\s\S]*?&apos;|'[^']*')/).map((part, i) => i % 2 ? part :
      part.replace(/(^|[^A-Za-z0-9_.$\[])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(A-Za-z_!])/g, (m, p, d1, c, d2, r) =>
        p + d1 + (d1 ? c : colName(colNum(c) + dc)) + d2 + (d2 ? r : (+r + dr)))).join('');
  }

  /** Valores de la hoja Expertis guardados en el vínculo externo (lo que Excel muestra sin abrir el otro libro). */
  async function expertisCache(zip) {
    const map = new Map();
    for (const name of Object.keys(zip.files).filter(n => /^xl\/externalLinks\/externalLink\d+\.xml$/.test(n))) {
      const x = await zip.file(name).async('string');
      const names = [...x.matchAll(/<sheetName val="([^"]*)"/g)].map(m => xmlUnesc(m[1]));
      const idx = names.findIndex(n => n.toLowerCase() === 'expertis');
      if (idx < 0) continue;
      const sd = x.match(new RegExp('<sheetData sheetId="' + idx + '"[^>]*>([\\s\\S]*?)</sheetData>'));
      if (!sd) continue;
      for (const row of sd[1].matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
        const get = c => { const m = row[1].match(new RegExp('<cell r="' + c + '\\d+"[^>]*>\\s*<v>([\\s\\S]*?)</v>')); return m ? xmlUnesc(m[1]) : null; };
        const a = get('A'), c = get('C');
        if (a != null && c != null && !map.has(a.toUpperCase())) map.set(a.toUpperCase(), c);
      }
    }
    return map;
  }

  function parseRows(xml) {
    const rows = [];
    for (const m of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const r = +attr(m[0], 'r');
      const cells = {};
      for (const c of (m[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = attr(c[0], 'r'); const col = ref.replace(/\d+/g, '');
        cells[col] = { attrs: c[1], inner: c[2] || '', s: attr(c[0], 's'), t: attr(c[0], 't') };
      }
      rows.push({ r, attrs: m[1], cells });
    }
    return rows;
  }

  function cellValue(cell, shared) {
    if (!cell) return null;
    const v = (cell.inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
    if (cell.t === 's') return v == null ? null : shared[+v];
    if (cell.t === 'inlineStr') return xmlUnesc([...cell.inner.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(x => x[1]).join(''));
    if (cell.t === 'str' || cell.t === 'e') return v == null ? null : xmlUnesc(v);
    if (cell.t === 'b') return v === '1';
    return v == null ? null : Number(v);
  }

  /** Lee las obras de la hoja más reciente. */
  async function leer(data) {
    const W = await open(data);
    if (!W.latest) throw new Error('No encuentro ninguna hoja con nombre W y número (por ejemplo W50).');
    const xml = await W.zip.file(W.latest.path).async('string');
    const rows = parseRows(xml).filter(r => r.r > 1);
    const obras = [];
    for (const row of rows) {
      const o = { fila: row.r };
      let any = false;
      for (const [k, col] of Object.entries(MAP)) {
        let v = cellValue(row.cells[col], W.shared);
        if (v != null && v !== '') any = true;
        if (DATE_COLS.has(col)) v = typeof v === 'number' ? serialToIso(v) : (v ? String(v) : '');
        else if (NUM_COLS.has(col)) v = (typeof v === 'number') ? v : (v === '' || v == null ? null : Number(v) || null);
        else v = v == null ? '' : String(v);
        o[k] = v;
      }
      const ex = cellValue(row.cells.O, W.shared);
      o.expertis = (ex && !String(ex).startsWith('#')) ? String(ex) : '';
      if (any) obras.push(o);
    }
    return { hoja: W.latest.name, hojas: W.sheets.map(s => s.name), obras };
  }

  function makeCell(col, row, s, value) {
    const sA = s != null ? ' s="' + s + '"' : '';
    const ref = col + row;
    if (value == null || value === '') return '<c r="' + ref + '"' + sA + '/>';
    if (typeof value === 'number') return '<c r="' + ref + '"' + sA + '><v>' + value + '</v></c>';
    return '<c r="' + ref + '"' + sA + ' t="inlineStr"><is><t xml:space="preserve">' + xmlEsc(value) + '</t></is></c>';
  }

  function uuid() { const h = () => Math.floor(Math.random() * 65536).toString(16).toUpperCase().padStart(4, '0'); return '{' + h() + h() + '-' + h() + '-4' + h().slice(1) + '-A' + h().slice(1) + '-' + h() + h() + h() + '}'; }

  /**
   * Genera el libro con una hoja nueva al principio.
   * obras: [{fila?, codigo, proyecto, ... , comentario}] en el orden en que deben salir.
   * opts: { hoja:'W51', fecha:'YYYY-MM-DD' (columna ACTUALIZADO) }
   * Devuelve { data (Uint8Array), filas: [nº de fila de cada obra en la hoja nueva] }
   */
  async function generar(data, obras, opts) {
    const W = await open(data);
    const nombre = opts.hoja;
    if (W.sheets.some(s => s.name.toUpperCase() === nombre.toUpperCase())) throw new Error('El Excel ya tiene una hoja ' + nombre + '.');
    const src = W.latest;
    const srcXml = await W.zip.file(src.path).async('string');
    const rows = parseRows(srcXml);
    const byR = Object.fromEntries(rows.map(r => [r.r, r]));
    const dataRows = rows.filter(r => r.r > 1);
    const plantilla = dataRows[dataRows.length - 1] || rows[0];
    // estilo por columna para filas nuevas: el de la última fila que lo tenga
    const colStyle = {};
    for (const r of dataRows.slice().reverse()) for (const c of COLS) if (colStyle[c] == null && r.cells[c] && r.cells[c].s != null) colStyle[c] = r.cells[c].s;

    // textos: se guardan en la tabla de textos compartidos, igual que hace Excel
    const ssFile = W.zip.file('xl/sharedStrings.xml');
    const ssIndex = new Map(); W.shared.forEach((t, i) => { if (!ssIndex.has(t)) ssIndex.set(t, i); });
    const ssNew = []; let ssRefs = 0;
    const sstr = t => { ssRefs++; if (ssIndex.has(t)) return ssIndex.get(t); const i = W.shared.length + ssNew.length; ssNew.push(t); ssIndex.set(t, i); return i; };
    const cell = (col, row, s, value) => {
      if (ssFile && typeof value === 'string' && value !== '') return '<c r="' + col + row + '"' + (s != null ? ' s="' + s + '"' : '') + ' t="s"><v>' + sstr(value) + '</v></c>';
      return makeCell(col, row, s, value);
    };
    // fórmula de Expertis: se toma de la primera fila que la tenga y se pone en todas
    let expF = null;
    for (const r of dataRows) { const c = r.cells.O; const m = c && c.inner.match(/<f>([^<]*VLOOKUP[^<]*Expertis[^<]*)<\/f>/); if (m) { expF = { f: m[1], r: r.r }; break; } }
    const expCache = await expertisCache(W.zip);
    const expValue = code => {
      const k = String(code == null ? '' : code).toUpperCase();
      return expCache.has(k) ? { t: 'str', v: expCache.get(k) } : { t: 'e', v: '#N/A' };
    };

    // fórmulas compartidas (las que crea Excel al arrastrar): se guarda la maestra para poder expandirlas
    const sharedF = {};
    for (const r of rows) for (const [col, c] of Object.entries(r.cells)) {
      const m = c.inner.match(/<f\b([^>]*)>([\s\S]*?)<\/f>/);
      if (m && /t="shared"/.test(m[1])) sharedF[attr('<f' + m[1] + '>', 'si')] = { f: m[2], r: r.r, c: colNum(col) };
    }

    let out = '';
    if (byR[1]) out += srcXml.match(/<row\b[^>]*\br="1"[\s\S]*?(?:<\/row>|\/>)/)[0];
    const filas = [];
    obras.forEach((o, i) => {
      const n = i + 2; filas.push(n);
      const nueva = !(o.fila && byR[o.fila]);
      const base = nueva ? plantilla : byR[o.fila];
      let rowAttrs = base.attrs.replace(/\br="\d+"/, 'r="' + n + '"');
      if (nueva) rowAttrs = rowAttrs.replace(/\s(ht|customHeight)="[^"]*"/g, '');
      let cells = '';
      // columnas A..P y cualquier otra que tenga la fila (nunca se pierde una columna)
      const cols = [...new Set(COLS.concat(nueva ? [] : Object.keys(base.cells)))].sort((x, y) => colNum(x) - colNum(y));
      for (const col of cols) {
        const tc = base.cells[col];
        const s = nueva ? (colStyle[col] ?? null) : (tc ? tc.s : null);
        const field = Object.keys(MAP).find(k => MAP[k] === col);
        const fm = (!nueva && tc) ? tc.inner.match(/<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/) : null;
        if (fm) {
          // la celda tiene fórmula: se conserva siempre, desplazada a su nueva fila
          let f = fm[2] || '';
          if (/t="shared"/.test(fm[1])) { const sm = sharedF[attr('<f' + fm[1] + '>', 'si')]; f = sm ? shiftRefs(sm.f, base.r - sm.r, colNum(col) - sm.c) : f; }
          f = shiftRefs(f, n - base.r, 0);
          const fAttrs = fm[1].replace(/\s(t|si|ref)="[^"]*"/g, '');
          let v = tc.inner.match(/<v>[\s\S]*?<\/v>/); v = v ? v[0] : '';
          let a = tc.attrs.replace(/\br="[A-Z]+\d+"/, 'r="' + col + n + '"');
          if (/VLOOKUP\(A\d+,[^)]*Expertis!/.test(f) && expCache.size) {
            const ev = expValue(o.codigo); v = '<v>' + xmlEsc(ev.v) + '</v>';
            a = a.replace(/\st="[^"]*"/, '') + ' t="' + ev.t + '"';
          }
          cells += '<c' + a + '><f' + fAttrs + '>' + f + '</f>' + v + '</c>';
        } else if (col === 'O' && expF) {
          // fila sin fórmula de Expertis: se le pone
          const ev = expValue(o.codigo);
          const st = nueva ? colStyle.O : (tc && tc.s != null ? tc.s : colStyle.O);
          cells += '<c r="O' + n + '"' + (st != null ? ' s="' + st + '"' : '') + ' t="' + (expCache.size ? ev.t : 'str') + '"><f>' + shiftRefs(expF.f, n - expF.r, 0) + '</f>' + (expCache.size ? '<v>' + xmlEsc(ev.v) + '</v>' : '') + '</c>';
        } else if (field) {
          let v = col === 'N' ? (opts.fecha || o.actualizado) : o[field];
          if (DATE_COLS.has(col)) v = v ? isoToSerial(v) : null;
          else if (NUM_COLS.has(col)) v = (v === '' || v == null || isNaN(Number(v))) ? null : Number(v);
          cells += cell(col, n, s, v);
        } else if (tc && !nueva) {
          // resto de columnas (O, P...): se copian tal cual
          const a = tc.attrs.replace(/\br="[A-Z]+\d+"/, 'r="' + col + n + '"');
          cells += tc.inner ? '<c' + a + '>' + tc.inner + '</c>' : '<c' + a + '/>';
        } else {
          cells += '<c r="' + col + n + '"' + (s != null ? ' s="' + s + '"' : '') + '/>';
        }
      }
      out += '<row' + rowAttrs + '>' + cells + '</row>';
    });
    const last = Math.max(1, obras.length + 1);
    let xml = srcXml.replace(/<sheetData>[\s\S]*<\/sheetData>|<sheetData\/>/, '<sheetData>' + out + '</sheetData>')
      .replace(/<dimension ref="[^"]*"\/>/, '<dimension ref="A1:P' + last + '"/>')
      .replace(/<selection\b[^>]*\/>/g, '<selection activeCell="A2" sqref="A2"/>')
      .replace(/\sxr:uid="\{[^}]*\}"/, ' xr:uid="' + uuid() + '"');
    // validaciones y formatos condicionales: que la columna ACTUALIZADO cubra todas las filas
    xml = xml.replace(/N2:N\d+/g, 'N2:N' + last);
    if (!/tabSelected="1"/.test(xml)) xml = xml.replace(/<sheetView\b/, '<sheetView tabSelected="1"');

    // quitar la selección de pestaña del resto
    for (const s of W.sheets) {
      const f = W.zip.file(s.path); if (!f) continue;
      const t = await f.async('string');
      if (/tabSelected="1"/.test(t)) W.zip.file(s.path, t.replace(/\s?tabSelected="1"/, ''));
    }

    // nueva parte de hoja
    let k = 1; while (W.zip.file('xl/worksheets/sheet' + k + '.xml')) k++;
    const path = 'xl/worksheets/sheet' + k + '.xml';
    W.zip.file(path, xml);
    const ridNums = [...W.rels.matchAll(/Id="rId(\d+)"/g)].map(m => +m[1]);
    const rid = 'rId' + (Math.max(0, ...ridNums) + 1);
    let rels = W.rels.replace('</Relationships>', '<Relationship Id="' + rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + k + '.xml"/></Relationships>');

    let ct = await W.zip.file('[Content_Types].xml').async('string');
    ct = ct.replace('</Types>', '<Override PartName="/' + path + '" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');

    // calcChain se deja tal cual: las fórmulas de las hojas anteriores no cambian
    W.zip.file('xl/_rels/workbook.xml.rels', rels);
    W.zip.file('[Content_Types].xml', ct);

    const maxId = Math.max(...W.sheets.map(s => s.sheetId));
    let wb = W.wb.replace('<sheets>', '<sheets><sheet name="' + xmlEsc(nombre) + '" sheetId="' + (maxId + 1) + '" r:id="' + rid + '"/>')
      .replace(/localSheetId="(\d+)"/g, (m, n) => 'localSheetId="' + (+n + 1) + '"')
      .replace(/\sactiveTab="\d+"/, '').replace(/\sfirstSheet="\d+"/, '');
    W.zip.file('xl/workbook.xml', wb);

    const app = W.zip.file('docProps/app.xml');
    if (app) {
      let a = await app.async('string');
      a = a.replace(/(<vt:lpstr>[^<]*<\/vt:lpstr><\/vt:variant><vt:variant><vt:i4>)(\d+)(<\/vt:i4>)/, (m, p, n, s) => p + (+n + 1) + s)
        .replace(/<TitlesOfParts><vt:vector size="(\d+)" baseType="lpstr">/, (m, n) => '<TitlesOfParts><vt:vector size="' + (+n + 1) + '" baseType="lpstr"><vt:lpstr>' + xmlEsc(nombre) + '</vt:lpstr>');
      W.zip.file('docProps/app.xml', a);
    }

    if (ssFile) {
      let ss = await ssFile.async('string');
      ss = ss.replace('</sst>', ssNew.map(t => '<si><t' + (/^\s|\s$|\n/.test(t) ? ' xml:space="preserve"' : '') + '>' + xmlEsc(t) + '</t></si>').join('') + '</sst>')
        .replace(/(<sst\b[^>]*\bcount=")(\d+)(")/, (m, a, c, b) => a + (+c + ssRefs) + b)
        .replace(/(<sst\b[^>]*\buniqueCount=")(\d+)(")/, (m, a, c, b) => a + (+c + ssNew.length) + b);
      W.zip.file('xl/sharedStrings.xml', ss);
    }
    const outData = await W.zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    return { data: outData, filas, origen: src.name };
  }

  /** Hoja que toca crear: la de la semana siguiente, o la siguiente a la última si ya existe. */
  function siguienteHoja(hojas, hoy) {
    const d = new Date(hoy); d.setDate(d.getDate() + 7);
    let n = isoWeek(d);
    const nums = hojas.filter(h => /^W\d+$/i.test(h)).map(h => +h.slice(1));
    if (nums.includes(n) && nums.length) { n = nums[0] + 1; if (n > 53) n = 1; }
    return 'W' + n;
  }

  const api = { leer, generar, siguienteHoja, isoWeek, serialToIso, isoToSerial };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Semanal = api;
})(typeof self !== 'undefined' ? self : this);
