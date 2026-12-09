import { useEffect, useState } from 'react';
import { restFetch } from '../lib/supabaseRest';
import type { BusinessSegment } from '../segments/businessSegments';
export type SegmentPrice = { segment: BusinessSegment; essential_cents:number; starter_cents:number; professional_cents:number };
export const listSegmentPrices=()=>restFetch<SegmentPrice[]>('food_segment_plan_prices?select=*&order=segment');
export async function saveSegmentPrice(row:SegmentPrice){
  const {segment,...body}=row;
  const saved=await restFetch<SegmentPrice[]>('food_segment_plan_prices?segment=eq.'+encodeURIComponent(segment),{method:'PATCH',body,prefer:'return=representation'});
  if(saved?.length!==1)throw new Error('Preço não atualizado. Verifique a permissão do Admin Master.');
}
export function segmentPrice(rows:SegmentPrice[],segment:BusinessSegment|undefined,code:string,fallback:number){
 const row=rows.find(r=>r.segment===segment);
 const cents=code==='ESSENTIAL'?row?.essential_cents:code==='STARTER'?row?.starter_cents:code==='PROFESSIONAL'?row?.professional_cents:undefined;
 return cents==null?fallback:cents/100;
}
export function useSegmentPrices() {
  const [rows, setRows] = useState<SegmentPrice[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    listSegmentPrices()
      .then(result => { if (active) setRows(result); })
      .catch(() => { if (active) setError('Tabela por ramo indisponível. Consulte os valores atuais.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return { rows, error, loading, setRows };
}
