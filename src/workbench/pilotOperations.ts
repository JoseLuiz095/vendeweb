import type { Order, InventoryItem, InventoryMovement, ProductRecipe, ProductRecipeItem } from '../types';
import type { RentalReservation } from '../modules/types';
import type { PrintJob } from '../modules/printing3d';
import type { TrainingSession } from '../services/fitnessFollowupApi';

export function dayKey(value: Date | string, timezone?: string): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: timezone }).formatToParts(date);
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-');
}
export function addDays(key: string, count: number): string {
  const date = new Date(key + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}
export function productionQueue(orders: Order[], end: string, timezone?: string) {
  const relevant = orders.filter(o => ['received','confirmed','preparing'].includes(o.status) && dayKey(o.scheduledFor || o.desiredDate || o.createdAt, timezone) <= end);
  const rows = new Map<string, { productId?:string; name:string; details:string; quantity:number; pending:number; restock:number; variable:boolean }>();
  let missing = 0;
  for (const order of relevant) {
    if (!order.items?.length) { missing++; continue; }
    for (const item of order.items) {
      if (!Number.isFinite(item.quantity) || item.quantity <= 0) { missing++; continue; }
      const details = [item.variantName, item.partyPackageWeightGrams ? item.partyPackageWeightGrams + ' g' : '', ...(item.options||[]).map(o => o.groupName + ': ' + o.optionName + ' ×' + o.quantity)].filter(Boolean).join(' · ');
      const key = JSON.stringify([item.productId || item.productName, details]);
      const row = rows.get(key) || {productId:item.productId,name:item.productName,details,quantity:0,pending:0,restock:0,variable:Boolean(details)};
      if (order.status === 'received') row.pending += item.quantity;
      else { row.quantity += item.quantity; if (order.inventoryStatus === 'awaiting_restock') row.restock += item.quantity; }
      rows.set(key,row);
    }
  }
  const confirmedOrderIds = relevant.filter(order => order.status !== 'received').map(order => order.id).sort();
  return {rows:[...rows.values()].sort((a,b)=>b.restock-a.restock||b.quantity-a.quantity||a.name.localeCompare(b.name)), missing, orderCount:relevant.length, confirmedOrderIds};
}

export function recordedRecipeConsumption(movements: InventoryMovement[]) {
  const byIngredient = new Map<string, number>();
  for (const movement of movements) {
    if (movement.sourceType !== 'order_recipe') continue;
    byIngredient.set(movement.inventoryItemId, (byIngredient.get(movement.inventoryItemId) || 0) - movement.quantityDelta);
  }
  return byIngredient;
}
export function ingredientForecast(
  rows: ReturnType<typeof productionQueue>['rows'],
  recipes: ProductRecipe[],
  lines: ProductRecipeItem[],
  items: InventoryItem[],
  wholeBatches = false,
) {
  const totals = new Map<string,{item:InventoryItem; quantity:number}>();
  const batches: { productId: string; name: string; demand: number; count: number; yieldQuantity: number; surplus: number }[] = [];
  const unresolvedRows: typeof rows = [];
  for (const row of rows) {
    if (!row.quantity) continue;
    const recipe = recipes.find(r=>r.active && r.productId===row.productId);
    const recipeLines = lines.filter(l=>l.recipeId===recipe?.id);
    // Options, variable weights and non-unit yields need manual conversion.
    if (!recipe || row.variable || !Number.isFinite(recipe.yieldQuantity) || recipe.yieldUnit!=='un' || recipe.yieldQuantity<=0 || !recipeLines.length) {
      unresolvedRows.push(row);
      continue;
    }
    const batchCount = Math.ceil(row.quantity / recipe.yieldQuantity);
    const plannedQuantity = wholeBatches ? batchCount * recipe.yieldQuantity : row.quantity;
    if (wholeBatches && (![row.quantity, recipe.yieldQuantity, plannedQuantity].every(Number.isSafeInteger) || row.quantity <= 0)) {
      unresolvedRows.push(row);
      continue;
    }
    const converted = recipeLines.map(line=>{
      const item=items.find(i=>i.id===line.inventoryItemId && i.active);
      const factors:Record<string,number>={'g:kg':0.001,'kg:g':1000,'ml:l':0.001,'l:ml':1000};
      const factor=item && (line.unit===item.unit?1:factors[line.unit+':'+item.unit]);
      const quantity=line.quantity*(1+line.wastePercent/100)*plannedQuantity/recipe.yieldQuantity*Number(factor);
      return {item,quantity};
    });
    if (converted.some(x=>!x.item || !Number.isFinite(x.quantity)||x.quantity<=0)) {
      unresolvedRows.push(row);
      continue;
    }
    if (wholeBatches) {
      batches.push({
        productId: recipe.productId,
        name: row.name,
        demand: row.quantity,
        count: batchCount,
        yieldQuantity: recipe.yieldQuantity,
        surplus: plannedQuantity - row.quantity,
      });
    }
    for(const x of converted){const item=x.item!;const t=totals.get(item.id)||{item,quantity:0};t.quantity+=x.quantity;totals.set(item.id,t);}
  }
  return {rows:[...totals.values()].sort((a,b)=>a.item.name.localeCompare(b.item.name)),unresolved:unresolvedRows.length,unresolvedRows,batches};
}
export function rentalDayRows(rows: RentalReservation[], day: string, now=Date.now()){
  const start=Date.parse(day+'T00:00:00');
  const end=Date.parse(addDays(day,1)+'T00:00:00');
  return rows.filter(r=>{
    if(r.status==='cancelled'&&!r.checked_out_at)return false;
    const a=Date.parse(r.checked_out_at||r.starts_at);
    const b=r.returned_at?Date.parse(r.returned_at):Math.max(Date.parse(r.ends_at),r.checked_out_at?now:0);
    return a<end&&b>start;
  }).sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at));
}
export type RentalLogistics = {order_id:string;responsible:string;address:string;delivery_at:string|null;collection_at:string|null;notes:string};
export function logisticsWarnings(reservations: RentalReservation[], logistics: RentalLogistics[]) {
  const byOrder=new Map(logistics.map(l=>[l.order_id,l]));
  const rows=reservations.filter(r=>r.order_id&&!r.returned_at&&(r.status==='reserved'||r.status==='requested'||Boolean(r.checked_out_at))).map(r=>{
    const l=byOrder.get(r.order_id!);
    return {r,start:Math.min(Date.parse(r.starts_at),l?.delivery_at?Date.parse(l.delivery_at):Infinity),end:Math.max(Date.parse(r.ends_at),l?.collection_at?Date.parse(l.collection_at):0),l};
  });
  const warnings: {a:string;b:string;offer:string}[]=[];
  for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
    const a=rows[i],b=rows[j];
    if(a.r.offer_id===b.r.offer_id&&a.r.order_id!==b.r.order_id&&(a.l||b.l)&&a.start<b.end&&b.start<a.end)warnings.push({a:a.r.id,b:b.r.id,offer:a.r.offer_id});
  }
  return warnings;
}
export function printingQueue(jobs:PrintJob[], hoursPerDay:number, machines:number){
  const active=jobs.filter(j=>j.status==='waiting'||j.status==='printing');
  const durations=active.map(j=>j.plan.hours*(j.plan.time_basis==='piece'?j.quantity:1));
  const missing=durations.filter(h=>!Number.isFinite(h)||h<=0).length;
  const hours=durations.filter(h=>Number.isFinite(h)&&h>0).reduce((sum,h)=>sum+h,0);
  const capacity=hoursPerDay*machines;
  return {hours,missing,count:active.length,pieces:active.reduce((sum,j)=>sum+j.quantity,0),days:capacity>0&&Number.isFinite(capacity)?Math.ceil(hours/capacity):null};
}
export function summarizeTraining(sessions:TrainingSession[], days:number, now=Date.now()){
  const completed=sessions.filter(s=>s.status==='completed'&&s.completed_at&&Number.isFinite(Date.parse(s.completed_at))).sort((a,b)=>Date.parse(b.completed_at!)-Date.parse(a.completed_at!));
  const latest=completed[0]?.completed_at||null;
  return {latest,needsContact:!latest||now-Date.parse(latest)>=days*86400000,needsReview:completed.filter(s=>!s.reviewed_at).length,requests:completed.filter(s=>!s.reviewed_at&&s.results.some(r=>r.perception==='guidance')).length};
}

export function productionPurchaseOrders(orders: Order[], from: string, through: string, timezone?: string, includeOverdue = false) {
  const unique = new Map(orders.map(order => [order.id, order]));
  return [...unique.values()].filter(order => {
    const date = dayKey(order.scheduledFor || order.desiredDate || order.createdAt, timezone);
    return (order.status === 'confirmed' || order.status === 'preparing') && Boolean(date) && (includeOverdue || date >= from) && date <= through;
  });
}

export function productionPurchaseRows(forecast: ReturnType<typeof ingredientForecast>, movements: InventoryMovement[]) {
  const consumed = recordedRecipeConsumption(movements);
  return forecast.rows.map(({ item, quantity }) => {
    const remaining = Math.max(0, quantity - Math.max(0, consumed.get(item.id) ?? 0));
    const stockUsed = Math.min(remaining, Math.max(0, item.currentQuantity));
    return { item, quantity, remaining, stockUsed, shortage: remaining - stockUsed };
  });
}
