import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {zipSync,strToU8} from 'three/examples/jsm/libs/fflate.module.js';
registerHooks({resolve(s,c,n){if((s.startsWith('./')||s.startsWith('../'))&&!/\.[a-z0-9]+$/i.test(s)&&c.parentURL?.startsWith('file:')){const base=path.dirname(fileURLToPath(c.parentURL));for(const ext of ['.ts','.js']){const p=path.resolve(base,s+ext);if(existsSync(p))return {shortCircuit:true,url:pathToFileURL(p).href};}}return n(s,c);}});
const {convert3mfToStl,read3mfGeometry}=await import('../src/printing/convert3mf.ts');
const {inspectStl,computeStlMeshMetrics}=await import('../src/printing/stlInspection.ts');
const rel='<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/></Relationships>';
const model='<model unit="centimeter"><resources><object id="3"><components><component p:path="/3D/Objects/part.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 2 0 0"/></components></object></resources><build><item objectid="3" transform="1 0 0 0 1 0 0 0 1 3 0 0"/><item objectid="3" transform="1 0 0 0 1 0 0 0 1 5 0 0"/></build></model>';
const part='<model unit="centimeter"><resources><object id="1"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="2" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object></resources></model>';
function archive(overrides={}){const data={'_rels/.rels':rel,'3D/3dmodel.model':model,'3D/Objects/part.model':part,...overrides};const bytes=zipSync(Object.fromEntries(Object.entries(data).map(([k,v])=>[k,strToU8(v)])));return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);}
test('3MF multiparte preserva instâncias, unidades e transformações em STL',()=>{const r=convert3mfToStl(archive());assert.equal(r.triangles,2);assert.equal(r.objects,2);assert.equal(inspectStl(r.stl).triangles,2);const view=new DataView(r.stl);assert.equal(view.getFloat32(96,true),50);assert.equal(view.getFloat32(146,true),70);assert.deepEqual(computeStlMeshMetrics(r.stl).sizeRaw,[30,20,0]);});
test('3MF inválido, referências ausentes e entidades XML são rejeitados',()=>{assert.throws(()=>convert3mfToStl(archive({'3D/3dmodel.model':model.replace('part.model','absent.model')})),/Referência/);assert.throws(()=>convert3mfToStl(archive({'3D/3dmodel.model':'<!DOCTYPE model><model/>'})),/XML/);assert.throws(()=>convert3mfToStl(archive({'3D/Objects/part.model':part.replace('v3="2"','v3="99"')})),/vértice/);});
test('3MF real informado por ambiente local conserva o total de triângulos', {skip:!process.env.VENDEWEB_3MF_FIXTURE},()=>{const b=readFileSync(process.env.VENDEWEB_3MF_FIXTURE);const r=convert3mfToStl(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));assert.equal(r.triangles,1230088);assert.equal(r.objects,3);assert.equal(inspectStl(r.stl).triangles,1230088);});

test('modelos acima do limite da prévia ainda fornecem dimensões sem alocar STL', () => {
  const triangle = '<triangle v1="0" v2="1" v3="2"/>';
  const densePart = part.replace(triangle, Array.from({length: 2500}, (_, index) => triangle.replace('/>', ` p:test="${index}"/>`)).join(''));
  const item = '<item objectid="3"/>';
  const assembly = model.replace(/<build>.*<\/build>/, '<build>' + item.repeat(801) + '</build>');
  const geometry = archive({'3D/3dmodel.model': assembly, '3D/Objects/part.model': densePart});
  assert.throws(() => convert3mfToStl(geometry), /2 milhões de triângulos/);
  const result = read3mfGeometry(geometry, true);
  assert.equal(result.stl, undefined);
  assert.equal(result.triangles, 2_002_500);
  assert.deepEqual(result.metrics?.sizeRaw, [10, 20, 0]);
  assert.ok(result.metrics?.surfaceAreaRaw2 > 0);
});

test('3MF preserves the configured slots and reads paint independently of sliced weights', () => {
  const result = read3mfGeometry(archive({
    '3D/Objects/part.model': part.replace('v3="2"', 'v3="2" paint_color="1C"'),
    'Metadata/project_settings.config': JSON.stringify({
      filament_colour: ['#C52C18', '#FFFFFF', '#000000', '#D5B6A4'],
      filament_type: ['PLA', 'PLA', 'PLA', 'PLA'],
    }),
  }));
  assert.equal(result.appearance.painted, true);
  assert.deepEqual(result.appearance.filaments.map(item => [item.slot, item.type, item.color]), [
    [1, 'PLA', '#C52C18'], [2, 'PLA', '#FFFFFF'], [3, 'PLA', '#000000'], [4, 'PLA', '#D5B6A4'],
  ]);
  assert.equal(result.triangles, 2);
});
