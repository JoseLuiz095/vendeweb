/** Average active printing watts, not power-supply rating or preheat peak.
 * Estimates use the model's documented/tested baseline and conservative thermal
 * scenarios (PLA bed ~55°C, PETG ~75°C, ABS/ASA ~100°C, TPU ~40°C).
 * Never label an interpolated value as a measurement.
 */
export type PowerMaterial = 'pla' | 'petg' | 'abs-asa' | 'tpu' | 'resin' | 'unknown';
export type PowerMode = 'auto' | 'manual';
export type PowerReference = { watts: number | null; kind: 'manufacturer' | 'measurement' | 'estimate' | 'unavailable'; note: string; source?: string };
type Matrix = Record<Exclude<PowerMaterial,'unknown'>, PowerReference>;
const bambu='https://wiki.bambulab.com/en/general/power-consumption';
const bambuTable='https://www.printsellertools.com/bambu-power-consumption/';
const prusa='https://www.prusa3d.com/product/original-prusa-mk4s-3d-printer/';
const core='https://www.prusa3d.com/product/prusa-core-one/';
const kobra='https://www.chip.de/test-kaufberatung/drucker-multifunktionsgeraete/anycubic-kobra-x-im-test_18ee22a3-893d-4c3b-8212-2d5287c37c07.html';
const k1='https://www.help3d.it/creality-k1-e-k1c-la-recensione-completa/';
const k1c='https://www.thephonograph.net/creality-k1c-review/';
const se='https://www.crealityus.com/blog/creality-power-consumption-and-engraving-projects-ender-3-v3-se-k2-plus-335.html';
const ke='https://ayamaker.com/impressoras/creality-ender3-v3-ke';
const v3='https://www.creality.com/products/ender-3-v3-3d-printer';
const o=(watts:number,source:string,note='Média publicada pelo fabricante'):PowerReference=>({watts,kind:'manufacturer',note,source});
const m=(watts:number,source:string,note:string):PowerReference=>({watts,kind:'measurement',note,source});
const e=(watts:number,source:string,note:string):PowerReference=>({watts,kind:'estimate',note,source});
const u=(note:string):PowerReference=>({watts:null,kind:'unavailable',note});
const fdm=(pla:PowerReference,petg:PowerReference,abs:PowerReference,tpu:PowerReference):Matrix=>({pla,petg,'abs-asa':abs,tpu,resin:u('Resina requer uma impressora MSLA/SLA; não há referência FDM.')});
const hot=(watts:number,source:string)=>e(watts,source,'Cenário térmico estimado para mesa mais quente; não há média específica publicada.');
const flex=(watts:number,source:string)=>e(watts,source,'Cenário estimado para TPU com mesa menos aquecida; ajuste pela medição.');
const absNotRecommended=u('ABS/ASA sem referência recomendada neste modelo aberto; confirme compatibilidade e informe potência medida.');
// For models with PLA and ABS benchmarks, PETG is interpolated (~44% of the
// thermal difference, rounded to 5 W); where only a baseline exists, use
// scenarios around +20% PETG, +50% ABS (when supported), and -10% TPU.
export const PRINTER_POWER: Record<string,Matrix> = {
  'bambu-a1':fdm(o(95,bambuTable),e(140,bambuTable,'Estimativa: 95 W com PLA e 200 W com ABS; interpolação térmica para PETG, sem medição oficial PETG.'),o(200,bambuTable,'Média oficial com ABS; ABS/ASA não recomendados na A1 aberta. ASA é referência aproximada.'),flex(85,bambu)),
  'bambu-a1-mini':fdm(o(80,bambuTable),o(75,bambuTable),absNotRecommended,flex(70,bambu)),
  'bambu-p1s':fdm(o(105,bambuTable),hot(120,bambuTable),o(140,bambuTable,'Média oficial ABS; ASA aproximado.'),flex(95,bambu)),
  'bambu-p1p':fdm(o(110,bambuTable),hot(135,bambuTable),o(170,bambuTable,'Média oficial ABS; confirme condições de impressão aberta, ASA aproximado.'),flex(100,bambu)),
  'bambu-x1c':fdm(o(105,bambuTable),hot(125,bambuTable),o(150,bambuTable,'Média oficial ABS; ASA aproximado.'),flex(95,bambu)),
  'bambu-h2d':fdm(o(197,bambuTable),o(150,bambuTable),e(300,bambuTable,'Cenário estimado entre referências PLA 197 W e PC 395 W; depende do aquecimento da câmara.'),flex(175,bambu)),
  'kobra-x':fdm(e(121,kobra,'Teste independente de 121 W sem material identificado; usado como base aproximada PLA.'),hot(145,kobra),e(180,kobra,'Cenário para ASA; confirme condições e compatibilidade do ABS na máquina aberta.'),flex(110,kobra)),
  'creality-k1':fdm(m(110,k1,'Teste independente de PLA/PETG a aproximadamente 21°C.'),m(110,k1,'Teste independente de PLA/PETG a aproximadamente 21°C.'),hot(165,k1),flex(100,k1)),
  'creality-k1c':fdm(e(200,k1c,'Centro da faixa de 150–250 W observada após aquecimento, sem material identificado.'),hot(220,k1c),hot(250,k1c),flex(180,k1c)),
  'creality-ender3':fdm(m(120,se,'Relato de teste independente PLA; arredondado.'),hot(145,se),absNotRecommended,flex(110,se)),
  'creality-ender3-v3':fdm(e(135,v3,'Estimativa por modelos próximos; potência média não publicada.'),hot(160,v3),hot(200,v3),flex(120,v3)),
  'creality-ender3-ke':fdm(e(120,ke,'Referência comparativa de consumo; não é medição do fabricante.'),hot(145,ke),hot(180,ke),flex(110,ke)),
  'prusa-mk4s':fdm(o(80,prusa),hot(100,prusa),o(120,prusa,'Média oficial ABS; fabricante indica gabinete para ABS/ASA, ASA aproximado.'),flex(70,prusa)),
  'prusa-core-one':fdm(e(90,core,'Referência oficial CORE One+ Gen 2; aproximação para CORE One original.'),hot(100,core),e(110,core,'Referência ABS CORE One+; aproximação para CORE One original/ASA.'),flex(80,core)),
  'msla-resin':{pla:u('MSLA imprime resina, não filamento.'),petg:u('MSLA imprime resina, não filamento.'),'abs-asa':u('MSLA imprime resina, não filamento.'),tpu:u('MSLA imprime resina, não filamento.'),resin:e(75,'https://www.elegoo.com/','Categoria genérica, hipótese de 75 W; informe medição e modelo exatos.')},
};

export function powerMaterialFor(label?:string|null):PowerMaterial {
  if(!label)return 'unknown';
  const s=label.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const matches:PowerMaterial[]=[];
  if(/petg|pet-g/.test(s))matches.push('petg');
  if(/\bpla\b/.test(s))matches.push('pla');
  if(/\b(abs|asa)\b/.test(s))matches.push('abs-asa');
  if(/\btpu\b|flexivel/.test(s))matches.push('tpu');
  if(/resin/.test(s))matches.push('resin');
  return matches.length===1?matches[0]:'unknown';
}
export const powerMaterialLabel:Record<PowerMaterial,string>={pla:'PLA',petg:'PETG','abs-asa':'ABS / ASA',tpu:'TPU',resin:'Resina',unknown:'Material não identificado'};
export function printerPowerReference(printerId:string,material:PowerMaterial):PowerReference {
  return material==='unknown'?u('Escolha o tipo de material para obter a média por combinação.'):PRINTER_POWER[printerId]?.[material]??u('Modelo sem referência; informe sua medição.');
}
export function legacyFavoritePowerMode(watts:number|undefined,baseline:number|undefined,reference:number|null):PowerMode {
  return watts!==undefined && watts!==baseline && watts!==reference?'manual':'auto';
}

export type SavedPrinterPower = { material: PowerMaterial; mode: PowerMode; watts: number };
/** A legacy saved wattage equal to the old model baseline is an automatic
 * reference. Non-baseline legacy values are retained for the saved material,
 * not copied to other materials. New favorites carry explicit provenance. */
export function resolvePrinterPower(input:{
  printerId:string; material:PowerMaterial; baseline:number; saved?:SavedPrinterPower;
  legacyWatts?:number; legacyMaterial?:PowerMaterial; sessionWatts?:number|null;
}):{watts:number; mode:PowerMode; reference:PowerReference} {
  const reference=printerPowerReference(input.printerId,input.material);
  const legacyReference=printerPowerReference(input.printerId,input.legacyMaterial??'unknown');
  const savedManual=input.saved?.mode==='manual' && input.saved.material===input.material ? input.saved.watts : undefined;
  const legacyManual=!input.saved && input.legacyMaterial===input.material && legacyFavoritePowerMode(input.legacyWatts,input.baseline,legacyReference.watts)==='manual'?input.legacyWatts:undefined;
  const manual=input.sessionWatts===null?undefined:input.sessionWatts??savedManual??legacyManual;
  return {watts:manual??reference.watts??input.baseline,mode:manual!==undefined?'manual':'auto',reference};
}
