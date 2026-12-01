import { inflateSync } from 'three/examples/jsm/libs/fflate.module.js';

export type ImportedFilament = { slot: string; type: string; color: string; grams: number | null };
export type ImportedPlate = { id: string; name: string; hours: number | null; grams: number | null; printer: string; filaments: ImportedFilament[] };
export type PrintImport = { filename: string; sha256: string; format: '3mf' | 'gcode'; plates: ImportedPlate[] };
const MAX_FILE = 25 * 1024 * 1024, MAX_META = 2 * 1024 * 1024, MAX_GRAMS = 1_000_000;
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
    if (filaments.reduce((sum, filament) => sum + (filament.grams ?? 0), 0) > MAX_GRAMS) throw new Error('Peso total fora dos limites.');
    const object = /<object\b([^>]*?)\/?\s*>/.exec(match[2]);
    const seconds = positive(meta.prediction, 3_600_000_000);
    return { id: meta.index || String(index + 1), name: object ? attrs(object[1]).name || `Mesa ${index+1}` : `Mesa ${index+1}`,
      hours: seconds === null ? null : seconds / 3600, grams: positive(meta.weight), printer: meta.printer_model_id || '', filaments };
  });
  if (!plates.length || plates.length > 100 || new Set(plates.map(p=>p.id)).size !== plates.length) throw new Error('Não foi possível identificar as mesas fatiadas. Exporte o arquivo depois de fatiar.');
  return plates;
}

function crc32(bytes: Uint8Array) {
  let crc = -1; for (const b of bytes) { crc ^= b; for (let i=0;i<8;i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)); } return (crc ^ -1) >>> 0;
}

// Read just slice_info.config. Bounded output prevents ZIP bombs, including forged sizes.
export function sliceInfoFromZip(bytes: Uint8Array): string {
  if(bytes.length<22 || bytes.length>MAX_FILE)throw new Error('Arquivo ZIP/3MF inválido.');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  for (; end >= Math.max(0,bytes.length-65557); end--) if (v.getUint32(end,true) === 0x06054b50) break;
  if (end < 0 || v.getUint32(end,true) !== 0x06054b50 || v.getUint16(end+4,true) || v.getUint16(end+6,true)) throw new Error('Arquivo ZIP/3MF inválido.');
  if (end+22+v.getUint16(end+20,true)!==bytes.length || v.getUint16(end+8,true)!==v.getUint16(end+10,true)) throw new Error('Diretório 3MF inválido.');
  const count=v.getUint16(end+10,true), centralSize=v.getUint32(end+12,true), centralStart=v.getUint32(end+16,true), centralEnd=centralStart+centralSize; let offset=centralStart;
  if (count > 4096 || !count || offset+centralSize > end) throw new Error('Estrutura 3MF não suportada.');
  let found: Uint8Array | undefined;
  for (let i=0;i<count;i++) {
    if (offset+46>centralEnd || v.getUint32(offset,true)!==0x02014b50) throw new Error('Diretório 3MF inválido.');
    const flags=v.getUint16(offset+8,true), method=v.getUint16(offset+10,true), crc=v.getUint32(offset+16,true), compressed=v.getUint32(offset+20,true), size=v.getUint32(offset+24,true);
    const length=v.getUint16(offset+28,true), extra=v.getUint16(offset+30,true), comment=v.getUint16(offset+32,true), local=v.getUint32(offset+42,true);
    if (offset+46+length+extra+comment>centralEnd) throw new Error('Diretório 3MF truncado.');
    const name=decoder.decode(bytes.subarray(offset+46,offset+46+length)); offset+=46+length+extra+comment;
    if (name !== 'Metadata/slice_info.config') continue;
    if (found || flags & 1 || ![0,8].includes(method) || size>MAX_META || compressed>MAX_META || !size || size>Math.max(1024,compressed*200)) throw new Error('Metadados 3MF excedem os limites de leitura segura.');
    if (local+30>bytes.length || v.getUint32(local,true)!==0x04034b50) throw new Error('Entrada 3MF inválida.');
    const start=local+30+v.getUint16(local+26,true)+v.getUint16(local+28,true);
    if (start+compressed>centralStart) throw new Error('Entrada 3MF truncada.');
    const data=bytes.subarray(start,start+compressed);
    found=method===0 ? data : inflateSync(data,{out:new Uint8Array(size+1)});
    if (found.length!==size || crc32(found)!==crc) throw new Error('Metadados 3MF corrompidos.');
  }
  if (!found) throw new Error('Este 3MF não contém estimativas de fatiamento. No Bambu Studio, fatie e exporte o arquivo fatiado (.gcode.3mf).');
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

export async function importPrintFile(file: File): Promise<PrintImport> {
  if (!file.size || file.size>MAX_FILE || !/\.(3mf|gcode)$/i.test(file.name)) throw new Error('Use 3MF fatiado ou G-code de até 25 MiB.');
  const buffer=await file.arrayBuffer(), bytes=new Uint8Array(buffer);
  const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),b=>b.toString(16).padStart(2,'0')).join('');
  const format=/\.3mf$/i.test(file.name)?'3mf':'gcode';
  const plates=format==='3mf' ? parseSliceInfo(sliceInfoFromZip(bytes)) : [parseGcode(decoder.decode(bytes.subarray(0,MAX_META/2))+'\n'+decoder.decode(bytes.subarray(Math.max(MAX_META/2,bytes.length-MAX_META/2))))];
  return {filename:file.name.slice(0,200),sha256,format,plates};
}
