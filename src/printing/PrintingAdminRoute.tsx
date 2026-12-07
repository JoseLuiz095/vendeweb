import {lazy,type ReactNode} from 'react';
import {useAuth} from '../contexts/AuthContext';
import {useBusinessStatus} from '../platform/useBusinessStatus';
import {LoadingState} from '../components/ui/AsyncState';
import {Link,useLocation} from 'react-router-dom';
import type {PrintingSection} from './officeModel';
const PrintingOffice=lazy(()=>import('./PrintingOffice'));
export default function PrintingAdminRoute({section,children}:{section:PrintingSection;children?:ReactNode}){
 const {membership}=useAuth();const location=useLocation();const {state,loading,error,reload}=useBusinessStatus(membership?.storeId||'');
 if(loading)return <LoadingState label="Preparando sua mesa de trabalho..."/>;
 if(error&&!children)return <div className="admin-card" role="alert"><p>{error}</p><button className="secondary-button" onClick={()=>void reload()}>Tentar novamente</button></div>;
 if(state?.profile?.primary_segment!=='printing3d'||membership?.limitedAccess||!['owner','admin','manager'].includes(membership?.role||''))return <>{children||<div className="admin-card">Esta área exige acesso de gestão a uma loja de impressão 3D.</div>}</>;
 const search=new URLSearchParams(location.search);
 if(children&&['finance','materials'].includes(section)&&(search.get('avancado')==='1'||(section==='materials'&&search.has('visao'))))return <><p><Link className="secondary-button" to={section==='finance'?'/admin/financeiro':'/admin/estoque'}>Voltar à oficina 3D</Link></p>{children}</>;
 return <PrintingOffice key={(membership?.storeId||'')+':'+section} section={section} business={state}/>;
}
