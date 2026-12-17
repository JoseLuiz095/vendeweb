import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { zipSync, strToU8 } from 'three/examples/jsm/libs/fflate.module.js';
const compile=async(file)=>{const source=readFileSync(file,'utf8').replace("'three/examples/jsm/libs/fflate.module.js'",JSON.stringify(new URL('../node_modules/three/examples/jsm/libs/fflate.module.js',import.meta.url).href));return import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText).toString('base64'));};
const parser=await compile('src/modules/printImport.ts');
const {calculatePrintPrice,printProfit,defaultPrintCosts}=await compile('src/modules/calculator.ts');
test('3MF counts all four filament slots when plate weight is absent', () => {
  const [plate] = parser.parseSliceInfo('<config><plate><metadata key="prediction" value="24480"/><filament id="1" used_g="22"/><filament id="2" used_g="46"/><filament id="3" used_g="4"/><filament id="4" used_g="10"/></plate></config>');
  assert.equal(plate.grams, 82);
  assert.equal(plate.hours, 6.8);
  assert.equal(parser.parseSliceInfo('<plate><filament used_g="22"/><filament/></plate>')[0].grams, null);
});
test('3MF reads embedded plate G-code when the slice summary is missing', async () => {
  const plate = '; total estimated time = 6h 48m\n; filament used [g] = 22,46,4,10\n; filament_type = PLA;PLA;PLA;PLA';
  const bytes = zipSync({'Metadata/plate_2.gcode': strToU8(plate), 'Metadata/plate_1.gcode': strToU8('; TIME:120\n; filament used [g] = 7')});
  const result = await parser.importPrintFile(new File([bytes], 'santa-fixture.3mf'));
  assert.deepEqual(result.plates.map(({id, grams, hours}) => [id, grams, hours]), [['1',7,120/3600],['2',82,6.8]]);
});
const xml='<config><plate><metadata key="index" value="1"/><metadata key="prediction" value="7200"/><metadata key="weight" value="30"/><metadata key="printer_model_id" value="A1"/><object name="Peça &amp; suporte"/><filament id="1" type="PLA" color="#FFFFFF" used_g="20"/><filament id="2" type="PETG" color="#112233" used_g="10"/></plate><plate><metadata key="index" value="2"/><metadata key="prediction" value="1800"/></plate></config>';
test('sliced 3MF preserves separate plates, material colors and estimates',async()=>{
  const bytes=zipSync({'Metadata/slice_info.config':strToU8(xml),'Metadata/plate_1.gcode':strToU8('M112 DO NOT EXECUTE')});
  const result=await parser.importPrintFile(new File([bytes],'sample.gcode.3mf'));
  assert.equal(result.plates.length,2);assert.equal(result.plates[0].hours,2);assert.equal(result.plates[0].filaments[1].grams,10);assert.equal(result.plates[0].name,'Peça & suporte');assert.equal(result.plates[1].grams,null);assert.match(result.sha256,/^[a-f0-9]{64}$/);
  assert.equal((await parser.importPrintFile(new File([bytes],'renamed.3mf'))).sha256,result.sha256);
});
test('unfatiated 3MF, malformed zip, XML entities and unsafe metadata fail explicitly',async()=>{
  await assert.rejects(()=>parser.importPrintFile(new File([zipSync({'3D/model.model':strToU8('model')})],'project.3mf')),/fatiamento/);
  assert.throws(()=>parser.sliceInfoFromZip(new Uint8Array(50)));
  assert.throws(()=>parser.parseSliceInfo('<!DOCTYPE config><plate></plate>'),/XML/);
  assert.throws(()=>parser.parseSliceInfo('<plate index="1"></plate><plate index="1"></plate>'));
  const bomb=zipSync({'Metadata/slice_info.config':new Uint8Array(3*1024*1024)});
  assert.throws(()=>parser.sliceInfoFromZip(bomb),/limites/);
});
test('G-code metadata accepts Bambu/Orca forms and never treats absent weight as real zero',()=>{
  const plate=parser.parseGcode('; model printing time: 1h 30m 0s; total estimated time\n; total filament weight [g] : 24.50\n; printer_model = Bambu Lab A1\nM104 S200');
  assert.equal(plate.hours,1.5);assert.equal(plate.grams,24.5);assert.equal(plate.printer,'Bambu Lab A1');
  assert.equal(parser.parseGcode('; estimated printing time (normal mode) = 2m').grams,null);
  assert.throws(()=>parser.parseGcode('G1 X20 Y30'));
});
test('legacy costs remain compatible; expanded calculation includes costs and excludes fees from profit',()=>{
  assert.equal(calculatePrintPrice(defaultPrintCosts).baseCents,1280);assert.equal(calculatePrintPrice(defaultPrintCosts).suggestedCents,1829);
  const costs={grams:100,cents_per_gram:10,watts:100,energy_cents_kwh:100,hours:2,machine_cents_hour:200,labor_cents:300,finishing_cents:100,loss_bps:1000,packaging_cents:200,other_cents:100,fixed_fee_cents:50,payment_fee_bps:500,tax_bps:500,margin_bps:3000};
  assert.equal(calculatePrintPrice(costs).baseCents,2312);assert.equal(calculatePrintPrice(costs).suggestedCents,3853);
  assert.equal(printProfit(costs,5000).profitCents,2188);assert.equal(printProfit(costs,1000).profitCents,-1412);
  assert.throws(()=>calculatePrintPrice({...costs,margin_bps:9000}));assert.throws(()=>calculatePrintPrice({...costs,loss_bps:10001}));assert.throws(()=>calculatePrintPrice({...costs,grams:NaN}));
});
test('G-code rejects partial, negative, non-finite and excessive metadata without inventing zero',()=>{
  for (const value of ['-1h','bad 1h','1h junk','1h 2h','NaN','Infinity','1e99h','1000001h']) {
    const plate=parser.parseGcode(`; model printing time: ${value}\n; filament used [g] = 5`);
    assert.equal(plate.hours,null,value);assert.equal(plate.grams,5);
  }
  for (const value of ['-4','NaN','Infinity','0x20','1e99','1000001','4,','4, -2']) {
    const plate=parser.parseGcode(`; model printing time: 1h\n; filament used [g] = ${value}`);
    assert.equal(plate.grams,null,value);
  }
  assert.throws(()=>parser.parseGcode('; model printing time: -1h\n; filament used [g] = -2'),/sem tempo ou peso/);
  assert.throws(()=>parser.parseGcode('; filament used [g] = 600000,600000'),/Peso total/);
  assert.equal(parser.parseGcode('; model printing time: 0s').hours,0);
});
test('G-code preserves multiple filament slots, total weight and total preparation time',()=>{
  const plate=parser.parseGcode('; model printing time: 1h; total estimated time: 1h 20m\n; filament used [g] = 10, 20\n; total filament used [g] = 35\n; filament_type = PLA,PETG');
  assert.equal(plate.hours,1+20/60);assert.equal(plate.grams,35);
  assert.deepEqual(plate.filaments.map(f=>[f.slot,f.type,f.grams]),[['1','PLA',10],['2','PETG',20]]);
  assert.equal(parser.parseGcode('; filament used [g] = 10,20').grams,30);
  const unknown=parser.parseGcode('; TIME:60\n; filament used [g] = 10,unknown');
  assert.equal(unknown.grams,null);assert.equal(unknown.filaments[1].grams,null);
});
test('Cura seconds and explicit gram weights are supported; length is never guessed as mass',()=>{
  const plate=parser.parseGcode(';TIME:3600\n;Filament weight = 12.3 g\n;Filament used: 4.9m');
  assert.equal(plate.hours,1);assert.equal(plate.grams,12.3);
  assert.equal(parser.parseGcode(';TIME:60\n;Filament weight = 12.3').grams,null);
  assert.equal(parser.parseGcode(';TIME:60\n;Filament used: 4.9m').grams,null);
  assert.throws(()=>parser.parseGcode(';TIME:-3600\n;Filament weight = -1 g'));
});
test('3MF preserves total plate weight even when material detail omits purge or other grams',()=>{
  const [plate]=parser.parseSliceInfo('<plate index="1" prediction="60" weight="35"><filament id="1" used_g="10"/><filament id="2" used_g="20"/></plate>');
  assert.equal(plate.grams,35);assert.equal(plate.filaments.reduce((sum,f)=>sum+f.grams,0),30);
  assert.throws(()=>parser.parseSliceInfo('<plate index="1"><filament used_g="600000"/><filament used_g="600000"/></plate>'),/Peso total/);
});
function mutateZip(bytes, mutate) {
  const copy=bytes.slice(), view=new DataView(copy.buffer,copy.byteOffset,copy.byteLength);
  const end=copy.length-22, central=view.getUint32(end+16,true);
  mutate(view,central,end);return copy;
}
test('ZIP rejects CRC corruption, truncated directories and encrypted metadata',()=>{
  const bytes=zipSync({'Metadata/slice_info.config':strToU8(xml)});
  assert.throws(()=>parser.sliceInfoFromZip(mutateZip(bytes,(v,c)=>v.setUint32(c+16,0,true))),/corrompidos/);
  assert.throws(()=>parser.sliceInfoFromZip(mutateZip(bytes,(v,c,e)=>v.setUint32(e+12,12,true))),/Diretório/);
  assert.throws(()=>parser.sliceInfoFromZip(mutateZip(bytes,(v,c)=>v.setUint16(c+8,1,true))),/limites/);
  assert.throws(()=>parser.sliceInfoFromZip(bytes.subarray(0,bytes.length-5)));
});
test('ZIP detects forged smaller expanded size even with a matching prefix CRC',()=>{
  const original=strToU8(xml), prefix=original.subarray(0,100);
  const bytes=zipSync({'Metadata/slice_info.config':original});
  const prefixZip=zipSync({'Metadata/slice_info.config':prefix}), prefixView=new DataView(prefixZip.buffer);
  const prefixCentral=prefixView.getUint32(prefixZip.length-22+16,true), prefixCrc=prefixView.getUint32(prefixCentral+16,true);
  const forged=mutateZip(bytes,(v,c)=>{v.setUint32(c+24,prefix.length,true);v.setUint32(c+16,prefixCrc,true);});
  assert.throws(()=>parser.sliceInfoFromZip(forged),/corrompidos|offset|bounds/i);
  assert.equal(parser.sliceInfoFromZip(bytes),xml);
});
