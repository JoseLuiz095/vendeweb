import { useId, useState, type ReactNode } from 'react';
import { ArrowRight, Check, HelpCircle, Moon, Sun } from 'lucide-react';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';
import './fitness-premium.css';

export function FitnessPremiumShell({children}:{children:ReactNode}){
 const [dark,setDark]=useState(()=>{try{return localStorage.getItem('vw-fitness-theme')==='dark'}catch{return false}});
 const changeTheme=()=>{const next=!dark;setDark(next);try{localStorage.setItem('vw-fitness-theme',next?'dark':'light')}catch{/* Preference remains active for this view. */}};
 return <div className="fitness-premium" data-fitness-theme={dark?'dark':'light'}>
  <div className="fp-appearance"><button type="button" className="secondary-button" aria-pressed={dark} onClick={changeTheme}>{dark?<Sun size={16} aria-hidden="true"/>:<Moon size={16} aria-hidden="true"/>}{dark?'Tema claro':'Tema escuro'}</button></div>
  {children}
 </div>;
}

export function FitnessPremiumHero({eyebrow,title,description,children}:{eyebrow:string;title:string;description?:string;children?:ReactNode}){
 return <section className="fp-hero"><div className="fp-eyebrow">{eyebrow}</div><h2>{title}</h2>{description&&<p>{description}</p>}{children&&<div className="fp-hero-actions">{children}</div>}</section>;
}

type HelpAction={label:string;detail:string;href?:string;onClick?:()=>void};
export function FitnessContextHelp({actions,description='Escolha o que quer fazer. Vamos levar você direto à área correspondente.'}:{actions:HelpAction[];description?:string}){
 const id=useId();
 const [query,setQuery]=useState('');
 const normalize=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
 const words=normalize(query).split(/\s+/).filter(word=>word.length>2&&!['como','quero','preciso','para','meu','minha','onde','fazer'].includes(word));
 const matches=actions.filter(action=>words.some(word=>normalize(action.label+' '+action.detail).includes(word)));
 return <SmoothCollapse className="fp-help" variant="bare" keepMounted title={<span className="vw-inline-icon"><HelpCircle size={19} aria-hidden="true"/>Preciso de ajuda</span>}><div id={id} className="fp-help-content"><p>{description}</p><label htmlFor={id+"-search"}>O que você deseja fazer?</label><input id={id+"-search"} type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Ex.: treino, agenda, avaliação"/>{words.length>0&&!matches.length&&<p role="status">Não encontrei um atalho exato. Confira as opções abaixo.</p>}<div className="fp-help-actions">{(words.length&&matches.length?matches:actions).map(action=>action.href?<a key={action.label} href={action.href}><span><strong>{action.label}</strong><small>{action.detail}</small></span><ArrowRight size={17} aria-hidden="true"/></a>:<button type="button" key={action.label} onClick={action.onClick}><span><strong>{action.label}</strong><small>{action.detail}</small></span><ArrowRight size={17} aria-hidden="true"/></button>)}</div><small>Orientações de saúde e alterações de fichas são responsabilidade do profissional autorizado.</small></div></SmoothCollapse>;
}
export function FitnessDraftSummary({items,label='Resumo do rascunho'}:{items:{label:string;value:ReactNode}[];label?:string}){
 return <aside className="fp-draft-summary" aria-label={label}><div className="fp-eyebrow">Rascunho · revisão obrigatória</div><dl>{items.map(item=><div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl><p><Check size={16} aria-hidden="true"/> Salvar não libera automaticamente ao aluno.</p></aside>;
}
