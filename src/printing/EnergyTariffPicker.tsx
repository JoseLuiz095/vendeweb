import { useEffect, useMemo, useState } from 'react';

type Tariff = [number, string];
type Dataset = { date: string; providers: {name: string; B1?: Tariff; B3?: Tariff}[]; cities: [string,string,...number[]][] };
const normalized = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export default function EnergyTariffPicker({city, state, onApply}: {city?: string; state?: string; onApply: (rate: number, source: string) => void}) {
  const [data,setData] = useState<Dataset>();
  const [query,setQuery] = useState(city ? `${city} - ${state || ''}` : '');
  const [cityIndex,setCityIndex] = useState<number>();
  const [provider,setProvider] = useState('');
  const [group,setGroup] = useState<'B1'|'B3'>('B1');
  useEffect(() => { let live=true; void import('./energyTariffs.json').then(m => { if(live) setData(m.default as unknown as Dataset); }); return () => {live=false;}; }, []);
  useEffect(() => {
    if (!data || !city || !state) return;
    const idx=data.cities.findIndex(c=>normalized(c[0])===normalized(city)&&normalized(c[1])===normalized(state));
    if(idx>=0){ setCityIndex(idx); if(data.cities[idx].length===3)setProvider(String(data.cities[idx][2]));}
  },[data,city,state]);
  const matches=useMemo(()=>data?.cities.map((c,i)=>({c,i})).filter(({c})=>normalized(c[0]+' - '+c[1]).includes(normalized(query))).slice(0,60)||[],[data,query]);
  const selected=cityIndex===undefined?undefined:data?.cities[cityIndex];
  const distributor=provider===''?undefined:data?.providers[Number(provider)];
  const tariff=distributor?.[group];
  const expired=tariff && tariff[1]<new Date().toISOString().slice(0,10);
  return <div className="p3-energy-picker">
    <label>Município / UF<input value={query} placeholder="Ex.: Linhares" onChange={e=>{setQuery(e.target.value);setCityIndex(undefined);setProvider('');}} /></label>
    {cityIndex===undefined && <select aria-label="Município da tarifa" value="" onChange={e=>{const i=Number(e.target.value); if(!data||e.target.value==='')return;setCityIndex(i);setQuery(data.cities[i][0]+' - '+data.cities[i][1]);setProvider(data.cities[i].length===3?String(data.cities[i][2]):'');}}>
      <option value="">{data?(matches.length?'Escolha o município':'Sem resultado — informe a tarifa da conta'):'Carregando referências…'}</option>
      {matches.map(({c,i})=><option key={i} value={i}>{c[0]} - {c[1]}</option>)}
    </select>}
    {selected && <>
      <label>Distribuidora<select value={provider} onChange={e=>setProvider(e.target.value)}><option value="">Selecione sua distribuidora</option>{selected.slice(2).map(n=><option key={n} value={n}>{data?.providers[Number(n)]?.name}</option>)}</select></label>
      <label>Categoria<select value={group} onChange={e=>setGroup(e.target.value as 'B1'|'B3')}><option value="B1">Residencial (B1)</option><option value="B3">Comercial / demais classes (B3)</option></select></label>
      {tariff?<><small>R$ {tariff[0].toLocaleString('pt-BR',{maximumFractionDigits:5})}/kWh · até {tariff[1].split('-').reverse().join('/')}{expired?' · referência vencida, consulte a conta':''}</small><button className="button" type="button" disabled={Boolean(expired)} onClick={()=>onApply(Math.round(tariff[0]*100000)/1000,`ANEEL · ${distributor?.name} ${group}`)}>Usar tarifa de referência</button></>:<small>Tarifa não localizada para esta categoria. Informe o valor da sua conta.</small>}
    </>}
    <small>Base ANEEL de 13/12/2026. TUSD + TE, sem tributos, bandeiras e iluminação pública. Compare com a conta. <a href="https://dadosabertos.aneel.gov.br/pt_BR/dataset/tarifas-distribuidoras-energia-eletrica" target="_blank" rel="noreferrer">Fonte oficial</a>.</small>
  </div>;
}
