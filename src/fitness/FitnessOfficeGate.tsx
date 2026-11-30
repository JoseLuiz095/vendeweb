import {lazy,Suspense,type ReactNode} from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import type { BusinessStatus } from '../platform/api';
import { isFitnessOffice,officeArea } from './officeModel';
const FitnessOffice=lazy(()=>import('./FitnessOffice'));

export default function FitnessOfficeGate({business,children}:{business:BusinessStatus|null;children:ReactNode}){
 const {membership}=useAuth();const location=useLocation();
 if(!business||!isFitnessOffice(business,membership?.role,Boolean(membership?.limitedAccess)))return children;
 const area=officeArea(location.pathname,location.search,location.hash);
 if(!area)return children;
 return <Suspense fallback={<p role="status">Abrindo sua rotina Fitness…</p>}><FitnessOffice key={membership!.storeId} business={business} area={area}/></Suspense>;
}
