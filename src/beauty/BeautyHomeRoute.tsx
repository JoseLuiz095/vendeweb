import {lazy,type ReactNode} from 'react';
import {Navigate,useLocation} from 'react-router-dom';
import {useAuth} from '../contexts/AuthContext';
import {useStore} from '../contexts/StoreContext';
const BeautyAdmin=lazy(()=>import('./BeautyAdmin'));
export default function BeautyHomeRoute({children,legacyOperation=false}:{children:ReactNode;legacyOperation?:boolean}){
 const location=useLocation();const {membership}=useAuth();const {settings}=useStore();
 if(membership&&settings.id===membership.storeId&&settings.visualTheme.businessSegment==='beauty'&&!membership.limitedAccess&&['owner','admin','manager'].includes(membership.role)){if(legacyOperation){const tab=new URLSearchParams(location.search).get('tab');if(['campaigns','links','followups'].includes(tab||''))return <>{children}</>;return <Navigate to={'/admin/beleza?tab='+(tab==='services'?'servicos':tab==='clients'?'clientes':'agenda')} replace/>;}return <BeautyAdmin key={membership.storeId} home/>;}
 return <>{children}</>;
}