import { useEffect, useRef, useState } from 'react';
import { SmoothCollapse } from '../../components/ui/MotionPrimitives';
import { TurnstileWidget } from '../../components/ui/TurnstileWidget';
import { appConfig } from '../../lib/config';
import { printing3dPublicCall } from '../../services/printing3dPublicApi';
import { optimizeImageForUpload } from '../../utils/imageUpload';
import '../../modules/modules.css';

const makeToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
const toBase64=(file:File):Promise<string>=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(new Error('Não foi possível ler a foto.'));r.readAsDataURL(file);});
export default function PrintCustomRequest({store}:{store:string}) { return <PrintCustomRequestContent key={store} store={store}/>; }
function PrintCustomRequestContent({store}:{store:string}) {
  const [step,setStep]=useState(0);
  const formElement=useRef<HTMLFormElement>(null);
  const validateStep=(index:number)=>{
    const section=formElement.current?.querySelector('[data-print-step="'+index+'"]');
    const inputs=section?.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('input,textarea,select');
    const invalid=Array.from(inputs||[]).find(input=>!input.checkValidity());
    if(invalid){setStep(index);setTimeout(()=>{invalid.focus();invalid.reportValidity();},0);return false;}return true;
  };
  const nextStep=()=>{if(validateStep(step))setStep(current=>Math.min(2,current+1));};
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [form,setForm]=useState({customer_name:'',customer_phone:'',quantity:1,size:'',material:'',color:'',due_at:'',description:''});
  const [files,setFiles]=useState<File[]>([]),[photo,setPhoto]=useState<File>(),[consent,setConsent]=useState(false),[suggestion,setSuggestion]=useState('');
  const [captcha,setCaptcha]=useState(''),[reset,setReset]=useState(0),[saved,setSaved]=useState(false),[complete,setComplete]=useState(false);
  const [availability,setAvailability]=useState<{requests_available?:boolean;assistance_available?:boolean}>();
  useEffect(()=>{if(!open)return;let active=true;void printing3dPublicCall({action:'capabilities',store_id:store}).then(value=>{if(active)setAvailability(value);}).catch(e=>{if(active){setAvailability({requests_available:false,assistance_available:false});setError((e as Error).message);}});return()=>{active=false;};},[open,store]);
  const pending=useRef<{id:string;token:string;data:typeof form}|undefined>(undefined),inFlight=useRef(false),uploaded=useRef(new Set<File>());
  const tokenUsed=()=>{setCaptcha('');setReset(n=>n+1);};
  const assist=async()=>{
    if(inFlight.current)return;inFlight.current=true;setBusy(true);setError('');
    try{let attachment:undefined|{mime:string;data:string};if(photo){const optimized=await optimizeImageForUpload(photo);if(optimized.size>750000)throw new Error('Use uma foto menor para a IA. O anexo original pode ser enviado à loja.');attachment={mime:optimized.type,data:await toBase64(optimized)};}
      const result=await printing3dPublicCall({action:'assist',store_id:store,description:form.description,photo:attachment,consent,turnstileToken:captcha});setSuggestion(result.text||'');
    }catch(e){setError((e as Error).message);}finally{tokenUsed();inFlight.current=false;setBusy(false);}
  };
  const send=async()=>{
    if(inFlight.current)return;inFlight.current=true;setBusy(true);setError('');setNotice('');
    try{
      if(!pending.current)pending.current={id:crypto.randomUUID(),token:makeToken(),data:{...form,due_at:new Date(form.due_at).toISOString()}};
      const p=pending.current;
      if(!saved){await printing3dPublicCall({action:'create',store_id:store,request_id:p.id,token:p.token,data:p.data,turnstileToken:captcha});setSaved(true);setNotice('Solicitação recebida. Enviando os anexos…');tokenUsed();}
      const attachments=[...files,...(photo?[photo]:[])];
      for(const file of attachments){if(uploaded.current.has(file))continue;const prepared=await optimizeImageForUpload(file);const body=new FormData();for(const [key,value] of Object.entries({action:'upload',store_id:store,request_id:p.id,token:p.token}))body.set(key,value);body.set('file',prepared);await printing3dPublicCall(body);uploaded.current.add(file);}
      setComplete(true);setNotice('Solicitação e anexos recebidos. A loja vai conferir o projeto e combinar preço e prazo pelo contato informado.');
    }catch(e){setError(`${(e as Error).message}${saved?' A solicitação já foi recebida; tente novamente para completar os anexos.':''}`);if(!saved)tokenUsed();}
    finally{inFlight.current=false;setBusy(false);}
  };
  const selectFiles=(incoming:FileList|null,isPhoto=false)=>{
    const next=Array.from(incoming||[]);setError('');if(next.some(f=>!f.size||f.size>25*1024*1024||!/\.(png|jpg|jpeg|webp|pdf|stl|obj|3mf)$/i.test(f.name))){setError('Use foto, PDF, STL, OBJ ou 3MF de até 25 MiB por arquivo.');return;}
    if((isPhoto?files.length+next.length:next.length+(photo?1:0))>5){setError('Escolha até cinco anexos, incluindo a foto.');return;}
    if(isPhoto)setPhoto(next[0]);else setFiles(next);
  };
  return <section className="food-modules module-card print-public-request" aria-label="Projeto personalizado"><h2>Tem uma ideia para imprimir?</h2><p>Envie um modelo 3D ou explique sua ideia com uma foto. Você pode comprar os produtos prontos no catálogo ou pedir este orçamento personalizado.</p><button type="button" className="button button-primary" aria-expanded={open} onClick={()=>setOpen(!open)}>Pedir impressão personalizada</button>
    {open&&<>{complete?<div role="status"><h3>Projeto enviado para revisão</h3><p>{notice}</p><p>Referência: {pending.current?.id.slice(0,8)}</p><p>A solicitação é um orçamento e ainda não confirma uma compra.</p></div>:<form ref={formElement} noValidate aria-label="Solicitar impressão personalizada" onSubmit={e=>{e.preventDefault();if(saved){void send();return;}if(step<2){nextStep();return;}for(let n=0;n<3;n++)if(!validateStep(n))return;void send();}}>
      <ol className="print-request-steps" aria-label="Progresso do projeto">{['Sua ideia','A peça','Contato e revisão'].map((label,n)=><li key={label} aria-current={step===n?'step':undefined}>{n+1}. {label}</li>)}</ol>
      <fieldset disabled={busy||saved} className="print-public-fields"><legend>{['Sua ideia','Detalhes da peça','Conferir e enviar'][step]}</legend><section data-print-step="0" hidden={step!==0}><label>O que você quer imprimir?<textarea required minLength={5} maxLength={2000} value={form.description} onChange={e=>{setForm({...form,description:e.target.value});if(!saved)pending.current=undefined;}} placeholder="Conte o que é a peça, para que será usada e os detalhes importantes."/></label>
        <div className="module-grid"><label>Foto de referência (opcional)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>selectFiles(e.target.files,true)}/></label><label>Arquivos do projeto (opcional)<input type="file" multiple accept=".stl,.obj,.3mf,.pdf,.png,.jpg,.jpeg,.webp" onChange={e=>selectFiles(e.target.files)}/></label></div>
        <p>Até cinco anexos de 25 MiB cada. A foto ajuda a explicar; o modelo precisa ser conferido antes da impressão. Envie apenas arquivos que você pode usar.</p><ul>{[...files,...(photo?[photo]:[])].map((f,n)=><li key={n}>{f.name}</li>)}</ul>
        <SmoothCollapse title="Organizar minha ideia com ajuda da IA" variant="bare"><p>A IA ajuda a escrever o pedido. Ela não gera um arquivo 3D nem garante dimensões, resistência ou preço. A loja revisará o projeto.</p><label className="module-check"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>Autorizo enviar esta descrição e a foto de referência para a OpenAI para preparar um rascunho. Não inclua dados pessoais na descrição ou foto.</label><button className="button" type="button" disabled={busy||availability?.assistance_available!==true||!consent||!captcha||form.description.trim().length<5} onClick={()=>void assist()}>Ajudar a descrever minha peça</button>{suggestion&&<><label>Rascunho da IA<textarea maxLength={2000} value={suggestion} onChange={e=>setSuggestion(e.target.value)}/></label><button className="button" type="button" onClick={()=>{setForm({...form,description:suggestion});pending.current=undefined;setNotice('Rascunho aplicado. Confira e complete as medidas antes de enviar.');}}>Usar este rascunho na descrição</button></>}</SmoothCollapse>
        </section><section data-print-step="1" hidden={step!==1}><p>Não sabe o material ou as medidas exatas? Informe o que souber; a loja ajudará a definir a viabilidade.</p><div className="module-grid"><label>Quantidade de peças<input required type="number" min="1" max="100000" value={form.quantity} onChange={e=>{setForm({...form,quantity:Number(e.target.value)});pending.current=undefined;}}/></label><label>Medidas desejadas (opcional)<input maxLength={200} placeholder="Ex.: 10 × 5 × 3 cm" value={form.size} onChange={e=>{setForm({...form,size:e.target.value});pending.current=undefined;}}/></label><label>Material desejado (opcional)<input maxLength={100} placeholder="Pode deixar a definir" value={form.material} onChange={e=>{setForm({...form,material:e.target.value});pending.current=undefined;}}/></label><label>Cor desejada (opcional)<input maxLength={100} value={form.color} onChange={e=>{setForm({...form,color:e.target.value});pending.current=undefined;}}/></label><label>Prazo desejado<input required type="datetime-local" value={form.due_at} onChange={e=>{setForm({...form,due_at:e.target.value});pending.current=undefined;}}/></label></div></section><section data-print-step="2" hidden={step!==2}><div className="module-grid"><label>Seu nome<input required minLength={2} maxLength={120} autoComplete="name" value={form.customer_name} onChange={e=>{setForm({...form,customer_name:e.target.value});pending.current=undefined;}}/></label><label>WhatsApp para retorno<input required type="tel" minLength={10} maxLength={25} autoComplete="tel" value={form.customer_phone} onChange={e=>{setForm({...form,customer_phone:e.target.value});pending.current=undefined;}}/></label></div>
      </section>{step===2&&<div className="print-request-review"><h3>Resumo para a loja</h3><p>{form.description}</p><p>{form.quantity} peças · Medidas: {form.size||'a definir'} · Material: {form.material||'a definir'} · Cor: {form.color||'a definir'}</p><p>{files.length+(photo?1:0)} anexos selecionados. A loja confere o arquivo, calcula o orçamento e combina a entrega.</p><p><strong>Próximos passos:</strong> revisão do projeto → aprovação do orçamento → pagamento → produção.</p></div>}
      </fieldset>
      {!saved&&(step===0||step===2)&&<TurnstileWidget siteKey={appConfig.turnstileSiteKey} action="print3d" resetSignal={reset} onToken={setCaptcha}/>}
      {availability?.assistance_available===false&&<p role="status">A assistência por IA ainda não está disponível nesta loja. Envie sua descrição, foto e arquivos normalmente para revisão.</p>}
      {availability?.requests_available===false&&!error&&<p role="alert">O envio de projetos está temporariamente indisponível. Use o contato da loja.</p>}
      {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}<p>Preço, prazo e viabilidade dependem da conferência da loja. O envio não gera pagamento automático.</p><div className="print-request-actions">{step>0&&!saved&&<button className="button" type="button" disabled={busy} onClick={()=>setStep(current=>current-1)}>Voltar</button>}{step<2&&!saved?<button className="button button-primary" type="button" disabled={busy} onClick={nextStep}>Continuar</button>:<button className="button button-primary" disabled={busy||!saved&&(!captcha||availability?.requests_available!==true)}>{busy?'Enviando…':saved?'Concluir envio dos anexos':'Enviar projeto para orçamento'}</button>}</div>
    </form>}</>}
  </section>;
}
