import {STORE} from './printing-office-store';
const membership={storeId:STORE,storeName:'DuoForma',role:'owner',limitedAccess:false};
export const useAuth=()=>({user:{id:'fixture-user',email:'teste@example.invalid'},membership,memberships:[membership],loading:false,platformAdmin:false,signOut:async()=>{},selectStore:()=>{}});
