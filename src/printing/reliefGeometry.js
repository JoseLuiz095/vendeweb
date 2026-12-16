'use strict';

const BASE = 1.6;
const LAYER = 0.16;
const PALETTES = {
  brown: ['#FFF9EF', '#714831'],
  white: ['#714831', '#FFF9EF'],
  sepia: ['#FFF9EF', '#C99266', '#96603F', '#573320'],
};
const NAMES = {
  brown: ['Branco', 'Marrom'],
  white: ['Marrom', 'Branco'],
  sepia: ['Branco', 'Marrom claro', 'Marrom médio', 'Marrom escuro'],
};

function rgb(hex) {
  return hex.slice(1).match(/../g).map(value => Number.parseInt(value, 16));
}

function materialStops(palette, relief) {
  if (palette !== 'sepia') return [BASE + 0.001];
  const layers = Math.round(relief / LAYER);
  return [BASE + 0.001, BASE + Math.max(2, Math.round(layers * 0.43)) * LAYER,
    BASE + Math.max(3, Math.round(layers * 0.74)) * LAYER];
}

function buildRelief(pixels, nx, ny, settings) {
  const { width, height, background, tolerance, isolate, margin, outline, relief, palette } = settings;
  const [red, green, blue] = rgb(background);
  const count = nx * ny;
  const mask = new Float32Array(count);
  const ink = new Float32Array(count);
  const edgeX = margin ? Math.ceil(4.1 / width * (nx - 1)) : 0;
  const edgeY = margin ? Math.ceil(4.1 / height * (ny - 1)) : 0;

  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      const i = y * nx + x;
      const p = ((ny - 1 - y) * nx + x) * 4;
      const r = pixels[p], g = pixels[p + 1], b = pixels[p + 2];
      if (x < edgeX || x >= nx - edgeX || y < edgeY || y >= ny - edgeY) continue;
      const alpha = pixels[p + 3] / 255;
      const warmthDelta = (r - b) - (red - blue);
      const brightnessDelta = (r + g + b - red - green - blue) / 3;
      const distance = Math.hypot(warmthDelta * 1.65, brightnessDelta * 0.72);
      const coverage = Math.min(1, Math.max(0, (distance - tolerance + 9) / 18));
      mask[i] = alpha * (isolate ? coverage : 1);
      const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      ink[i] = Math.max(0, (0.98 - luma) / 0.98);
    }
  }

  const elevation = new Float32Array(count);
  let peak = BASE;
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      const i = y * nx + x;
      const m = mask[i];
      const minNeighbor = Math.min(mask[i - (x > 0 ? 1 : 0)], mask[i + (x < nx - 1 ? 1 : 0)],
        mask[i - (y > 0 ? nx : 0)], mask[i + (y < ny - 1 ? nx : 0)]);
      const feather = m * m * (3 - 2 * m);
      const rim = outline ? (m - minNeighbor) * 0.20 : 0;
      const heightRatio = isolate ? Math.min(1, feather * (0.30 + 0.70 * ink[i] ** 0.84) + rim) :
        feather * ink[i] ** 0.84;
      elevation[i] = BASE + relief * heightRatio;
      peak = Math.max(peak, elevation[i]);
    }
  }

  const boundary = [];
  for (let x = 0; x < nx - 1; x++) boundary.push(x);
  for (let y = 0; y < ny - 1; y++) boundary.push(y * nx + nx - 1);
  for (let x = nx - 1; x > 0; x--) boundary.push((ny - 1) * nx + x);
  for (let y = ny - 1; y > 0; y--) boundary.push(y * nx);

  const center = count + boundary.length;
  const vertices = new Float32Array((center + 1) * 3);
  for (let i = 0; i < count; i++) {
    vertices[i * 3] = (i % nx) * width / (nx - 1);
    vertices[i * 3 + 1] = Math.floor(i / nx) * height / (ny - 1);
    vertices[i * 3 + 2] = elevation[i];
  }
  boundary.forEach((edge, i) => {
    vertices[(count + i) * 3] = vertices[edge * 3];
    vertices[(count + i) * 3 + 1] = vertices[edge * 3 + 1];
  });
  vertices[center * 3] = width / 2;
  vertices[center * 3 + 1] = height / 2;

  const indices = new Uint32Array((2 * (nx - 1) * (ny - 1) + 3 * boundary.length) * 3);
  let cursor = 0;
  function face(a, b, c) {
    indices[cursor++] = a;
    indices[cursor++] = b;
    indices[cursor++] = c;
  }
  for (let y = 0; y < ny - 1; y++) {
    for (let x = 0; x < nx - 1; x++) {
      const a = y * nx + x, b = a + 1, d = a + nx, c = d + 1;
      face(a, b, c);
      face(a, c, d);
    }
  }
  boundary.forEach((a, i) => {
    const next = (i + 1) % boundary.length;
    const b = boundary[next], lowA = count + i, lowB = count + next;
    face(lowA, lowB, b);
    face(lowA, b, a);
    face(center, lowB, lowA);
  });
  return { vertices, indices, width, height, palette, stops: materialStops(palette, relief), peak };
}

function meshColor(z, stops) {
  let color = 0;
  for (const stop of stops) if (z >= stop) color++;
  return color;
}

function normal(vertices, a, b, c) {
  const ux = vertices[b] - vertices[a], uy = vertices[b + 1] - vertices[a + 1], uz = vertices[b + 2] - vertices[a + 2];
  const vx = vertices[c] - vertices[a], vy = vertices[c + 1] - vertices[a + 1], vz = vertices[c + 2] - vertices[a + 2];
  const values = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  const length = Math.hypot(...values);
  return values.map(value => value / length);
}

function exportSTL({ vertices, indices }) {
  const buffer = new ArrayBuffer(84 + 50 * (indices.length / 3));
  const out = new DataView(buffer);
  out.setUint32(80, indices.length / 3, true);
  let offset = 84;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    for (const value of normal(vertices, a, b, c)) {
      out.setFloat32(offset, value, true);
      offset += 4;
    }
    for (const vertex of [a, b, c]) {
      for (let axis = 0; axis < 3; axis++) {
        out.setFloat32(offset, vertices[vertex + axis], true);
        offset += 4;
      }
    }
    offset += 2;
  }
  return buffer;
}

function crc32(bytes) {
  let crc = -1;
  const table = new Uint32Array(256);
  for (let x = 0; x < table.length; x++) {
    let value = x;
    for (let i = 0; i < 8; i++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
    table[x] = value;
  }
  for (const byte of bytes) crc = (crc >>> 8) ^ table[(crc ^ byte) & 255];
  return (crc ^ -1) >>> 0;
}

function zipStore(entries) {
  const encoder = new TextEncoder();
  const locals = [], directory = [];
  let offset = 0, directorySize = 0;
  for (const [path, text] of entries) {
    const name = encoder.encode(path), bytes = encoder.encode(text), crc = crc32(bytes);
    const local = new DataView(new ArrayBuffer(30));
    const central = new DataView(new ArrayBuffer(46));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(12, 33, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, bytes.length, true);
    local.setUint32(22, bytes.length, true);
    local.setUint16(26, name.length, true);
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(14, 33, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, bytes.length, true);
    central.setUint32(24, bytes.length, true);
    central.setUint16(28, name.length, true);
    central.setUint32(42, offset, true);
    locals.push(local.buffer, name, bytes);
    directory.push(central.buffer, name);
    offset += 30 + name.length + bytes.length;
    directorySize += 46 + name.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return [...locals, ...directory, end.buffer];
}

function export3MF({ vertices, indices, palette, stops }) {
  const ns = 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02';
  const colors = PALETTES[palette];
  const xml = ['<?xml version="1.0" encoding="UTF-8"?>',
    '<model unit="millimeter" xml:lang="pt-BR" xmlns="' + ns + '"><resources><basematerials id="1">'];
  colors.forEach((color, i) => xml.push('<base name="' + NAMES[palette][i] + '" displaycolor="' + color + '"/>'));
  xml.push('</basematerials><object id="2" type="model" pid="1" pindex="0"><mesh><vertices>');
  for (let i = 0; i < vertices.length; i += 3) {
    xml.push('<vertex x="' + vertices[i].toFixed(4) + '" y="' + vertices[i + 1].toFixed(4) + '" z="' + vertices[i + 2].toFixed(4) + '"/>');
  }
  xml.push('</vertices><triangles>');
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    const color = meshColor((vertices[a * 3 + 2] + vertices[b * 3 + 2] + vertices[c * 3 + 2]) / 3, stops);
    xml.push('<triangle v1="' + a + '" v2="' + b + '" v3="' + c + '" pid="1" p1="' + color + '"/>');
  }
  xml.push('</triangles></mesh></object></resources><build><item objectid="2"/></build></model>');
  return zipStore([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'],
    ['3D/3dmodel.model', xml.join('')],
  ]);
}

export { LAYER, PALETTES, NAMES, rgb, buildRelief, meshColor, exportSTL, export3MF, crc32 };
