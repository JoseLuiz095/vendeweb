import { LAYER, PALETTES, NAMES, rgb, buildRelief, meshColor, exportSTL, export3MF } from '../src/printing/reliefGeometry.js';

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
