import { inflateSync } from 'three/examples/jsm/libs/fflate.module.js';

export type ImportedFilament = { slot: string; type: string; color: string; grams: number | null };
export type ImportedPlate = { id: string; name: string; hours: number | null; grams: number | null; printer: string; filaments: ImportedFilament[] };
export type PrintImport = { filename: string; sha256: string; format: '3mf' | 'gcode'; plates: ImportedPlate[] };
export type Project3mfMetadata = {
  title: string;
  designer: string;
  license: string;
  copyright: string;
  description: string;
  origin: string;
  designModelId: string;
  makerWorldUrl: string | null;
  profileTitle: string;
  application: string;
};
export type Inspected3mfProject = {
  filename: string;
  sha256: string;
  format: '3mf' | 'gcode';
  metadata: Project3mfMetadata | null;
  plates: ImportedPlate[];
  sliced: boolean;
  previewPng: Uint8Array | null;
  previewPlateId: string | null;
};

const MAX_FILE = 25 * 1024 * 1024, MAX_META = 2 * 1024 * 1024, MAX_MODEL_XML = 4 * 1024 * 1024, MAX_GRAMS = 1_000_000;
const decoder = new TextDecoder();
const positive = (value: string | undefined, limit = 1_000_000): number | null => {
  if (value === undefined || value.trim() === '') return null;
  const n = Number(value); return Number.isFinite(n) && n >= 0 && n <= limit ? n : null;
};
const decode = (s: string) => s.replace(/&(amp|quot|apos|lt|gt);/g, (_, key: string) => ({amp:'&',quot:'"',apos:"'",lt:'<',gt:'>'}[key] || ''));
const attrs = (s: string) => Object.fromEntries([...s.matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g)].map(m => [m[1], decode(m[2])]));

/** Passive metadata reader. No models/G-code are executed or extracted to disk. */
export function parseSliceInfo(xml: string): ImportedPlate[] {
  if (xml.length > MAX_META || /<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Metadados XML inválidos.');
  const plates = [...xml.matchAll(/<plate\b([^>]*)>([\s\S]*?)<\/plate>/g)].map((match, index) => {
    const meta = {...attrs(match[1])};
    for (const m of match[2].matchAll(/<metadata\b([^>]*?)\/?\s*>/g)) { const a = attrs(m[1]); if (a.key) meta[a.key] = a.value; }
    const filaments = [...match[2].matchAll(/<filament\b([^>]*?)\/?\s*>/g)].map(m => {
      const a = attrs(m[1]); return { slot: a.id || '', type: a.type || '', color: a.color || '', grams: positive(a.used_g) };
    });
    if (filaments.length > 30) throw new Error('A mesa excede 30 filamentos.');
    const filamentSum = filaments.reduce((sum, filament) => sum + (filament.grams ?? 0), 0);
    if (filamentSum > MAX_GRAMS) throw new Error('Peso total fora dos limites.');
    const completeFilamentSum = filaments.length && filaments.every(filament => filament.grams !== null)
      ? filamentSum : null;
    const object = /<object\b([^>]*?)\/?\s*>/.exec(match[2]);
    const seconds = positive(meta.prediction, 3_600_000_000);
    return { id: meta.index || String(index + 1), name: object ? attrs(object[1]).name || `Mesa ${index+1}` : `Mesa ${index+1}`,
      hours: seconds === null ? null : seconds / 3600,
      grams: positive(meta.weight, MAX_GRAMS) ?? completeFilamentSum, printer: meta.printer_model_id || '', filaments };
  });
  if (!plates.length) {
    // A saved slicer project can include an empty slice_info.config, comments
    // or a header-only config even though it has valid printable geometry.
    const uncommented = xml.replace(/<!--[\s\S]*?-->/g, '').replace(/<\?xml[^?]*\?>/gi, '').trim();
    if (!uncommented || /^<config\b[^>]*\/\s*>$/i.test(uncommented) ||
        (/^<config\b[^>]*>[\s\S]*<\/config\s*>$/i.test(uncommented) && !/<plate\b(?![^>]*\/\s*>)/i.test(uncommented))) {
      throw new MissingSliceInfoError('O 3MF ainda não contém mesas fatiadas. Abra o projeto para calcular uma estimativa ou exporte o fatiamento.');
    }
    throw new Error('Metadados de mesas fatiadas inválidos. Exporte o arquivo novamente.');
  }
  if (plates.length > 100 || new Set(plates.map(p=>p.id)).size !== plates.length) throw new Error('Metadados de mesas fatiadas inválidos ou duplicados.');
  return plates;
}

const stripHtml = (value: string) => value
  .replace(/<!--[\s\S]*?-->/g, ' ')
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
  .replace(/<[^>]+>/g, ' ')
  .replace(/[ \t]+\n/g, '\n')
  .replace(/\n{3,}/g, '\n\n')
  .replace(/[ \t]{2,}/g, ' ')
  .trim();

export function parse3mfModelMetadata(xml: string): Project3mfMetadata {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Metadados XML inválidos.');
  const resourcesIdx = xml.search(/<resources\b/i);
  const head = (resourcesIdx >= 0 ? xml.slice(0, resourcesIdx) : xml).slice(0, 65_536);
  const map: Record<string, string> = {};
  for (const m of head.matchAll(/<metadata\b([^>]*)>([\s\S]*?)<\/metadata>/gi)) {
    const a = attrs(m[1]);
    const key = (a.name || a.key || '').trim().toLowerCase();
    if (key && !(key in map)) map[key] = decode(m[2]).trim();
  }
  const rawDescription = map.description || '';
  const description = stripHtml(rawDescription).slice(0, 1900);
  const origin = (map.origin || '').slice(0, 500);
  const designModelId = (map.designmodelid || '').trim().slice(0, 120);
  const originMatch = /https:\/\/makerworld\.com\/(?:[a-z]{2}\/)?models\/(\d+)/i.exec(origin);
  const makerWorldUrl = originMatch
    ? `https://makerworld.com/models/${originMatch[1]}`
    : /^\d+$/.test(designModelId)
      ? `https://makerworld.com/models/${designModelId}`
      : null;

  return {
    title: (map.title || '').slice(0, 200),
    designer: (map.designer || map.author || map.creator || '').slice(0, 200),
    license: (map.license || '').slice(0, 300),
    copyright: (map.copyright || '').slice(0, 300),
    description,
    origin,
    designModelId,
    makerWorldUrl,
    profileTitle: (map.profiletitle || '').slice(0, 200),
    application: (map.application || '').slice(0, 200),
  };
}

function crc32(bytes: Uint8Array) {
  let crc = -1; for (const b of bytes) { crc ^= b; for (let i=0;i<8;i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)); } return (crc ^ -1) >>> 0;
}

type ZipTargetSpec = { maxSize: number; optional?: boolean; allowEmpty?: boolean };

export function readZipEntries(bytes: Uint8Array, matchTarget: (name: string) => ZipTargetSpec | null, maxTotal = Infinity): Map<string, Uint8Array> {
  if(bytes.length<22 || bytes.length>MAX_FILE)throw new Error('Arquivo ZIP/3MF inválido.');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  for (; end >= Math.max(0,bytes.length-65557); end--) if (v.getUint32(end,true) === 0x06054b50) break;
  if (end < 0 || v.getUint32(end,true) !== 0x06054b50 || v.getUint16(end+4,true) || v.getUint16(end+6,true)) throw new Error('Arquivo ZIP/3MF inválido.');
  if (end+22+v.getUint16(end+20,true)!==bytes.length || v.getUint16(end+8,true)!==v.getUint16(end+10,true)) throw new Error('Diretório 3MF inválido.');
  const count=v.getUint16(end+10,true), centralSize=v.getUint32(end+12,true), centralStart=v.getUint32(end+16,true), centralEnd=centralStart+centralSize; let offset=centralStart;
  if (count > 4096 || !count || offset+centralSize > end) throw new Error('Estrutura 3MF não suportada.');
  const entries = new Map<string, Uint8Array>();
  let totalSize = 0;
  for (let i=0;i<count;i++) {
    if (offset+46>centralEnd || v.getUint32(offset,true)!==0x02014b50) throw new Error('Diretório 3MF inválido.');
    const flags=v.getUint16(offset+8,true), method=v.getUint16(offset+10,true), crc=v.getUint32(offset+16,true), compressed=v.getUint32(offset+20,true), size=v.getUint32(offset+24,true);
    const length=v.getUint16(offset+28,true), extra=v.getUint16(offset+30,true), comment=v.getUint16(offset+32,true), local=v.getUint32(offset+42,true);
    if (offset+46+length+extra+comment>centralEnd) throw new Error('Diretório 3MF truncado.');
    const name=decoder.decode(bytes.subarray(offset+46,offset+46+length)); offset+=46+length+extra+comment;
    const spec = matchTarget(name);
    if (!spec) continue;
    totalSize += size;
    if (totalSize > maxTotal) throw new Error('Arquivo 3MF excede o limite total de leitura segura.');
    if (entries.has(name) || flags & 1 || ![0,8].includes(method) || size>spec.maxSize || compressed>spec.maxSize || (!size && !spec.allowEmpty) || size>Math.max(1024,compressed*200)) {
      if (spec.optional) continue;
      throw new Error('Metadados 3MF excedem os limites de leitura segura.');
    }
    if (local+30>bytes.length || v.getUint32(local,true)!==0x04034b50) {
      if (spec.optional) continue;
      throw new Error('Entrada 3MF inválida.');
    }
    const start=local+30+v.getUint16(local+26,true)+v.getUint16(local+28,true);
    if (start+compressed>centralStart) {
      if (spec.optional) continue;
      throw new Error('Entrada 3MF truncada.');
    }
    const data=bytes.subarray(start,start+compressed);
    let extracted: Uint8Array;
    try {
      extracted=method===0 ? data : inflateSync(data,{out:new Uint8Array(size+1)});
    } catch (err) {
      if (spec.optional) continue;
      throw err;
    }
    if (extracted.length!==size || crc32(extracted)!==crc) {
      if (spec.optional) continue;
      throw new Error('Metadados 3MF corrompidos.');
    }
    entries.set(name, extracted);
  }
  return entries;
}

export class MissingSliceInfoError extends Error {}

// Read just slice_info.config. Bounded output prevents ZIP bombs, including forged sizes.
export function sliceInfoFromZip(bytes: Uint8Array): string {
  const entries = readZipEntries(bytes, name => name.toLowerCase() === 'metadata/slice_info.config' ? { maxSize: MAX_META, optional: false, allowEmpty: true } : null);
  const found = [...entries.values()][0];
  if (!found) throw new MissingSliceInfoError('Este 3MF não contém estimativas de fatiamento. No Bambu Studio, fatie e exporte o arquivo fatiado (.gcode.3mf).');
  return decoder.decode(found);
}

// Comments are estimates from the slicer, never measurements of consumed stock.
export function parseGcode(text: string): ImportedPlate {
  const comment = (pattern: string) => new RegExp('^;\\s*(?:'+pattern+')\\s*[:=]\\s*([^;\\r\\n]+)', 'im').exec(text)?.[1]?.trim();
  const numeric = (value: string | undefined, limit: number) => value !== undefined && /^\d+(?:\.\d+)?$/.test(value.trim()) ? positive(value, limit) : null;
  const duration = (value: string | undefined): number | null => {
    if (!value || !/^(?:\d+(?:\.\d+)?\s*[dhms]\s*)+$/i.test(value)) return null;
    const parts = [...value.toLowerCase().matchAll(/(\d+(?:\.\d+)?)\s*([dhms])/g)];
    if (new Set(parts.map(part => part[2])).size !== parts.length) return null;
    const hours = parts.reduce((sum, part) => sum + Number(part[1]) * ({d:24,h:1,m:1/60,s:1/3600}[part[2]] || 0), 0);
    return Number.isFinite(hours) && hours <= 1_000_000 ? hours : null;
  };
  // Bambu's total includes preparation; keep it in preference to model-only time.
  const totalTime = /;\s*total estimated time\s*[:=]\s*([^;\r\n]+)/i.exec(text)?.[1]?.trim();
  const modelTime = comment('model printing time|estimated printing time\\s*\\(normal mode\\)');
  const curaSeconds = numeric(comment('TIME'), 3_600_000_000);
  const hours = totalTime !== undefined ? duration(totalTime) : modelTime !== undefined ? duration(modelTime) : curaSeconds === null ? null : curaSeconds / 3600;
  const vectorText = comment('filament used\\s*\\[g\\]');
  const vector = vectorText === undefined ? [] : vectorText.split(',').map(value => numeric(value.trim(), MAX_GRAMS));
  if (vector.length > 30) throw new Error('O G-code excede 30 filamentos.');
  const types = comment('filament_type')?.split(/[;,]/).map(value => value.trim()) || [];
  const filaments = vector.length > 1 ? vector.map((grams, index) => ({slot:String(index+1), type:types[index] || '', color:'', grams})) : [];
  const vectorSum = vector.length && vector.every(value => value !== null) ? vector.reduce<number>((sum, value) => sum + (value ?? 0), 0) : null;
  if (vectorSum !== null && vectorSum > MAX_GRAMS) throw new Error('Peso total fora dos limites.');
  const totalWeight = comment('total filament (?:weight|used)\\s*\\[g\\]');
  const curaWeight = comment('filament weight');
  // Cura's generic label is accepted only when its grams unit is explicit.
  const curaGrams = curaWeight?.match(/^(\d+(?:\.\d+)?)\s*g$/i)?.[1];
  const grams = totalWeight !== undefined ? numeric(totalWeight, MAX_GRAMS) : vectorText !== undefined ? vectorSum : numeric(curaGrams, MAX_GRAMS);
  if (hours === null && grams === null) throw new Error('G-code sem tempo ou peso reconhecível. Preencha manualmente ou use o 3MF fatiado.');
  return {id:'1',name:'Impressão do G-code',hours,grams,printer:comment('printer_model') || '',filaments};
}

function parseGcodeBytes(bytes: Uint8Array) {
  return parseGcode(decoder.decode(bytes.subarray(0, MAX_META / 2)) + '\n' +
    decoder.decode(bytes.subarray(Math.max(MAX_META / 2, bytes.length - MAX_META / 2))));
}

function readSlicedPlates(bytes: Uint8Array): ImportedPlate[] {
  try {
    const plates = parseSliceInfo(sliceInfoFromZip(bytes));
    if (plates.some(plate => plate.grams !== null || plate.hours !== null)) return plates;
  } catch (issue) {
    if (!(issue instanceof MissingSliceInfoError)) throw issue;
  }
  const embedded = readZipEntries(bytes, name => /^metadata\/plate_\d{1,3}\.gcode$/i.test(name)
    ? { maxSize: MAX_FILE } : null, MAX_FILE);
  if (!embedded.size) throw new MissingSliceInfoError('O projeto não contém estimativas de fatiamento.');
  const plates = [...embedded].map(([name, data]) => {
    const id = String(Number(/plate_(\d+)/i.exec(name)![1]));
    return { ...parseGcodeBytes(data), id, name: `Mesa ${id}` };
  }).sort((a, b) => Number(a.id) - Number(b.id));
  if (plates.length > 100 || new Set(plates.map(plate => plate.id)).size !== plates.length) {
    throw new Error('Metadados de mesas fatiadas inválidos ou duplicados.');
  }
  return plates;
}

export async function importPrintFile(file: File): Promise<PrintImport> {
  if (!file.size || file.size>MAX_FILE || !/\.(3mf|gcode)$/i.test(file.name)) throw new Error('Use 3MF fatiado ou G-code de até 25 MiB.');
  const buffer=await file.arrayBuffer(), bytes=new Uint8Array(buffer);
  const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),b=>b.toString(16).padStart(2,'0')).join('');
  const format=/\.3mf$/i.test(file.name)?'3mf':'gcode';
  const plates=format==='3mf' ? readSlicedPlates(bytes) : [parseGcodeBytes(bytes)];
  return {filename:file.name.slice(0,200),sha256,format,plates};
}

const isPngBytes = (bytes: Uint8Array | undefined): bytes is Uint8Array => {
  if (!bytes || bytes.length < 8) return false;
  const magic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  return magic.every((byte, idx) => bytes[idx] === byte);
};

export type ProjectFilament = { slot: number; type: string; color: string };
export type ProjectAppearance = { filaments: ProjectFilament[]; previewPng?: Uint8Array; painted: boolean };

export function projectAppearanceEntry(path: string) {
  return /^(metadata\/project_settings\.config|metadata\/plate_\d+(?:_small)?\.png)$/i.test(path)
    ? { maxSize: MAX_META, optional: true } : null;
}

export function readProjectAppearance(entries: Map<string, Uint8Array>, painted: boolean): ProjectAppearance {
  const settings = [...entries].find(([name]) => name.toLowerCase() === 'metadata/project_settings.config')?.[1];
  let filaments: ProjectFilament[] = [];
  if (settings) {
    try {
      const config = JSON.parse(decoder.decode(settings));
      const colors: unknown[] = Array.isArray(config?.filament_colour) ? config.filament_colour : [];
      const types: unknown[] = Array.isArray(config?.filament_type) ? config.filament_type : [];
      filaments = Array.from({ length: Math.min(30, Math.max(colors.length, types.length)) }, (_, index) => {
        const color = colors[index], type = types[index];
        return {
          slot: index + 1,
          color: typeof color === 'string' && /^#[\da-f]{6}$/i.test(color) ? color : '',
          type: typeof type === 'string' ? type.slice(0, 40) : '',
        };
      }).filter(filament => filament.color || filament.type);
    } catch { /* Older project settings may use a different format. */ }
  }
  const previews = [...entries].filter(([name]) => /^metadata\/plate_\d+(?:_small)?\.png$/i.test(name));
  const previewPng = previews.find(([name, bytes]) => name.toLowerCase() === 'metadata/plate_1.png' && isPngBytes(bytes))?.[1]
    ?? previews.find(([, bytes]) => isPngBytes(bytes))?.[1];
  return { filaments, previewPng, painted };
}

export async function inspect3mfProject(file: File): Promise<Inspected3mfProject> {
  if (!file.size || file.size > MAX_FILE || !/\.(3mf|gcode)$/i.test(file.name)) {
    throw new Error('Use arquivo .3mf ou .gcode de até 25 MiB.');
  }
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)), b => b.toString(16).padStart(2, '0')).join('');
  const format = /\.3mf$/i.test(file.name) ? '3mf' : 'gcode';

  if (format === 'gcode') {
    const plate = parseGcode(
      decoder.decode(bytes.subarray(0, MAX_META / 2))
      + '\n'
      + decoder.decode(bytes.subarray(Math.max(MAX_META / 2, bytes.length - MAX_META / 2)))
    );
    return {
      filename: file.name.slice(0, 200),
      sha256,
      format,
      metadata: null,
      plates: [plate],
      sliced: true,
      previewPng: null,
      previewPlateId: null,
    };
  }

  const modelPath = '3d/3dmodel.model';
  let hasModelEntry = false;
  const entries = readZipEntries(bytes, (name) => {
    const lower = name.toLowerCase();
    if (lower === 'metadata/slice_info.config') return { maxSize: MAX_META, optional: true, allowEmpty: true };
    if (lower === '_rels/.rels') return { maxSize: MAX_META, optional: true };
    if (lower === modelPath) {
      hasModelEntry = true;
      return { maxSize: MAX_MODEL_XML, optional: true };
    }
    if (/^metadata\/plate_\d+(?:_small)?\.png$/i.test(name)) return { maxSize: MAX_META, optional: true };
    return null;
  });
  const getEntry = (path: string) => [...entries].find(([name]) => name.toLowerCase() === path)?.[1];
  const modelBytes = getEntry(modelPath);
  const modelXml = modelBytes ? decoder.decode(modelBytes) : '';
  const metadata = modelBytes ? parse3mfModelMetadata(modelXml) : null;
  const relationships = getEntry('_rels/.rels');
  const relationshipXml = relationships ? decoder.decode(relationships) : '';
  const linkedModel = !/<!DOCTYPE|<!ENTITY/i.test(relationshipXml) &&
    [...relationshipXml.matchAll(/<(?:\w+:)?Relationship\b([^>]*)>/gi)].some((match) => {
      const relationship = attrs(match[1]);
      return /\/3dmodel$/i.test(relationship.Type || '') && !relationship.TargetMode &&
        relationship.Target?.replace(/^\//, '').toLowerCase() === modelPath;
    });
  // A large model may exceed the metadata read limit. Keep it as an original
  // project when its package still identifies the model part.
  const hasProject = modelBytes ? /<(?:\w+:)?model\b/i.test(modelXml) : hasModelEntry && linkedModel;

  const sliceBytes = getEntry('metadata/slice_info.config');
  const sliceXml = sliceBytes ? decoder.decode(sliceBytes) : '';
  let plates: ImportedPlate[] = [];
  if (sliceBytes) {
    try { plates = parseSliceInfo(sliceXml); }
    catch (issue) {
      if (!(issue instanceof MissingSliceInfoError) || !hasProject) throw issue;
    }
  }
  const sliced = plates.length > 0;
  if (!sliced && !hasProject) {
    throw new Error('O arquivo não contém um modelo 3MF reconhecível nem estimativas de fatiamento.');
  }

  const firstPlateId = plates[0]?.id || '1';
  const pngCandidates = [
    `Metadata/plate_${firstPlateId}.png`,
    'Metadata/plate_1.png',
    'Metadata/plate_1_small.png',
  ];
  let previewPng: Uint8Array | null = null;
  let previewPlateId: string | null = null;

  for (const candidate of pngCandidates) {
    const foundKey = [...entries.keys()].find(k => k.toLowerCase() === candidate.toLowerCase());
    if (foundKey) {
      const candidateBytes = entries.get(foundKey);
      if (isPngBytes(candidateBytes)) {
        previewPng = candidateBytes;
        const idMatch = /plate_(\d+)/i.exec(foundKey);
        previewPlateId = idMatch?.[1] || firstPlateId;
        break;
      }
    }
  }
  if (!previewPng) {
    for (const [entryName, entryBytes] of entries) {
      if (/^metadata\/plate_(\d+)(?:_small)?\.png$/i.test(entryName) && isPngBytes(entryBytes)) {
        previewPng = entryBytes;
        const idMatch = /plate_(\d+)/i.exec(entryName);
        previewPlateId = idMatch?.[1] || firstPlateId;
        break;
      }
    }
  }

  return {
    filename: file.name.slice(0, 200),
    sha256,
    format,
    metadata,
    plates,
    sliced,
    previewPng,
    previewPlateId,
  };
}
