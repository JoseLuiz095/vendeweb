import type {PrintCosts} from '../modules/types';
import type {ImportedPlate} from '../modules/printImport';
import type {InventoryItem} from '../types';

export function spoolCostPerGram(priceReais:number,netGrams:number) {
 if(!Number.isFinite(priceReais)||priceReais<0||!Number.isFinite(netGrams)||netGrams<=0)throw new Error('Informe o preço do rolo e o peso líquido de filamento, sem a bobina.');
 return priceReais*100/netGrams;
}
export function inventoryCostPerGram(item:Pick<InventoryItem,'unit'|'averageUnitCost'>) {
 if(!Number.isFinite(item.averageUnitCost)||item.averageUnitCost<0)return null;
 return item.unit==='g'?item.averageUnitCost*100:item.unit==='kg'?item.averageUnitCost/10:null;
}
export function plateWarnings(plate:ImportedPlate) {
 const warnings:string[]=[];
 if(plate.grams===null)warnings.push('Peso não disponível.');
 if(plate.hours===null)warnings.push('Tempo não disponível.');
 if(plate.filaments.some(f=>f.grams===null))warnings.push('Há filamento sem peso individual.');
 const sum=plate.filaments.reduce((n,f)=>n+(f.grams??0),0);
 if(plate.grams!==null&&plate.filaments.length&&Math.abs(sum-plate.grams)>Math.max(.1,plate.grams*.01))warnings.push('O peso dos filamentos difere do total da mesa. Confira suportes, purga e perdas no fatiador.');
 return warnings;
}
export function missingQuoteInputs(costs:PrintCosts,known:Set<string>) {
 return [['grams','Peso da peça'],['hours','Tempo de impressão'],['cents_per_gram','Custo do filamento']].filter(([key])=>!known.has(key)||!Number.isFinite(costs[key as keyof PrintCosts])||(key==='grams'&&costs.grams<=0)).map(([,label])=>label);
}
