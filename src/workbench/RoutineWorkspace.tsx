import {useState} from 'react';
import {Link} from 'react-router-dom';
import {Search,Pin,PinOff,CalendarDays,ShoppingBag,Settings2,Wallet,Package,Users,ClipboardList} from 'lucide-react';
import {actionCategory,workspaceActions,workspacePreferenceKey,readWorkspacePins,type WorkspaceAction,type WorkspaceCategory} from './workspaceModel';
import './workbench.css';
import WorkspaceTour from './WorkspaceTour';
const titles:Record<string,string>={retail:'Sua loja, em movimento',florist:'Do pedido ao arranjo pronto',rentals:'Organize as próximas locações',services:'Seus atendimentos em ordem',personal:'Sua rotina com os alunos',fitness:'Ferramentas da sua academia',nutrition:'Sua rotina de atendimentos',creator:'Seu trabalho, bem organizado'};
const categories=[['all','Todas'],['work','Atendimentos e projetos'],['sales','Vendas e catálogo'],['management','Gestão da loja']] as const;
function ActionIcon({to}:{to:string}){
 const Icon=to.includes('financeiro')?Wallet:to.includes('estoque')?Package:to.includes('clients')?Users:to.includes('appointments')||to.includes('/fitness')?CalendarDays:actionCategory({to,label:'',detail:''})==='work'?ClipboardList:actionCategory({to,label:'',detail:''})==='sales'?ShoppingBag:Settings2;
 return <Icon size={22} aria-hidden="true"/>;
}
export default function RoutineWorkspace({actions,storeId,storeName,segment}:{actions:WorkspaceAction[];storeId:string;storeName:string;segment:string}){
 const key=workspacePreferenceKey(storeId,segment);
 const [pins,setPins]=useState<string[]>(()=>{try{return readWorkspacePins(localStorage.getItem(key));}catch{return [];}});
 const [query,setQuery]=useState(''),[category,setCategory]=useState<WorkspaceCategory>('all'),[onlyPinned,setOnlyPinned]=useState(false),[expanded,setExpanded]=useState(false),[notice,setNotice]=useState('');
 const allowedPins=pins.filter(to=>actions.some(a=>a.to===to));
 const visible=workspaceActions(actions,query,category,allowedPins,onlyPinned),shown=query.trim()||expanded||category!=='all'||onlyPinned?visible:visible.slice(0,4);
 const pin=(action:WorkspaceAction)=>{
  const next=allowedPins.includes(action.to)?allowedPins.filter(p=>p!==action.to):[...allowedPins,action.to].slice(-20);
  setPins(next);if(!next.length)setOnlyPinned(false);
  try{localStorage.setItem(key,JSON.stringify(next));setNotice(next.includes(action.to)?action.label+' fixado no início.':action.label+' removido dos fixados.');}catch{setNotice('Atalhos atualizados nesta sessão. Este navegador não permitiu salvar a preferência.');}
 };
 const clear=()=>{setQuery('');setCategory('all');setOnlyPinned(false);};
 return <section className="vw-workbench" aria-label="Rotinas e ferramentas" data-guided-workspace>
  <header className="vw-workbench__heading"><div><span className="vw-eyebrow">SUA ROTINA</span><h2>{titles[segment]||'Ferramentas para o seu dia'}</h2><p>Acesse uma tarefa ou fixe os atalhos que mais usa.</p></div><span className="vw-workbench__store">{storeName}</span></header>
  <div className="vw-workbench__toolbar"><label className="vw-search"><span>Buscar ferramenta</span><div><Search size={19} aria-hidden="true"/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Ex.: pagamento, agenda, preço"/></div></label><WorkspaceTour scope={`${storeId}:${segment}`} steps={[{target:'.vw-search',title:'Encontre pelo que precisa fazer',description:'Busque por pagamento, agenda ou outra tarefa. A lista considera as ferramentas disponíveis à sua conta.'},{target:'.vw-filter-list',title:'Reduza a lista por assunto',description:'Escolha uma categoria para encontrar as tarefas da sua rotina.'},{target:'.vw-tool-grid',title:'Abra a tarefa ou fixe um atalho',description:'O nome abre a ferramenta. O botão de fixar guarda seu atalho neste navegador, separado por loja.'}]}/>{allowedPins.length>0&&<button type="button" className="vw-control" aria-pressed={onlyPinned} onClick={()=>setOnlyPinned(!onlyPinned)}><Pin size={17}/>Fixados ({allowedPins.length})</button>}</div>
  <div className="vw-filter-list" role="group" aria-label="Filtrar ferramentas">{categories.filter(([id])=>id==='all'||actions.some(a=>actionCategory(a)===id)).map(([id,label])=><button className="vw-control" type="button" key={id} aria-pressed={category===id} onClick={()=>setCategory(id)}>{label}</button>)}</div>
  <div className="vw-tool-grid">{shown.map(a=><article className="vw-tool-card" key={a.to}><Link to={a.to}><span className="vw-tool-icon"><ActionIcon to={a.to}/></span><strong>{a.label}</strong><span>{a.detail}</span></Link><button type="button" className="vw-pin-button" aria-label={(allowedPins.includes(a.to)?'Desafixar ':'Fixar ')+a.label} aria-pressed={allowedPins.includes(a.to)} onClick={()=>pin(a)}>{allowedPins.includes(a.to)?<PinOff size={17}/>:<Pin size={17}/>}</button></article>)}</div>
  {!visible.length&&<div className="vw-empty" role="status"><strong>Nenhuma ferramenta habilitada corresponde à busca.</strong><p>Revise o termo ou escolha outra categoria.</p><button type="button" className="vw-control" onClick={clear}>Limpar busca</button></div>}
  {!query.trim()&&category==='all'&&!onlyPinned&&visible.length>4&&<button type="button" className="vw-control vw-show-all" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'Mostrar menos':`Ver todas as ferramentas (${visible.length})`}</button>}
  {notice&&<p className="vw-feedback" role="status">{notice}</p>}
  <footer>Os atalhos fixados ficam neste navegador, separados por loja. As ferramentas seguem seus módulos e permissões.</footer>
 </section>;
}

