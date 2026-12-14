// Obras al Día: Excel mensual de gastos (tickets). Crea un .xlsx desde cero con JSZip.
// Hoja «Gastos»: un ticket por fila. Hoja «Por obra»: total de cada obra con SUMIF.
(function (root) {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const MES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const col = n => { let s = ''; n++; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; } return s; };
  // fecha AAAA-MM-DD -> número de serie de Excel
  const serie = k => { const [y, m, d] = k.split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5); };
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;

  // estilos: 0 normal · 1 cabecera · 2 fecha · 3 euros · 4 texto negrita · 5 euros negrita · 6 título
  const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00 &quot;€&quot;"/></numFmts>' +
    '<fonts count="3"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font>' +
    '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>' +
    '<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FF141112"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left/><right/><top style="thin"><color auto="1"/></top><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="7">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/>' +
    '<xf numFmtId="165" fontId="2" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/>' +
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  function celda(ref, v, s) {
    const st = s ? ' s="' + s + '"' : '';
    if (v == null || v === '') return s ? '<c r="' + ref + '"' + st + '/>' : '';
    if (typeof v === 'object' && v.f) return '<c r="' + ref + '"' + st + '><f>' + esc(v.f) + '</f><v>' + (v.v ?? 0) + '</v></c>';
    if (typeof v === 'number') return '<c r="' + ref + '"' + st + '><v>' + v + '</v></c>';
    return '<c r="' + ref + '"' + st + ' t="inlineStr"><is><t xml:space="preserve">' + esc(v) + '</t></is></c>';
  }
  function hoja(filas, anchos, opts) {
    opts = opts || {};
    const rows = filas.map((f, i) => {
      const n = i + 1;
      return '<row r="' + n + '">' + f.map((c, j) => c ? celda(col(j) + n, c[0], c[1]) : '').join('') + '</row>';
    }).join('');
    const ultima = col(anchos.length - 1);
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheetViews><sheetView workbookViewId="0"' + (opts.sel ? ' tabSelected="1"' : '') + '>' +
      (opts.fija ? '<pane ySplit="' + opts.fija + '" topLeftCell="A' + (opts.fija + 1) + '" activePane="bottomLeft" state="frozen"/>' : '') +
      '</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>' +
      '<cols>' + anchos.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols>' +
      '<sheetData>' + rows + '</sheetData>' +
      (opts.filtro ? '<autoFilter ref="A' + opts.filtro[0] + ':' + ultima + opts.filtro[1] + '"/>' : '') +
      '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>' +
      '<pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>';
  }

  // gastos: [{fecha, hora, comercio, cif, concepto, importe, nota, obra:{codigo, nombre}}]
  // mes: 'AAAA-MM'
  async function generar(gastos, mes, extra) {
    extra = extra || {};
    const JSZip = root.JSZip;
    if (!JSZip) throw new Error('Falta JSZip');
    const [y, m] = mes.split('-').map(Number);
    const titulo = 'Gastos ' + MES[m - 1] + ' ' + y + (extra.persona ? ' · ' + extra.persona : '');
    const L = gastos.slice().sort((a, b) => ((a.fecha || '') + (a.hora || '')).localeCompare((b.fecha || '') + (b.hora || '')));

    // Hoja 1: detalle
    const CAB = ['Fecha', 'Hora', 'Obra', 'Proyecto', 'Comercio', 'CIF', 'Concepto', 'Importe', 'Nota'];
    const f1 = [[[titulo, 6]], [], CAB.map(t => [t, 1])];
    const ini = f1.length + 1;
    for (const g of L) {
      f1.push([
        g.fecha ? [serie(g.fecha), 2] : null,
        [g.hora || ''],
        [g.obra && g.obra.codigo || (g.obra ? '' : 'SIN OBRA')],
        [g.obra && g.obra.nombre || ''],
        [g.comercio || ''],
        [g.cif || ''],
        [g.concepto || ''],
        [r2(g.importe), 3],
        [g.nota || ''],
      ]);
    }
    const fin = f1.length;
    const total = r2(L.reduce((s, g) => s + r2(g.importe), 0));
    f1.push([['TOTAL', 4], ['', 4], ['', 4], ['', 4], ['', 4], ['', 4], [L.length + (L.length === 1 ? ' ticket' : ' tickets'), 4],
      [{ f: L.length ? 'SUM(H' + ini + ':H' + fin + ')' : '0', v: total }, 5], ['', 4]]);

    // Hoja 2: resumen por obra
    const grupos = new Map();
    for (const g of L) {
      const k = g.obra && g.obra.codigo || 'SIN OBRA';
      if (!grupos.has(k)) grupos.set(k, { codigo: k, nombre: g.obra && g.obra.nombre || '', n: 0, total: 0 });
      const x = grupos.get(k); x.n++; x.total = r2(x.total + r2(g.importe));
    }
    const G = [...grupos.values()].sort((a, b) => a.codigo === 'SIN OBRA' ? 1 : b.codigo === 'SIN OBRA' ? -1 : a.codigo.localeCompare(b.codigo));
    const rango = L.length ? "Gastos!$C$" + ini + ":$C$" + fin : null;
    const imp = L.length ? "Gastos!$H$" + ini + ":$H$" + fin : null;
    const f2 = [[[titulo + ' · por obra', 6]], [], [['Obra', 1], ['Proyecto', 1], ['Tickets', 1], ['Total', 1]]];
    const i2 = f2.length + 1;
    G.forEach((x, i) => {
      const n = i2 + i;
      f2.push([[x.codigo], [x.nombre],
        [rango ? { f: 'COUNTIF(' + rango + ',A' + n + ')', v: x.n } : x.n],
        [rango ? { f: 'SUMIF(' + rango + ',A' + n + ',' + imp + ')', v: x.total } : x.total, 3]]);
    });
    const e2 = f2.length;
    f2.push([['TOTAL', 4], ['', 4], [G.length ? { f: 'SUM(C' + i2 + ':C' + e2 + ')', v: L.length } : 0, 4], [G.length ? { f: 'SUM(D' + i2 + ':D' + e2 + ')', v: total } : 0, 5]]);

    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      '</Types>');
    zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
      '</Relationships>');
    zip.file('docProps/core.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      '<dc:title>' + esc(titulo) + '</dc:title><dc:creator>Obras al Día</dc:creator>' +
      '<dcterms:created xsi:type="dcterms:W3CDTF">' + new Date().toISOString().slice(0, 19) + 'Z</dcterms:created></cp:coreProperties>');
    zip.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<bookViews><workbookView activeTab="0"/></bookViews><sheets>' +
      '<sheet name="Gastos" sheetId="1" r:id="rId1"/><sheet name="Por obra" sheetId="2" r:id="rId2"/></sheets>' +
      (L.length ? '<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">Gastos!$A$3:$I$' + fin + '</definedName></definedNames>' : '') +
      '<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>');
    zip.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>' +
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>');
    zip.file('xl/styles.xml', STYLES);
    zip.file('xl/worksheets/sheet1.xml', hoja(f1, [11, 7, 14, 30, 26, 12, 20, 12, 30], { sel: true, fija: 3, filtro: L.length ? [3, fin] : null }));
    zip.file('xl/worksheets/sheet2.xml', hoja(f2, [14, 36, 9, 14], { fija: 3 }));
    const data = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    return { data, nombre: 'Gastos ' + y + '-' + String(m).padStart(2, '0') + '.xlsx', total, n: L.length };
  }

  root.Gastos = { generar, MES };
})(typeof window !== 'undefined' ? window : globalThis);
