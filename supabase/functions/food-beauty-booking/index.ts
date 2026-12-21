import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.112.4';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const strip=(s:string)=>s.trim().replace(/\/$/,'');
const origins=()=>new Set(['https://vendeweb.com.br','https://www.vendeweb.com.br','https://foodweb.joseluizacama.workers.dev','http://localhost:5173','http://127.0.0.1:5173',...(Deno.env.get('PUBLIC_APP_ORIGINS')||'').split(',').map(strip).filter(Boolean)]);
Deno.serve(async req=>{
 const origin=req.headers.get('Origin')||'',allowed=origins().has(origin);
 const headers={'Access-Control-Allow-Origin':allowed?origin:'null','Access-Control-Allow-Headers':'apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS','Vary':'Origin','Content-Type':'application/json','Cache-Control':'no-store'};
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
 if(!allowed)return reply({error:'Origem não autorizada.'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return reply({error:'Método indisponível.'},405);
 try{
  if(Number(req.headers.get('content-length')||0)>12000)return reply({error:'Solicitação muito grande.'},413);
  const raw=await req.text();if(raw.length>12000)return reply({error:'Solicitação muito grande.'},413);
  const body=JSON.parse(raw);const p=body?.input;const captcha=body?.captcha;
  const lead=p?.kind==='lead';
  const common=uuid.test(body?.store||'')&&p&&uuid.test(p.request_id||'')&&typeof p.phone==='string'&&/^\d{10,13}$/.test(p.phone.replace(/\D/g,''))&&typeof captcha==='string'&&captcha.length>0&&captcha.length<=2048;
  const validLead=lead&&['waitlist','quote','plan'].includes(p.type)&&typeof p.name==='string'&&p.name.trim().length>=2&&p.name.length<=120&&typeof p.description==='string'&&p.description.trim().length>=2&&p.description.length<=1000&&p.contact_allowed===true&&
    (p.variant_id===undefined||(p.type==='waitlist'&&typeof p.variant_id==='string'&&uuid.test(p.variant_id)))&&
    (p.staff_id===undefined||(p.variant_id&&typeof p.staff_id==='string'&&uuid.test(p.staff_id)));
  const validBooking=!lead&&p&&uuid.test(p.staff_id||'')&&Array.isArray(p.variant_ids)&&p.variant_ids.length>=1&&p.variant_ids.length<=5&&p.variant_ids.every((id:unknown)=>typeof id==='string'&&uuid.test(id))&&typeof p.starts_at==='string'&&Number.isFinite(Date.parse(p.starts_at))&&typeof p.customer_name==='string'&&p.customer_name.trim().length>=2&&p.customer_name.length<=120&&typeof p.accepted_terms==='string'&&p.accepted_terms.length<=2000&&[p.expected_total_cents,p.expected_deposit_cents,p.expected_minutes].every(x=>Number.isInteger(x)&&x>=0);
  if(!common||(!validLead&&!validBooking))return reply({error:'Confira os dados e a proteção anti-robô.'},400);
  const secret=Deno.env.get('TURNSTILE_SECRET_KEY'),key=Deno.env.get('SUPABASE_SECRET_KEY')||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),url=Deno.env.get('SUPABASE_URL');
  if(!secret||!key||!url)return reply({error:'Agenda online ainda não configurada.'},503);
  const ip=(req.headers.get('cf-connecting-ip')||req.headers.get('x-forwarded-for')||'').split(',')[0].trim();
  const form=new URLSearchParams({secret,response:captcha});if(ip)form.set('remoteip',ip);
  const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:form,signal:AbortSignal.timeout(8000)});
  const check=await response.json();
  if(!response.ok||!check.success||check.action!=='beauty-booking'||String(check.hostname||'').toLowerCase()!==new URL(origin).hostname.toLowerCase())return reply({error:'Verificação inválida ou expirada. Tente novamente.'},403);
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret+':'+(ip||'unknown')+':'+origin));
  const fingerprint=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
  const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await admin.rpc('food_beauty_request_v1',{p_store:body.store,p_data:lead?{kind:'lead',type:p.type,name:p.name,phone:p.phone,description:p.description,variant_id:p.variant_id,staff_id:p.staff_id,contact_allowed:true,request_id:p.request_id,fingerprint}:{staff_id:p.staff_id,variant_ids:p.variant_ids,starts_at:p.starts_at,customer_name:p.customer_name,phone:p.phone,accepted_terms:p.accepted_terms,request_id:p.request_id,expected_total_cents:p.expected_total_cents,expected_deposit_cents:p.expected_deposit_cents,expected_minutes:p.expected_minutes,fingerprint}});
  if(error){const safe=['Serviço indisponível para encaixe.','Horário ocupado. Escolha outro.','Agenda indisponível.','A política mudou. Atualize e confirme as condições.','Aguarde antes de solicitar novos horários.','Aguarde antes de enviar novas solicitações.','Horário inválido.','Valor ou duração mudou. Consulte novamente.','Profissional indisponível.','Serviço não disponível para este profissional ou duração excedida.'];return reply({error:safe.includes(error.message)?error.message:'Não foi possível reservar. Confira os horários e tente novamente.'},409)}
  return reply(data,201);
 }catch{return reply({error:'Não foi possível processar a reserva. Tente novamente.'},400)}
});
