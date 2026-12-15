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

function createViewer(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true });
  if (!gl) return null;
  const program = gl.createProgram();
  function shader(kind, code) {
    const item = gl.createShader(kind);
    gl.shaderSource(item, code);
    gl.compileShader(item);
    if (!gl.getShaderParameter(item, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(item));
    gl.attachShader(program, item);
    gl.deleteShader(item);
  }
  shader(gl.VERTEX_SHADER, '#version 300 es\n' +
    'in vec3 position; uniform vec2 size; uniform vec2 fit; uniform float angle; uniform float yaw; out vec3 modelPos; out vec3 viewPos;\n' +
    'void main(){modelPos=position;vec3 p=position-vec3(size/2.0,0.0);' +
    'p.z*=1.85;float s=sin(yaw),c=cos(yaw);p=vec3(p.x*c-p.y*s,p.x*s+p.y*c,p.z);' +
    'float q=sin(angle),r=cos(angle);viewPos=vec3(p.x,p.y*r-p.z*q,p.y*q+p.z*r);' +
    'gl_Position=vec4(viewPos.xy*fit,-viewPos.z/400.0,1.0);}');
  shader(gl.FRAGMENT_SHADER, '#version 300 es\n' +
    'precision highp float; in vec3 modelPos; in vec3 viewPos; uniform vec3 colors[4]; uniform vec3 stops; out vec4 pixel;\n' +
    'void main(){float z=modelPos.z;vec3 ink=colors[0];if(z>=stops.x)ink=colors[1];' +
    'if(z>=stops.y)ink=colors[2];if(z>=stops.z)ink=colors[3];' +
    'vec3 n=normalize(cross(dFdx(viewPos),dFdy(viewPos)));' +
    'float shade=.75+.25*max(0.0,dot(n,normalize(vec3(-.28,.50,1.0))));pixel=vec4(ink*shade,1.0);}');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const vertexBuffer = gl.createBuffer(), indexBuffer = gl.createBuffer();
  const position = gl.getAttribLocation(program, 'position');
  gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
  gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(position);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.clearColor(0.905, 0.858, 0.800, 1);
  const locations = Object.fromEntries(['size', 'fit', 'angle', 'yaw', 'colors[0]', 'stops']
    .map(name => [name, gl.getUniformLocation(program, name)]));
  let uploaded = null;
  return {
    draw(mesh, angle, yaw) {
      const bounds = canvas.getBoundingClientRect();
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(bounds.width * ratio)), h = Math.max(1, Math.round(bounds.height * ratio));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      if (uploaded !== mesh) {
        gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
        const colors = [...PALETTES[mesh.palette]];
        while (colors.length < 4) colors.push(colors[colors.length - 1]);
        gl.uniform3fv(locations['colors[0]'], colors.flatMap(color => rgb(color).map(value => value / 255)));
        gl.uniform3fv(locations.stops, [mesh.stops[0], mesh.stops[1] ?? 99, mesh.stops[2] ?? 99]);
        gl.uniform2f(locations.size, mesh.width, mesh.height);
        uploaded = mesh;
      }
      const scale = 1.64 * Math.min(w / mesh.width, h / mesh.height);
      gl.uniform2f(locations.fit, scale / w, scale / h);
      gl.uniform1f(locations.angle, angle);
      gl.uniform1f(locations.yaw, yaw);
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_INT, 0);
    },
  };
}

function start() {
  const field = id => document.getElementById(id);
  const form = field('settings'), input = field('image'), sample = field('sample'), source = field('source');
  const canvas = field('viewer'), empty = field('empty'), message = field('status');
  const stl = field('save-stl'), mf = field('save-3mf');
  const front = document.querySelector('[data-view="front"]'), tilt = document.querySelector('[data-view="tilt"]');
  const viewButtons = [front, tilt];
  let viewer;
  try { viewer = createViewer(canvas); } catch { viewer = null; }
  const raster = document.createElement('canvas');
  const sourceContext = source.getContext('2d', { willReadFrequently: true });
  const rasterContext = raster.getContext('2d', { willReadFrequently: true });
  let picture = null, mesh = null, drawRequest = 0, revision = 0, drag = null;
  let angle = 0, yaw = 0;
  const digits = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
  const mm = value => digits.format(value) + ' mm';

  function num(name) { return field(name).valueAsNumber; }
  function setting(name) { return field(name).checked; }

  function sampleCanvas(sampling) {
    source.hidden = !sampling;
    canvas.hidden = sampling || !mesh || !viewer;
    empty.hidden = sampling || Boolean(mesh && viewer);
    field('finish-sample').hidden = !sampling;
    sample.setAttribute('aria-pressed', String(sampling));
    if (!sampling) draw();
  }

  function draw() {
    if (mesh && viewer && !canvas.hidden) viewer.draw(mesh, angle, yaw);
  }

  function filler() {
    const palette = mesh.palette, colors = PALETTES[palette];
    const stops = mesh.stops.filter(stop => stop < mesh.peak - LAYER / 2);
    if (!stops.length) {
      field('pause').textContent = 'O relevo ficou abaixo de uma troca útil. Reduza a tolerância ou aumente o relevo.';
      return;
    }
    const sequence = stops.map((stop, index) => {
      const layer = Math.round(stop / LAYER);
      return 'após a camada ' + layer + ' (Z ' + mm(layer * LAYER) + '), ' + NAMES[palette][index + 1].toLowerCase();
    });
    field('pause').textContent = 'A1 sem AMS: configure todas as camadas em 0,16 mm, incluindo a primeira. Comece com ' +
      NAMES[palette][0].toLowerCase() + '; ' + sequence.join('; ') +
      '. Insira a pausa antes da camada seguinte e confira na prévia do fatiador.';
    field('pause').style.borderLeft = '3px solid ' + colors[colors.length - 1];
    field('pause').style.paddingLeft = '.65rem';
  }

  function rebuild() {
    drawRequest = 0;
    const isolate = setting('isolate');
    field('mask-settings').hidden = !isolate;
    field('relief-value').value = mm(num('relief'));
    if (!picture) return;
    if (!form.checkValidity()) {
      mesh = null;
      stl.disabled = mf.disabled = true;
      viewButtons.forEach(button => { button.disabled = true; });
      empty.textContent = 'Use dimensões entre 40 e 240 mm.';
      sampleCanvas(false);
      return;
    }
    const width = num('width'), height = num('height');
    const longest = 421;
    raster.width = Math.max(25, Math.round(longest * width / Math.max(width, height)));
    raster.height = Math.max(25, Math.round(longest * height / Math.max(width, height)));
    const scale = Math.min(raster.width / picture.width, raster.height / picture.height);
    const w = picture.width * scale, h = picture.height * scale;
    rasterContext.imageSmoothingQuality = 'high';
    rasterContext.drawImage(picture, (raster.width - w) / 2, (raster.height - h) / 2, w, h);
    mesh = buildRelief(rasterContext.getImageData(0, 0, raster.width, raster.height).data, raster.width, raster.height, {
      width, height, isolate, background: field('background').value, tolerance: num('tolerance'),
      margin: setting('margin'), outline: setting('outline'), relief: num('relief'), palette: field('palette').value,
    });
    stl.disabled = mf.disabled = false;
    viewButtons.forEach(button => { button.disabled = !viewer; });
    if (!viewer) empty.textContent = 'A prévia 3D requer WebGL 2. Você pode baixar os arquivos.';
    if (source.hidden) sampleCanvas(false);
    filler();
  }

  function schedule() {
    if (!drawRequest) drawRequest = requestAnimationFrame(rebuild);
  }

  input.addEventListener('change', async () => {
    const thisRevision = ++revision;
    const file = input.files[0];
    picture?.close();
    picture = mesh = null;
    stl.disabled = mf.disabled = sample.disabled = true;
    viewButtons.forEach(button => { button.disabled = true; });
    empty.textContent = 'Selecione a imagem para ver o quadro.';
    field('pause').textContent = 'Carregue a imagem para calcular as alturas das trocas de filamento.';
    sampleCanvas(false);
    if (!file) return;
    if (file.size > 15 * 1024 * 1024 || !/^image\/(?:png|jpeg|webp)$/.test(file.type)) {
      message.textContent = 'Escolha um PNG, JPG ou WebP de até 15 MB.';
      return;
    }
    message.textContent = 'Preparando a imagem…';
    try {
      const decoded = await createImageBitmap(file);
      if (revision !== thisRevision) { decoded.close(); return; }
      if (decoded.width * decoded.height > 40_000_000) {
        decoded.close();
        throw new Error('Tamanho de imagem');
      }
      picture = decoded;
      const ratio = Math.min(1, 640 / Math.max(picture.width, picture.height));
      source.width = Math.max(1, Math.round(picture.width * ratio));
      source.height = Math.max(1, Math.round(picture.height * ratio));
      sourceContext.drawImage(picture, 0, 0, source.width, source.height);
      const corners = [[0, 0], [source.width - 1, 0], [0, source.height - 1], [source.width - 1, source.height - 1]];
      const channels = [[], [], []];
      for (const [x, y] of corners) {
        const color = sourceContext.getImageData(x, y, 1, 1).data;
        if (color[3] < 128) continue;
        for (let i = 0; i < 3; i++) channels[i].push(color[i]);
      }
      if (channels[0].length) {
        field('background').value = '#' + channels.map(values => {
          values.sort((a, b) => a - b);
          return values[Math.floor(values.length / 2)].toString(16).padStart(2, '0');
        }).join('');
      }
      sample.disabled = false;
      message.textContent = '';
      schedule();
    } catch {
      if (revision === thisRevision) message.textContent = 'Não foi possível abrir a imagem. Experimente outra com até 40 megapixels.';
    }
  });

  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', schedule);
  sample.addEventListener('click', () => {
    const height = field('stage').clientHeight, width = field('stage').clientWidth;
    const ratio = Math.min(width / source.width, height / source.height);
    Object.assign(source.style, {
      width: source.width * ratio + 'px', height: source.height * ratio + 'px', margin: 'auto',
    });
    sampleCanvas(source.hidden);
    if (!source.hidden) message.textContent = 'Toque no fundo da imagem para usar essa cor.';
    else message.textContent = '';
  });
  field('finish-sample').addEventListener('click', () => { message.textContent = ''; sampleCanvas(false); sample.focus(); });
  source.addEventListener('pointerup', event => {
    const rect = source.getBoundingClientRect();
    const x = Math.max(0, Math.min(source.width - 1, Math.floor((event.clientX - rect.left) * source.width / rect.width)));
    const y = Math.max(0, Math.min(source.height - 1, Math.floor((event.clientY - rect.top) * source.height / rect.height)));
    const pixel = sourceContext.getImageData(x, y, 1, 1).data;
    field('background').value = '#' + Array.from(pixel.slice(0, 3), value => value.toString(16).padStart(2, '0')).join('');
    message.textContent = 'Cor de fundo ajustada.';
    sampleCanvas(false);
    sample.focus();
    schedule();
  });
  front.addEventListener('click', () => { angle = yaw = 0; sampleCanvas(false); });
  tilt.addEventListener('click', () => { angle = .68; yaw = -.18; sampleCanvas(false); });
  canvas.addEventListener('pointerdown', event => {
    drag = [event.clientX, event.clientY];
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!drag) return;
    yaw = Math.max(-.7, Math.min(.7, yaw + (event.clientX - drag[0]) / 340));
    angle = Math.max(-1.15, Math.min(1.15, angle + (event.clientY - drag[1]) / 220));
    drag = [event.clientX, event.clientY];
    draw();
  });
  canvas.addEventListener('lostpointercapture', () => { drag = null; });
  new ResizeObserver(draw).observe(field('stage'));

  function download(format) {
    const snapshot = mesh;
    if (!snapshot) return;
    stl.disabled = mf.disabled = true;
    message.textContent = 'Gerando ' + format.toUpperCase() + '…';
    setTimeout(() => {
      try {
        const is3MF = format === '3mf';
        const parts = is3MF ? export3MF(snapshot) : [exportSTL(snapshot)];
        const blob = new Blob(parts, { type: is3MF ? 'model/3mf' : 'model/stl' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'Quadro_em_Relevo.' + format;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30_000);
        message.textContent = 'Arquivo gerado. Abra no Bambu Studio para fatiar.';
      } catch {
        message.textContent = 'Falha ao gerar o arquivo. Tente novamente com uma imagem menor.';
      } finally {
        stl.disabled = mf.disabled = !mesh;
      }
    }, 30);
  }
  stl.addEventListener('click', () => download('stl'));
  mf.addEventListener('click', () => download('3mf'));
}

start();
