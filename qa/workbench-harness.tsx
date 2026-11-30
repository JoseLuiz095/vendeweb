import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {FixtureStore,STORE} from './printing-office-store';
import AdminRoutineActions from '../src/components/admin/AdminRoutineActions';
import WorkbenchDialog from '../src/workbench/WorkbenchDialog';
import PrintImportPanel from '../src/modules/components/PrintImportPanel';
import type {BusinessSegment} from '../src/segments/businessSegments';
import type {BusinessStatus} from '../src/platform/api';
import '../src/styles.css';
import '../src/modules/modules.css';
import '../src/printing/printing-office.css';
function Preview(){
 const [segment,setSegment]=useState<BusinessSegment>('services'),[dialog,setDialog]=useState(false);
 const codes=segment==='creator'?['creator']:segment==='rentals'?['rentals']:['services','personal','fitness','nutrition'].includes(segment)?['clients','appointments']:[];
 const business={profile:{store_id:STORE,primary_segment:segment},legacy:false,can_initialize:false,modules:codes.map(code=>({code,effective:true}))} as BusinessStatus;
 return <main style={{maxWidth:1200,margin:'auto',padding:16}}><header style={{marginBottom:20}}><p>VendeWeb · prévia com dados fictícios</p><h1>Um lugar para cada tarefa</h1><label style={{display:'grid',gap:8,maxWidth:400}}>Área para conferir<select style={{minHeight:48,fontSize:16}} value={segment} onChange={e=>setSegment(e.target.value as BusinessSegment)}>{[['services','Serviços'],['retail','Varejo'],['florist','Floricultura'],['rentals','Locações'],['personal','Personal'],['fitness','Academia'],['nutrition','Nutrição'],['creator','Criador'],['printing3d','Impressão 3D']].map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label></header>
 {segment==='printing3d'?<div className="food-modules"><PrintImportPanel onApply={()=>{}}/></div>:<AdminRoutineActions key={segment} business={business}/>}
 <button className="vw-control" onClick={()=>setDialog(true)}>Conferir padrão do painel lateral</button>{dialog&&<WorkbenchDialog title="Painel lateral compartilhado" close={()=>setDialog(false)}><p>Um componente para as próximas edições do VendeWeb: foco contido, fechamento pelo teclado e retorno à tarefa de origem.</p><label>Campo de exemplo<input style={{width:'100%',minHeight:48}} placeholder="Prévia sem gravação de dados"/></label><button className="vw-control" onClick={()=>setDialog(false)}>Concluir demonstração</button></WorkbenchDialog>}
 </main>;
}
createRoot(document.getElementById('root')!).render(<MemoryRouter><FixtureStore><Preview/></FixtureStore></MemoryRouter>);

