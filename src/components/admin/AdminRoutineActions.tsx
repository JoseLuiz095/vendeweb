import {ChevronDown, Search} from 'lucide-react';
import {operationIcon} from './operationIcons';
import {getSegmentPlaybook} from '../../segments/segmentPlaybooks';
import SalesNextSteps from '../../workbench/SalesNextSteps';
import {useEffect, useState} from 'react';
import {getBusinessSegment} from '../../segments/businessSegments';
import {visibleAdminShortcuts,type AdminShortcutAccess} from '../../segments/adminShortcutPolicy';
import {Link} from 'react-router-dom';
import {moduleIsActive,type BusinessStatus} from '../../platform/api';
import {useStore} from '../../contexts/StoreContext';
import {useAuth} from '../../contexts/AuthContext';
import {planHasFeature} from '../../utils/plan';
import {
  ADMIN_ACCESS_MODE_EVENT,
  ADMIN_ACCESS_MODE_KEY,
  isRouteVisibleInAccessMode,
  readAdminAccessMode,
  type AdminAccessMode,
} from '../../utils/adminAccessMode';
import './admin-routine-actions.css';
import RoutineWorkspace from '../../workbench/RoutineWorkspace';
import { SmoothCollapse } from '../ui/MotionPrimitives';

export default function AdminRoutineActions({business,access:providedAccess}:{business:BusinessStatus|null;access?:AdminShortcutAccess}){
 const {settings,planUsage,products}=useStore();const {membership}=useAuth();
 const access=providedAccess||{segment:getBusinessSegment(business?.profile?.primary_segment||settings.visualTheme).id,role:membership?.role,limited:Boolean(membership?.limitedAccess),finance:planHasFeature(planUsage.plan,'finance'),analytics:planHasFeature(planUsage.plan,'analytics'),counterSales:false,support:false,tracksStock:products.some(p=>p.trackStock),printingOffice:false,modules:business?.modules.filter(m=>m.effective).map(m=>m.code)||[]};
 const [query,setQuery]=useState('');const [expanded,setExpanded]=useState(false);
 const [accessMode,setAccessMode]=useState<AdminAccessMode>(()=>readAdminAccessMode());
 useEffect(()=>{
  const onMode=(event:Event)=>{
   const detail=(event as CustomEvent<AdminAccessMode>).detail;
   setAccessMode(detail==='simplified'?'simplified':'detailed');
  };
  const onStorage=(event:StorageEvent)=>{
   if(event.key===ADMIN_ACCESS_MODE_KEY)setAccessMode(readAdminAccessMode());
  };
  window.addEventListener(ADMIN_ACCESS_MODE_EVENT,onMode);
  window.addEventListener('storage',onStorage);
  return()=>{
   window.removeEventListener(ADMIN_ACCESS_MODE_EVENT,onMode);
   window.removeEventListener('storage',onStorage);
  };
 },[]);
 const students=['personal','fitness'].includes(business?.profile?.primary_segment||'');
 const actions=visibleAdminShortcuts([
  ...(business?.profile?.primary_segment==='rentals'&&moduleIsActive(business,'rentals')&&!membership?.limitedAccess&&['owner','admin','manager'].includes(membership?.role||'')?[{label:'Reservas e equipamentos',detail:'Datas, disponibilidade e devoluções',to:'/admin/modulos?tab=rentals'}]:[]),
  {label:'Cadastrar item',detail:'Produto ou serviço no catálogo',to:'/admin/produtos/novo'},
  {label:'Preços e disponibilidade',detail:'Atualizar o catálogo',to:'/admin/produtos'},
  ...(!membership?.limitedAccess?[
   {label:'Registrar venda pelo WhatsApp ou fora do site',detail:'Abra Pedidos e escolha Lançar pedido avulso',to:'/admin/pedidos'},
   ...(['food','confectionery','retail','florist'].includes(access.segment)?[{label:'Conferir sobras e fechar ponto',detail:'Conte o que voltou e confira os recebimentos',to:'/admin/vendas-presenciais?modo=periodos'}]:[]),
   {label:'Cobrar no balcão',detail:'Selecione os itens e registre o pagamento da venda presencial',to:'/admin/vendas-presenciais'},
   {label:'Conferir pagamentos',detail:'Pedidos e comprovantes a conferir',to:'/admin/pedidos?queue=payment'},
   {label:'Preparar e entregar',detail:'Pedidos em operação',to:'/admin/pedidos?queue=fulfillment'},
   {label:'Pedidos agendados',detail:'Conferir prazos combinados',to:'/admin/pedidos?queue=scheduled'},
   ...(planHasFeature(planUsage.plan,'finance')?[{label:'Financeiro',detail:'Receitas, despesas e compras',to:'/admin/financeiro'}]:[]),
   ...(moduleIsActive(business,'clients')?[
    {label:students?'Alunos':access.segment==='nutrition'?'Pacientes':'Clientes',detail:'Cadastro e identificação dos atendimentos',to:'/admin/operacao?tab=clients'},
    {label:'Acompanhamentos',detail:'Tarefas e retornos administrativos',to:'/admin/operacao?tab=followups'}]:[]),
   ...(moduleIsActive(business,'appointments')?[
    {label:'Agenda',detail:'Organizar atendimentos',to:business?.profile?.primary_segment==='fitness'?'/admin/fitness':'/admin/operacao?tab=appointments'},
    {label:'Serviços e pacotes',detail:'Preparar serviços antes de agendar',to:'/admin/operacao?tab=services'}]:[]),
   ...(moduleIsActive(business,'training')&&business?.profile?.primary_segment==='fitness'?[{label:'Treinos',detail:'Fichas e acompanhamento dos alunos',to:'/admin/fitness#treinos'}]:[]),
   ...(moduleIsActive(business,'creator')?[
    {label:'Campanhas',detail:'Planejamento e prazos comerciais',to:'/admin/operacao?tab=campaigns'},
    {label:'Links comerciais',detail:'Ofertas e parcerias',to:'/admin/operacao?tab=links'}]:[]),
  ]:[]),
  ...(products.some(p=>p.trackStock)?[{label:'Estoque e locais',detail:'Saldos, reservas e transferências',to:'/admin/estoque'}]:[]),
  {label:'Configurações da loja',detail:'Contatos, horários e pagamentos',to:'/admin/configuracoes'},
 ],access).filter(action=>isRouteVisibleInAccessMode(action.to,accessMode,access));
 const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
 const words=normalize(query).trim().split(/\s+/);
 const playbookActions=visibleAdminShortcuts(getSegmentPlaybook(access.segment).quickActions,access)
  .filter(action=>isRouteVisibleInAccessMode(action.to,accessMode,access));
 const byRoute=new Map(actions.map(action=>[action.to,action]));
 const segmentActions=playbookActions.map(({to,label,hint})=>byRoute.get(to) ?? {to,label,detail:hint});
 const ordered=[...new Map([...segmentActions,...actions].map(action=>[action.to,action])).values()];
 const visible=ordered.filter(a=>words.every(w=>normalize(a.label+' '+a.detail).includes(w)));
 const shown=query.trim()||expanded?visible:visible.slice(0,4);
 if(business?.profile&& !['food','confectionery','printing3d'].includes(business.profile.primary_segment))return <><RoutineWorkspace key={settings.id+':'+business.profile.primary_segment} actions={ordered} storeId={settings.id} storeName={settings.name} segment={business.profile.primary_segment} compact/>{!membership?.limitedAccess&&['owner','admin','manager'].includes(membership?.role||'')&&<SalesNextSteps business={business}/>}</>;
 return <section className="admin-card admin-routine" aria-label="Rotinas e ferramentas"><h2>O que você precisa fazer?</h2><SmoothCollapse className="vw-routine-filters" variant="bare" keepMounted title={<span className="vw-inline-icon"><Search size={17} aria-hidden="true"/><span>Buscar e filtrar</span></span>} badge={query.trim()?'Filtro ativo':undefined}><label>Buscar ferramenta<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Ex.: pagamento, agenda, preço"/></label></SmoothCollapse><div className="admin-routine__links">{shown.map(a=>{const Icon=operationIcon(a.to);return <Link key={a.to} to={a.to}><Icon className="vw-quick-icon" aria-hidden="true"/><strong>{a.label}</strong><span>{a.detail}</span></Link>})}</div>{!query.trim()&&visible.length>4&&<button type="button" className="text-button" aria-expanded={expanded} onClick={()=>setExpanded(value=>!value)}>{expanded?'Mostrar menos':`Ver todas as ferramentas (${visible.length})`}</button>}{!visible.length&&<p role="status">Nenhuma ferramenta habilitada corresponde à busca. <button type="button" className="text-button" onClick={()=>setQuery('')}>Limpar busca</button></p>}<small>Ferramentas da loja {settings.name}. Módulos seguem as permissões e o plano contratado.</small></section>;
}
