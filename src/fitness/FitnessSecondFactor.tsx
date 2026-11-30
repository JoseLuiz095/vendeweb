import {useEffect,useState,type FormEvent} from 'react';
import {getSupabaseClient} from '../lib/supabase';
import {useAuth} from '../contexts/AuthContext';

/** Same Supabase MFA session and server guards; no local permission override. */
export function FitnessSecondFactor({onVerified}:{onVerified:()=>void}){
 const {refreshMfaLevel}=useAuth();
 const [factor,setFactor]=useState(''),[qr,setQr]=useState(''),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[loaded,setLoaded]=useState(false);
 useEffect(()=>{let live=true;void getSupabaseClient().auth.mfa.listFactors().then(({data,error})=>{if(!live)return;if(error)setError(error.message);else setFactor(data.totp.find(f=>f.status==='verified')?.id||'');setLoaded(true);});return()=>{live=false}},[]);
 const enroll=async()=>{if(busy)return;setBusy(true);setError('');try{const {data,error}=await getSupabaseClient().auth.mfa.enroll({factorType:'totp',friendlyName:'VendeWeb Fitness'});if(error)throw error;setFactor(data.id);setQr(data.totp.qr_code);}catch(e){setError((e as Error).message)}finally{setBusy(false)}};
 const verify=async(e:FormEvent)=>{e.preventDefault();if(busy||code.length!==6||!factor)return;setBusy(true);setError('');try{const {error}=await getSupabaseClient().auth.mfa.challengeAndVerify({factorId:factor,code});if(error)throw error;const level=await refreshMfaLevel();if(level!=='aal2')throw new Error('A sessão ainda precisa confirmar o segundo fator.');setCode('');setQr('');onVerified();}catch(e){setError((e as Error).message)}finally{setBusy(false)}};
 return <section className="fo-panel fo-stack" aria-label="Confirmar segundo fator"><h2>Confirmação de segurança da conta</h2><p>Use o código do seu aplicativo autenticador para continuar a ação protegida.</p>{!loaded?<p role="status">Consultando autenticador…</p>:!factor?<button type="button" className="secondary-button" disabled={busy} onClick={()=>void enroll()}>Configurar aplicativo autenticador</button>:<form onSubmit={verify} className="fo-stack">{qr&&<><p>Cadastre este QR no aplicativo autenticador da sua conta.</p><img src={qr} alt="QR de configuração do segundo fator" width="200" height="200"/></>}<label>Código do autenticador<input required pattern="[0-9]{6}" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))}/></label><button className="primary-button" disabled={busy||code.length!==6}>{busy?'Conferindo…':'Confirmar segundo fator'}</button></form>}{error&&<p role="alert">{error}</p>}</section>;
}
