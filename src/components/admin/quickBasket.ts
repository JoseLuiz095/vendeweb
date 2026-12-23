type Item = {
  id:string; name:string; trackStock?:boolean; stockQuantity?:number | null;
  stockReservedQuantity?:number | null; optionGroups?:readonly {active:boolean}[];
};
const clean = (text:string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ');
const numbers = ['zero','um','dois','tres','quatro','cinco','seis','sete','oito','nove','dez'];

export function readBasket(text:string, products:Item[]) {
  const items:Record<string,number> = {};
  for(const part of clean(text).replace(/\.$/,'').split(/[,;]| e (?=\d+ )/)){
    const match = part.trim().match(/^(\d{1,2}|[a-z]+) (.+)$/);
    if(!match) return null;
    const [,word,name] = match;
    const amount = Number(word) || numbers.indexOf(word==='uma'?'um':word==='duas'?'dois':word);
    const found = products.filter(p=>clean(p.name)===name);
    if(amount<1 || found.length!==1) return null;
    const id=found[0].id;
    items[id]=(items[id]||0)+amount;
  }
  return validateBasket(items, products) ? items : null;
}

export function validateBasket(items:Record<string,number>, products:Item[]) {
  return Object.keys(items).length>0 && Object.entries(items).every(([id,qty])=>{
    const p=products.find(item=>item.id===id);
    return !!p && Number.isInteger(qty) && qty>0 && qty<=99 &&
      !p.optionGroups?.some(group=>group.active) &&
      (!p.trackStock || qty<=Number(p.stockQuantity||0)-Number(p.stockReservedQuantity||0));
  });
}
