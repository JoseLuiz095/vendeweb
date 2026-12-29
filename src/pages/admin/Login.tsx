import { Eye, EyeOff, Layers3, LayoutGrid, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { DEMO_CREDENTIALS, useAuth } from '../../contexts/AuthContext';
import { TurnstileWidget } from '../../components/ui/TurnstileWidget';
import { appConfig } from '../../lib/config';
import { PLATFORM_BRAND } from '../../lib/brand';
import { adminReturnPath } from '../../utils/adminReturnPath';
import { prefetchAdminEntry, readAdminAccessMode, writeAdminAccessMode, type AdminAccessMode } from '../../utils/adminAccessMode';

export default function AdminLogin(){
  const {signIn,user,membership,loading,error,mode}=useAuth();
  const [email,setEmail]=useState(mode==='demo'?DEMO_CREDENTIALS.email:'');
  const [password,setPassword]=useState(mode==='demo'?DEMO_CREDENTIALS.password:'');
  const [show,setShow]=useState(false);
  const [captchaToken,setCaptchaToken]=useState('');
  const [captchaReset,setCaptchaReset]=useState(0);
  const [selectedMode,setSelectedMode]=useState<AdminAccessMode>(()=>readAdminAccessMode());
  const navigate=useNavigate();
  const location=useLocation();
  const captchaRequired=mode!=='demo';
  const receiveCaptcha=useCallback((token:string)=>setCaptchaToken(token),[]);

  const from=(location.state as {from?:string}|null)?.from;
  const destination=adminReturnPath(from);
  useEffect(()=>{if(user&&membership)navigate(destination,{replace:true})},[user,membership,navigate,destination]);

  const chooseMode=(nextMode:AdminAccessMode)=>{
    setSelectedMode(nextMode);
    writeAdminAccessMode(nextMode);
  };

  const submit=async(e:FormEvent)=>{
    e.preventDefault();
    if(captchaRequired&&!captchaToken)return;
    const previousMode=readAdminAccessMode();
    writeAdminAccessMode(selectedMode);
    prefetchAdminEntry();
    const ok=await signIn(email,password,'store',captchaToken);
    if(ok){
      navigate(destination,{replace:true});
      return;
    }
    writeAdminAccessMode(previousMode);
    if(captchaRequired)setCaptchaReset((value)=>value+1);
  };

  return <div className="login-page"><section className="login-brand-panel"><div className="login-brand"><img className="platform-brand-icon" src="/assets/vendeweb-mark.svg" alt=""/><strong>{PLATFORM_BRAND}</strong></div><div><span className="eyebrow">SEU NEGÓCIO, EM MOVIMENTO</span><h1>Sua vitrine, seus pedidos e sua operação.</h1><p>Organize produtos, serviços e atendimento com a identidade e os dados de cada loja.</p></div><div className="login-quote">“O pedido é salvo primeiro. O WhatsApp é apenas um canal de contato.”</div></section><section className="login-form-panel"><form onSubmit={submit}><div className="login-form-title"><span className="eyebrow">ÁREA RESTRITA</span><h2>Acessar administração</h2><p>{mode==='demo'?'Use as credenciais de demonstração já preenchidas.':'Entre com o e-mail e a senha da sua conta.'}</p></div><label>E-mail<div className="input-with-icon"><Mail size={18}/><input required value={email} onChange={e=>setEmail(e.target.value)} type="email" autoComplete="email"/></div></label><label>Senha<div className="input-with-icon"><LockKeyhole size={18}/><input required value={password} onChange={e=>setPassword(e.target.value)} type={show?'text':'password'} autoComplete="current-password"/><button type="button" onClick={()=>setShow(v=>!v)} aria-label="Mostrar ou ocultar senha">{show?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label><div className="login-help-row"><span></span><a href="/admin/esqueci-senha">Esqueceu sua senha?</a></div><div className="login-access-picker"><span className="login-access-picker__label">Perfil de visualização do painel</span><div className="login-access-actions" role="radiogroup" aria-label="Modo de acesso ao painel"><button type="button" role="radio" aria-checked={selectedMode==='simplified'} className={`login-access-option${selectedMode==='simplified'?' is-selected':''}`} onClick={()=>chooseMode('simplified')}><Layers3 size={17} aria-hidden="true"/><span><strong>Modo Simplificado</strong><small>Principais telas do dia a dia</small></span></button><button type="button" role="radio" aria-checked={selectedMode==='detailed'} className={`login-access-option${selectedMode==='detailed'?' is-selected':''}`} onClick={()=>chooseMode('detailed')}><LayoutGrid size={17} aria-hidden="true"/><span><strong>Modo Detalhado</strong><small>Todas as telas e relatórios</small></span></button></div></div>{captchaRequired&&<div className="login-security-card"><div><ShieldCheck size={18}/><span><strong>Verificação de segurança</strong><small>Protege o acesso contra tentativas automatizadas.</small></span></div><TurnstileWidget siteKey={appConfig.turnstileSiteKey} action="login" onToken={receiveCaptcha} resetSignal={captchaReset}/></div>}{error&&<div className="form-error">{error}</div>}<button className="primary-button" type="submit" disabled={loading||(captchaRequired&&!captchaToken)}>{loading?'Entrando...':captchaRequired&&!captchaToken?'Conclua a verificação':'Entrar no painel'}</button><div className="login-self-signup"><span>Ainda não tem acesso?</span><a href="/cadastro">Criar conta e escolher meu ramo</a></div><a href="/" className="login-back">← Voltar para a página inicial</a>{mode==='demo'&&<small className="demo-warning">Modo local de validação. Configure `.env` + Supabase para ativar autenticação e banco reais.</small>}{mode!=='demo'&&!appConfig.turnstileSiteKey&&<small className="security-config-warning">Turnstile não está configurado neste build. Configure <code>VITE_TURNSTILE_SITE_KEY</code> e ative CAPTCHA no Supabase Auth.</small>}</form></section></div>;
}
