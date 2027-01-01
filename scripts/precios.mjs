#!/usr/bin/env node
// Recolecta precios oficiales del SIPC (precios.uy) y genera precios.json.
// Sin dependencias externas: usa solo APIs nativas de Node.js (>= 20).

import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_FILE = resolve(ROOT, 'precios.json');
const SIPC_HOME = 'https://www.precios.uy/';
const USER_AGENT = 'menu-y-compras/1.0 (+https://www.precios.uy/)';

const MONTHS = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
};

// Tamaño de envase de cada ingrediente en index.html (tabla I).
const PACK_SIZE = {
  picada: 1000,
  aguja: 1000,
  nalga: 1000,
  peceto: 1000,
  muslo: 1000,
  merluza: 1000,
  chorizo: 1000,
  papa: 1000,
  tomate: 1000,
  zapallo: 1000,
  lechuga: 1,
  huevo: 6,
  manteca: 200,
  rallado: 80,
  jamon: 1000,
  arroz: 1000,
  fideos: 500,
  harina: 1000,
  polenta: 450,
  pulpa: 1020,
  arvejas: 300,
  mayonesa: 500,
  aceite: 900,
  sal: 500,
};

// Columnas de la planilla SIPC -> clave de cadena en la app.
// "disco" agrupa Disco y Devoto (toma el menor precio informado entre ambos).
const CHAIN_COLUMNS = {
  disco: ['Disco', 'Devoto'],
  tata: ['Ta - Ta', 'Ta-Ta'],
  ti: ['Tienda Inglesa'],
  dorado: ['El Dorado'],
  macro: ['Macro'],
};

// Tabla explícita: ingrediente -> filas exactas del SIPC (con su tamaño de envase real).
// Nunca se busca por texto libre.
const SIPC_MAP = {
  picada: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Carne picada vacuna Con Hasta 20% de grasa 1 kg.', size: 1000 },
      { producto: 'Carne picada vacuna Con Hasta 5% de grasa 1 kg.', size: 1000 },
    ],
  },
  aguja: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Aguja vacuna Sin Hueso - Sin Marca 1 kg.', size: 1000 },
    ],
  },
  nalga: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Nalga vacuna Sin Hueso - Sin Marca 1 kg.', size: 1000 },
      { producto: 'Paleta vacuna Sin Hueso - Sin Marca 1 kg.', size: 1000 },
    ],
  },
  peceto: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Peceto vacuno Sin Marca 1 kg.', size: 1000 },
    ],
  },
  muslo: {
    fuente: 'SIPC (pollo entero × 1,15)',
    mult: 1.15,
    rows: [
      { producto: 'Pollo entero fresco con menudos Avícola del Oeste 1 kg.', size: 1000 },
      { producto: 'Pollo entero fresco con menudos Tres Arroyos 1 kg.', size: 1000 },
    ],
  },
  merluza: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Pescado fresco bifes de merluz - sin marca 1 kg.', size: 1000 },
    ],
  },
  chorizo: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Chorizos mezcla sueltos - Cattivelli - Extra 1 kg.', size: 1000 },
      { producto: 'Chorizos mezcla sueltos - Centenario - Extra 1 kg.', size: 1000 },
      { producto: 'Chorizos mezcla sueltos - La Familia - Hilo amarillo 1 kg.', size: 1000 },
    ],
  },
  papa: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Papa Blanca, 1 kg.', size: 1000 },
      { producto: 'Papa Rosada, 1 kg.', size: 1000 },
    ],
  },
  tomate: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Tomate Americano, 1 kg.', size: 1000 },
      { producto: 'Tomate Perita, 1 kg.', size: 1000 },
    ],
  },
  zapallo: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Zapallo Calabacín, 1 kg.', size: 1000 },
      { producto: 'Zapallo Criollo, 1 kg.', size: 1000 },
    ],
  },
  lechuga: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Lechuga Crespa, 1 unidad', size: 1 },
      { producto: 'Lechuga Mantecosa, 1 unidad', size: 1 },
    ],
  },
  huevo: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Huevos colorados El Jefe Envase 1/2 docena', size: 6 },
      { producto: 'Huevos colorados Prodhin Envase 1/2 docena', size: 6 },
      { producto: 'Huevos colorados Super huevo Envase 1/2 docena', size: 6 },
    ],
  },
  manteca: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Manteca Conaprole sin sal Envase 200 grs.', size: 200 },
      { producto: 'Manteca Kasdorf Envase 200 grs.', size: 200 },
    ],
  },
  rallado: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Queso rallado Artesano Paquete 80 grs.', size: 80 },
      { producto: 'Queso rallado Conaprole Paquete 80 grs.', size: 80 },
      { producto: 'Queso rallado Milky Paquete 80 grs.', size: 80 },
    ],
  },
  jamon: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Jamón cocido no artesanal Cattivelli 1 kg.', size: 1000 },
      { producto: 'Jamón cocido no artesanal Ottonello 1 kg.', size: 1000 },
    ],
  },
  arroz: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Arroz blanco Aruba tipo Patna Bolsa 1 kg.', size: 1000 },
      { producto: 'Arroz blanco Blue Patna Bolsa 1 kg.', size: 1000 },
      { producto: 'Arroz blanco Green Chef Bolsa 1 kg.', size: 1000 },
      { producto: 'Arroz blanco Saman Blanco Bolsa 1 kg.', size: 1000 },
      { producto: 'Arroz blanco Vidarroz Bolsa 1 kg.', size: 1000 },
    ],
  },
  fideos: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Fideos secos al huevo Adria Paquete 500 grs.', size: 500 },
      { producto: 'Fideos secos al huevo Cololó Paquete 500 grs.', size: 500 },
      { producto: 'Fideos secos al huevo Las Acacias Paquete 500 grs.', size: 500 },
      { producto: 'Fideos secos semolados Adria Paquete 500 grs.', size: 500 },
      { producto: 'Fideos secos semolados Las Acacias - franja celeste Paquete 500 grs.', size: 500 },
    ],
  },
  harina: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Harina trigo común 0000 Cañuelas Paquete 1 kg.', size: 1000 },
      { producto: 'Harina trigo común 0000 Cololó Paquete 1 kg.', size: 1000 },
      { producto: 'Harina trigo común 0000 Granja La Sonrisa Paquete 1 kg.', size: 1000 },
      { producto: 'Harina trigo común 0000 Precio Líder Paquete 1 kg.', size: 1000 },
      { producto: 'Harina trigo común 0000 Primor Paquete 1 kg.', size: 1000 },
      { producto: 'Harina trigo común 0000 Tata Paquete 1 kg.', size: 1000 },
      { producto: 'Harina trigo común 0000 Tienda Inglesa Paquete 1 kg.', size: 1000 },
    ],
  },
  polenta: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Harina de maíz Gourmet Paquete 450 grs.', size: 450 },
      { producto: 'Harina de maíz Presto Pronta Arcor Paquete 500 grs.', size: 500 },
      { producto: 'Harina de maíz Puritas Paquete 450 grs.', size: 450 },
    ],
  },
  pulpa: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Pulpa de tomate Conaprole Envase 1 lt.', size: 1000 },
      { producto: 'Pulpa de tomate De Ley Envase 1,020 lt.', size: 1020 },
      { producto: 'Pulpa de tomate Gourmet Envase 1 lt.', size: 1000 },
    ],
  },
  arvejas: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Arvejas en conserva Cololó Lata 380 grs.', size: 380 },
      { producto: 'Arvejas en conserva Nidemar Lata 300 grs.', size: 300 },
    ],
  },
  mayonesa: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Mayonesa común Hellmans Envase 500 grs.', size: 500 },
      { producto: 'Mayonesa común Uruguay Envase 500 grs.', size: 500 },
    ],
  },
  aceite: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Aceite de girasol Precio Líder Envase 900 cc', size: 900 },
      { producto: 'Aceite de girasol Río de la Plata Envase 900 cc', size: 900 },
      { producto: 'Aceite de girasol Tata Envase 900 cc', size: 900 },
      { producto: 'Aceite de girasol Tienda Inglesa Envase 900 cc', size: 900 },
      { producto: 'Aceite de girasol Uruguay Envase 900 cc', size: 900 },
      { producto: 'Aceite de girasol Óptimo Envase 900 cc', size: 900 },
    ],
  },
  sal: {
    fuente: 'SIPC',
    rows: [
      { producto: 'Sal fina yodada fluorada Sek Paquete 500 grs.', size: 500 },
      { producto: 'Sal fina yodada fluorada Torrevieja Paquete 500 grs.', size: 500 },
      { producto: 'Sal fina yodada fluorada Urusal Paquete 500 grs.', size: 500 },
    ],
  },
};

function norm(str) {
  return String(str || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function decodeXml(str) {
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function readZipEntries(buf) {
  // Buscar End of Central Directory (0x06054b50) desde el final.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Archivo ZIP/XLSX inválido (sin EOCD)');

  const totalEntries = buf.readUInt16LE(eocd + 10);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  const files = new Map();

  let off = cdOffset;
  for (let n = 0; n < totalEntries; n++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) {
      throw new Error('Encabezado de directorio central ZIP inválido');
    }
    const method = buf.readUInt16LE(off + 10);
    const compSize = buf.readUInt32LE(off + 20);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const localOffset = buf.readUInt32LE(off + 42);
    const name = buf.subarray(off + 46, off + 46 + nameLen).toString('utf8');
    off += 46 + nameLen + extraLen + commentLen;

    if (buf.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error(`Encabezado local ZIP inválido para ${name}`);
    }
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const raw = buf.subarray(dataStart, dataStart + compSize);

    let data;
    if (method === 0) data = raw;
    else if (method === 8) data = inflateRawSync(raw);
    else throw new Error(`Método de compresión ZIP no soportado (${method}) en ${name}`);

    files.set(name, data);
  }
  return files;
}

function parseXlsxRows(buf) {
  const entries = readZipEntries(buf);
  const sharedStrings = [];
  const ssBuf = entries.get('xl/sharedStrings.xml');
  if (ssBuf) {
    const ssXml = ssBuf.toString('utf8');
    for (const siMatch of ssXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
      let text = '';
      for (const tMatch of siMatch[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) {
        text += decodeXml(tMatch[1]);
      }
      sharedStrings.push(text);
    }
  }

  const sheetBuf = entries.get('xl/worksheets/sheet1.xml');
  if (!sheetBuf) throw new Error('No se encontró xl/worksheets/sheet1.xml en el archivo');
  const sheetXml = sheetBuf.toString('utf8');

  const rows = [];
  for (const rowMatch of sheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = {};
    for (const cMatch of rowMatch[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attrs = cMatch[1];
      const body = cMatch[2];
      const rAttr = attrs.match(/\br="([A-Z]+)\d+"/);
      if (!rAttr) continue;
      const col = rAttr[1];
      const tAttr = attrs.match(/\bt="([^"]+)"/);
      const type = tAttr ? tAttr[1] : '';

      let val = '';
      if (type === 'inlineStr') {
        for (const tMatch of body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) {
          val += decodeXml(tMatch[1]);
        }
      } else {
        const vMatch = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
        if (vMatch) {
          val = type === 's' ? (sharedStrings[Number(vMatch[1])] ?? '') : decodeXml(vMatch[1]);
        }
      }
      cells[col] = val;
    }
    rows.push(cells);
  }
  return rows;
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} al pedir ${url}`);
  return res.text();
}

async function fetchBuffer(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} al descargar ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

async function discoverLatestSipcReport() {
  const homeHtml = await fetchText(SIPC_HOME);
  const monthNames = Object.keys(MONTHS).join('|');
  const re = new RegExp(`https?://www\\.precios\\.uy/(${monthNames})-(\\d{4})/?`, 'gi');
  const found = [];
  for (const m of homeHtml.matchAll(re)) {
    const monthName = m[1].toLowerCase();
    const year = Number(m[2]);
    const month = MONTHS[monthName];
    if (month && year >= 2024) {
      found.push({
        url: `https://www.precios.uy/${monthName}-${year}/`,
        year,
        month,
        monthName,
      });
    }
  }
  if (!found.length) {
    throw new Error('No se encontraron enlaces a informes mensuales en precios.uy');
  }
  found.sort((a, b) => (b.year - a.year) || (b.month - a.month));
  const latest = found[0];

  const reportHtml = await fetchText(latest.url);
  const xlsxMatches = [...reportHtml.matchAll(/https?:\/\/www\.precios\.uy\/[^"'<>\s]+\.xlsx/gi)].map(m => m[0]);
  const xlsxUrl = xlsxMatches.find(u => /cadenas/i.test(u)) || xlsxMatches[0];
  if (!xlsxUrl) {
    throw new Error(`No se encontró ningún archivo .xlsx en ${latest.url}`);
  }

  // Último día del mes del informe (ej. 2026-11-30 para noviembre 2026).
  const lastDay = new Date(Date.UTC(latest.year, latest.month, 0));
  const fecha = lastDay.toISOString().slice(0, 10);

  return {
    reportUrl: latest.url,
    xlsxUrl,
    fecha,
    label: `${latest.monthName} ${latest.year}`,
  };
}

function parsePrice(raw) {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s || s === '--' || s === '-') return null;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function roundPrice(n) {
  return Math.round(n * 10) / 10;
}

async function loadPrevious() {
  try {
    const text = await readFile(OUT_FILE, 'utf8');
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function main() {
  const prev = await loadPrevious();
  const prevPrecios = prev?.precios || {};

  const report = await discoverLatestSipcReport();
  console.log(`Informe SIPC detectado: ${report.label} (${report.fecha})`);
  console.log(`Planilla: ${report.xlsxUrl}`);

  const xlsxBuf = await fetchBuffer(report.xlsxUrl);
  const rows = parseXlsxRows(xlsxBuf);

  // Localizar la fila de encabezados (contiene "Producto").
  const headerIdx = rows.findIndex(r => Object.values(r).some(v => norm(v) === 'producto'));
  if (headerIdx < 0) {
    throw new Error('No se encontró la fila de encabezados ("Producto") en la planilla SIPC');
  }

  const headerRow = rows[headerIdx];
  let productCol = null;
  const chainCols = Object.fromEntries(Object.keys(CHAIN_COLUMNS).map(k => [k, []]));

  for (const [col, label] of Object.entries(headerRow)) {
    const n = norm(label);
    if (n === 'producto') productCol = col;
    for (const [chainKey, aliases] of Object.entries(CHAIN_COLUMNS)) {
      if (aliases.some(a => norm(a) === n)) {
        chainCols[chainKey].push(col);
      }
    }
  }

  if (!productCol) throw new Error('No se encontró la columna Producto');
  for (const [k, cols] of Object.entries(chainCols)) {
    if (!cols.length) console.warn(`Aviso: no se encontró columna para la cadena "${k}"`);
  }

  // Indexar filas por nombre normalizado exacto de producto.
  const rowByProduct = new Map();
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const pName = rows[i][productCol];
    if (!pName) continue;
    rowByProduct.set(norm(pName), rows[i]);
  }

  // Copiar precios anteriores como base para conservar datos de fuentes no ejecutadas o caídas.
  const nextPrecios = {};
  for (const [ing, chains] of Object.entries(prevPrecios)) {
    nextPrecios[ing] = { ...chains };
  }

  let updatedCount = 0;
  let keptCount = 0;
  let skippedOutlierCount = 0;

  for (const [ing, spec] of Object.entries(SIPC_MAP)) {
    const targetPack = PACK_SIZE[ing];
    if (!targetPack) throw new Error(`Falta tamaño de envase para ${ing}`);
    if (!nextPrecios[ing]) nextPrecios[ing] = {};

    const matchedRows = [];
    for (const rSpec of spec.rows) {
      const row = rowByProduct.get(norm(rSpec.producto));
      if (!row) {
        console.warn(`Aviso: fila SIPC no encontrada para ${ing}: "${rSpec.producto}"`);
        continue;
      }
      matchedRows.push({ row, size: rSpec.size });
    }

    for (const [chainKey, cols] of Object.entries(chainCols)) {
      const brandPrices = [];
      for (const { row, size } of matchedRows) {
        let brandBest = Infinity;
        for (const col of cols) {
          const rawPrice = parsePrice(row[col]);
          if (rawPrice == null) continue;
          const converted = rawPrice * (targetPack / size) * (spec.mult || 1);
          if (converted < brandBest) brandBest = converted;
        }
        if (Number.isFinite(brandBest)) brandPrices.push(brandBest);
      }

      const prevEntry = prevPrecios[ing]?.[chainKey];

      if (!brandPrices.length) {
        if (prevEntry) {
          nextPrecios[ing][chainKey] = prevEntry;
          keptCount++;
          console.log(`Conservado ${ing}/${chainKey}: sin dato SIPC, se mantiene $${prevEntry.precio} (${prevEntry.fecha})`);
        }
        continue;
      }

      // Usa la tercera marca más barata (o la más cercana si la cadena informa menos de 3).
      brandPrices.sort((a, b) => a - b);
      const selected = brandPrices[Math.min(2, brandPrices.length - 1)];
      const newPrice = roundPrice(selected);
      if (prevEntry && prevEntry.precio > 0) {
        const ratio = newPrice / prevEntry.precio;
        if (ratio < 0.5 || ratio > 2) {
          nextPrecios[ing][chainKey] = prevEntry;
          skippedOutlierCount++;
          console.warn(
            `Descartado ${ing}/${chainKey}: cambio brusco ($${prevEntry.precio} -> $${newPrice}); se mantiene el valor anterior (${prevEntry.fecha})`,
          );
          continue;
        }
      }

      nextPrecios[ing][chainKey] = {
        precio: newPrice,
        fuente: spec.fuente,
        fecha: report.fecha,
      };
      updatedCount++;
    }

    if (!Object.keys(nextPrecios[ing]).length) {
      delete nextPrecios[ing];
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const output = {
    actualizado: today,
    informe: {
      url: report.reportUrl,
      etiqueta: report.label,
      fecha: report.fecha,
    },
    precios: nextPrecios,
  };

  await writeFile(OUT_FILE, JSON.stringify(output, null, 2) + '\n', 'utf8');
  console.log(
    `Listo: ${updatedCount} precios actualizados, ${keptCount} conservados sin dato nuevo, ${skippedOutlierCount} descartados por variación extrema.`,
  );
}

main().catch(err => {
  console.error('Error al actualizar precios:', err.message || err);
  process.exitCode = 1;
});
