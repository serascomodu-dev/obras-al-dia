// Obras al Día: «Hoja de gastos de tarjeta» del mes, igual que la plantilla que se envía
// (Gastos_<Mes>_<Año>.xlsx). Crea el .xlsx desde cero con JSZip y los mismos estilos.
(function (root) {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const MES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  // fecha AAAA-MM-DD -> número de serie de Excel
  const serie = k => { const [y, m, d] = k.split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5); };
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;

  // Estilos copiados de la plantilla:
  // 1 título · 2 etiqueta negrita · 3/4/5 cabecera (centro/izq./dcha.)
  // 6-9 fila blanca (obra, fecha, concepto, importe) · 10-13 fila azul claro · 14 «TOTAL:» · 15 total
  const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="2"><numFmt numFmtId="164" formatCode="DD/MM/YYYY"/><numFmt numFmtId="165" formatCode="#,##0.00 €"/></numFmts>' +
    '<fonts count="5">' +
    '<font><sz val="11"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>' +
    '<font><b val="1"/><sz val="14"/><color rgb="001F497D"/><name val="Calibri"/></font>' +
    '<font><b val="1"/><sz val="11"/><name val="Calibri"/></font>' +
    '<font><b val="1"/><sz val="11"/><color rgb="00FFFFFF"/><name val="Calibri"/></font>' +
    '<font><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="5"><fill><patternFill/></fill><fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="001F497D"/><bgColor rgb="001F497D"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="00F2F5F9"/><bgColor rgb="00F2F5F9"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="00DCE6F1"/><bgColor rgb="00DCE6F1"/></patternFill></fill></fills>' +
    '<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left style="thin"><color rgb="00D9D9D9"/></left><right style="thin"><color rgb="00D9D9D9"/></right><top style="thin"><color rgb="00D9D9D9"/></top><bottom style="thin"><color rgb="00D9D9D9"/></bottom><diagonal/></border>' +
    '<border><left/><right/><top style="thin"><color rgb="001F497D"/></top><bottom style="double"><color rgb="001F497D"/></bottom><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="16">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="0" fontId="3" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="3" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="3" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>' +
    '<xf numFmtId="164" fontId="4" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>' +
    '<xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/>' +
    '<xf numFmtId="165" fontId="4" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf>' +
    '<xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>' +
    '<xf numFmtId="164" fontId="4" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>' +
    '<xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="165" fontId="4" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf>' +
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="right"/></xf>' +
    '<xf numFmtId="165" fontId="2" fillId="4" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  function celda(ref, v, s) {
    const st = s ? ' s="' + s + '"' : '';
    if (v == null || v === '') return '<c r="' + ref + '"' + st + '/>';
    if (typeof v === 'object' && v.f) return '<c r="' + ref + '"' + st + '><f>' + esc(v.f) + '</f><v>' + (v.v ?? 0) + '</v></c>';
    if (typeof v === 'number') return '<c r="' + ref + '"' + st + '><v>' + v + '</v></c>';
    return '<c r="' + ref + '"' + st + ' t="inlineStr"><is><t xml:space="preserve">' + esc(v) + '</t></is></c>';
  }
  const fila = (n, celdas) => '<row r="' + n + '">' + celdas.join('') + '</row>';

  // gastos: [{fecha:'AAAA-MM-DD', comercio, importe, obra:{codigo}|null}] · mes: 'AAAA-MM' · extra.nombre
  async function generar(gastos, mes, extra) {
    extra = extra || {};
    const JSZip = root.JSZip;
    if (!JSZip) throw new Error('Falta JSZip');
    const [y, m] = mes.split('-').map(Number);
    const MESU = MES[m - 1].toUpperCase();
    const L = gastos.slice().sort((a, b) => ((a.fecha || '') + (a.hora || '')).localeCompare((b.fecha || '') + (b.hora || '')));

    const filas = [
      fila(1, [celda('A1', 'HOJA DE GASTOS DE TARJETA', 1)]),
      fila(2, [celda('A2', 'NOMBRE:', 2), celda('B2', (extra.nombre || '').toUpperCase()), celda('D2', 'MES:', 2), celda('E2', MESU), celda('G2', 'AÑO:', 2), celda('H2', y)]),
      fila(4, [celda('A4', 'OBRA / REF', 3), celda('B4', 'FECHA', 3), celda('C4', 'CONCEPTO / ESTABLECIMIENTO', 4), celda('D4', 'IMPORTE (€)', 5)]),
    ];
    let n = 5;
    for (const [i, g] of L.entries()) {
      const b = i % 2 ? 10 : 6; // filas alternas: blanca / azul claro
      filas.push(fila(n, [
        celda('A' + n, g.obra && g.obra.codigo || '', b),
        celda('B' + n, g.fecha ? serie(g.fecha) : '', b + 1),
        celda('C' + n, g.comercio || g.concepto || '', b + 2),
        celda('D' + n, r2(g.importe), b + 3),
      ]));
      n++;
    }
    const total = r2(L.reduce((s, g) => s + r2(g.importe), 0));
    filas.push(fila(n, [celda('C' + n, 'TOTAL:', 14), celda('D' + n, L.length ? { f: 'SUM(D5:D' + (n - 1) + ')', v: total } : 0, 15)]));

    const hoja = 'GASTOS ' + MESU + ' ' + y;
    const sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<dimension ref="A1:H' + n + '"/><sheetViews><sheetView tabSelected="1" workbookViewId="0"><selection activeCell="A1" sqref="A1"/></sheetView></sheetViews>' +
      '<sheetFormatPr baseColWidth="8" defaultRowHeight="15"/>' +
      '<cols><col min="1" max="1" width="18" customWidth="1"/><col min="2" max="2" width="16" customWidth="1"/><col min="3" max="3" width="40" customWidth="1"/><col min="4" max="4" width="18" customWidth="1"/></cols>' +
      '<sheetData>' + filas.join('') + '</sheetData>' +
      '<pageMargins left="0.75" right="0.75" top="1" bottom="1" header="0.5" footer="0.5"/></worksheet>';

    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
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
      '<dc:title>' + esc(hoja) + '</dc:title><dc:creator>Obras al Día</dc:creator>' +
      '<dcterms:created xsi:type="dcterms:W3CDTF">' + new Date().toISOString().slice(0, 19) + 'Z</dcterms:created></cp:coreProperties>');
    zip.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="' + esc(hoja) + '" sheetId="1" r:id="rId1"/></sheets>' +
      '<calcPr calcId="124519" fullCalcOnLoad="1"/></workbook>');
    zip.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>');
    zip.file('xl/styles.xml', STYLES);
    zip.file('xl/worksheets/sheet1.xml', sheet);
    const data = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    return { data, nombre: 'Gastos_' + MES[m - 1] + '_' + y + '.xlsx', total, n: L.length };
  }

  root.Gastos = { generar, MES };
})(typeof window !== 'undefined' ? window : globalThis);
