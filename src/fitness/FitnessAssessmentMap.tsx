import { useId } from 'react';
import './fitness-premium.css';

const regions=[
 {name:'Tórax',x:52,y:62},{name:'Braço D',x:24,y:88},{name:'Braço E',x:76,y:88},
 {name:'Cintura',x:50,y:105},{name:'Abdômen',x:50,y:128},{name:'Quadril',x:50,y:151},
 {name:'Coxa D',x:39,y:187},{name:'Coxa E',x:61,y:187},{name:'Panturrilha',x:61,y:230}
] as const;
export function FitnessAssessmentMap({measurements,onSelect}:{measurements:readonly {name:string;unit:string;value:string}[];onSelect:(name:string)=>void}){
 const id=useId();
 const find=(name:string)=>measurements.find(m=>m.name.trim().toLocaleLowerCase('pt-BR')===name.toLocaleLowerCase('pt-BR'));
 return <section className="fp-body-map" aria-labelledby={id}><div><h3 id={id}>Mapa visual de medidas</h3><p>Selecione uma região para editar sua medida. A silhueta é um atalho, não um diagnóstico.</p><div className="fp-body-illustration"><svg viewBox="0 0 100 260" aria-hidden="true"><circle cx="50" cy="20" r="15"/><path d="M37 40 Q50 36 63 40 L72 77 64 115 70 145 62 175 60 242 51 250 42 242 39 175 30 145 36 115 28 77Z"/><path d="M30 49 L16 101 13 144 M70 49 L84 101 87 144" fill="none" strokeWidth="13" strokeLinecap="round"/><path d="M34 104H66M31 144H69" className="fp-map-guide"/></svg>{regions.map(r=><button type="button" className={find(r.name)?.value?'fp-hotspot is-filled':'fp-hotspot'} key={r.name} style={{left:r.x+'%',top:(r.y/260*100)+'%'}} aria-label={'Editar '+r.name} title={r.name} disabled={measurements.length>=30&&!find(r.name)&&!measurements.some(m=>!m.name.trim()&&!m.value.trim())} onClick={()=>onSelect(r.name)}><span aria-hidden="true"/></button>)}</div></div><div className="fp-map-regions">{regions.map(r=>{const m=find(r.name);return <button type="button" key={r.name} onClick={()=>onSelect(r.name)} disabled={measurements.length>=30&&!m&&!measurements.some(row=>!row.name.trim()&&!row.value.trim())}><strong>{r.name}</strong><small>{m?.value?m.value+' '+m.unit:'Adicionar medida'}</small></button>})}</div></section>;
}
