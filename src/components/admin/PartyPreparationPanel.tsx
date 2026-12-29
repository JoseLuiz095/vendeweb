import { ChefHat } from 'lucide-react';
import {useEffect,useRef,useState} from 'react';
import {useStore} from '../../contexts/StoreContext';
import {restFetch} from '../../lib/supabaseRest';
import {stockLocationsApi,type StockLocation} from '../../services/stockLocationsApi';
import { SmoothCollapse } from '../ui/MotionPrimitives';
type Plan={day:string;items:{product_id:string;name:string;units:number;capacity:number|null;known_grams:number|null}[]};
export default function PartyPreparationPanel(){
 const {settings,products}=useStore();const [open,setOpen]=useState(false),[locations,setLocations]=useState<StockLocation[]>([]),[location,setLocation]=useState(''),[day,setDay]=useState(()=>new Date().toLocaleDateString('en-CA')),[plan,setPlan]=useState<Plan>(),[product,setProduct]=useState(''),[units,setUnits]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[revision,setRevision]=useState(0);
 const currentScope=useRef('');currentScope.current=settings.id+location+day;
 useEffect(()=>{let live=true;if(!open)return;void stockLocationsApi.list(settings.id).then(([rows])=>{if(live)setLocations(rows.filter(l=>l.active))}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[settings.id,open]);
 useEffect(()=>{let live=true;setPlan(undefined);if(!open||!location||!day)return;setError('');void restFetch<Plan>('rpc/food_party_plan_v1',{method:'POST',body:{p_store:settings.id,p_day:day,p_location:location}}).then(v=>{if(live)setPlan(v)}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[settings.id,location,day,open,revision]);
 return <SmoothCollapse
  className="admin-card vw-order-preparation"
  variant="bare"
  open={open}
  onOpenChange={setOpen}
  keepMounted
  title={<span className="vw-inline-icon"><ChefHat size={18} aria-hidden="true"/><strong>Preparo e capacidade por dia / ponto</strong></span>}
 >
  <p className="vw-reveal">Lista dos pedidos não cancelados e combos vinculados. A capacidade é definida em unidades/pacotes do produto, sem somar o estoque de outros pontos ou registrar consumo.</p><div className="form-grid"><label>Dia de atendimento<input type="date" value={day} disabled={busy} onChange={e=>setDay(e.target.value)}/></label><label>Ponto / local<select value={location} disabled={busy} onChange={e=>setLocation(e.target.value)}><option value="">Escolha um local</option>{locations.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label></div>{error&&<p role="alert">{error}</p>}{plan&&<><ul>{plan.items.map(i=><li key={i.product_id}><strong>{i.name}</strong> · {i.units} unidades/pacotes comprometidos{ i.capacity!==null?` de ${i.capacity} disponíveis no dia`:''}{i.known_grams!==null?` · ${i.known_grams} g nos pedidos com gramatura registrada`:''}</li>)}</ul>{!plan.items.length&&<p>Nenhum pedido ou capacidade cadastrada para este dia/local.</p>}</>}
  {location&&<form onSubmit={async e=>{e.preventDefault();if(busy)return;const scope=settings.id+location+day;setBusy(true);setError('');try{await restFetch('rpc/food_party_plan_v1',{method:'POST',body:{p_store:settings.id,p_day:day,p_location:location,p_product:product,p_units:Number(units)}});if(scope===currentScope.current)setRevision(v=>v+1);}catch(e){setError((e as Error).message)}finally{setBusy(false)}}}><div className="form-grid"><label>Produto para limitar no dia<select required value={product} onChange={e=>setProduct(e.target.value)}><option value="">Selecione</option>{products.filter(p=>p.storeId===settings.id&&p.active).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Máximo de unidades/pacotes<input required type="number" min="0" max="1000000" value={units} onChange={e=>setUnits(e.target.value)}/></label></div><p>Zero fecha a capacidade deste produto no dia/local. Nenhum limite é presumido ou ativado automaticamente.</p><button className="secondary-button" disabled={busy}>Salvar limite do dia</button></form>}
 </SmoothCollapse>;
}
