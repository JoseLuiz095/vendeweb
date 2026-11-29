// Fixture local. Aliased only by build-printing-office-preview.mjs.
import {createContext,useContext,useState,useMemo,type ReactNode} from 'react';
import {seedProducts,seedSettings,seedPlan,seedCategories} from '../src/data/seed';
import type {Product,Order} from '../src/types';
export const STORE='10000000-0000-4000-8000-000000000001';
const ctx=createContext<any>(null);
export const useStore=()=>useContext(ctx);
export function FixtureStore({children}:{children:ReactNode}){
 const [products,setProducts]=useState<Product[]>([
 {...seedProducts[0],id:'p1',storeId:STORE,name:'Organizador de mesa',description:'Peça funcional em PLA com acabamento fosco.',internalCode:'ORG-01',price:45,promotionalPrice:undefined,trackStock:true,imageUrl:'/assets/placeholder-catalog.svg',madeToOrder:false,stockQuantity:8,stockReservedQuantity:2},
 {...seedProducts[0],id:'p2',storeId:STORE,name:'Luminária Lua',description:'Luminária decorativa sob encomenda.',price:95,promotionalPrice:undefined,imageUrl:'/assets/placeholder-catalog.svg',madeToOrder:true,productionDays:5},
 {...seedProducts[0],id:'p3',storeId:STORE,name:'Chaveiro personalizado',description:'Nome e cor a combinar.',price:12,promotionalPrice:undefined,imageUrl:'/assets/placeholder-catalog.svg',madeToOrder:true,productionDays:2,active:false},
 ]);
 const [orders,setOrders]=useState<Order[]>([
 {id:'o1',storeId:STORE,orderNumber:1042,customerName:'Marina Costa',customerPhone:'11999999999',paymentMethod:'pix',paymentStatus:'pending',subtotal:90,total:90,status:'received',deliveryType:'pickup',scheduledFor:'2026-12-02T12:00:00Z',createdAt:new Date().toISOString(),items:[{id:'i1',orderId:'o1',productId:'p1',productName:'Organizador de mesa',quantity:2,unitPrice:45,variantPriceDelta:0,itemTotal:90,options:[]}]},
 {id:'o2',storeId:STORE,orderNumber:1041,customerName:'Rafael Lima',paymentMethod:'pix',paymentStatus:'paid',subtotal:95,total:95,status:'preparing',deliveryType:'pickup',createdAt:new Date().toISOString(),items:[{id:'i2',orderId:'o2',productName:'Luminária Lua',quantity:1,unitPrice:95,variantPriceDelta:0,itemTotal:95,options:[]}]},
 {id:'o3',storeId:STORE,orderNumber:1040,customerName:'Ana Souza',paymentMethod:'pix',paymentStatus:'paid',subtotal:60,total:60,status:'ready',deliveryType:'pickup',createdAt:new Date().toISOString(),items:[]},
 ]);
 const settings=useMemo(()=>({...seedSettings,id:STORE,name:'DuoForma · Impressões 3D',slug:'duoforma',logoUrl:'/assets/placeholder-catalog.svg',notificationsDesktopEnabled:false,notificationsSoundEnabled:false,visualTheme:{...seedSettings.visualTheme,businessSegment:'printing3d',primaryColor:'#3C4B9D',accentColor:'#A04724'}}),[]);
 const value=useMemo(()=>({settings,products,orders,categories:[{...seedCategories[0],name:'Peças funcionais'}],addons:[],deliveryZones:[],planUsage:{plan:{...seedPlan,code:'PROFESSIONAL',featureCodes:['finance','analytics']},productCount:3,canCreateProduct:true,canActivateProduct:true},loading:false,error:'',dataMode:'demo',reloadAdmin:async()=>{},reloadOrders:async()=>{},updateProductCommercial:async(id:string,data:any)=>setProducts(ps=>ps.map(p=>p.id===id?{...p,...data}:p)),updateOrderStatus:async(id:string,status:Order['status'])=>setOrders(os=>os.map(o=>o.id===id?{...o,status}:o)),confirmOrderPayment:async(id:string)=>{setOrders(os=>os.map(o=>o.id===id?{...o,paymentStatus:'paid'}:o));return {alreadyPaid:false};},updateOrderDetails:async(id:string,data:any)=>setOrders(os=>os.map(o=>o.id===id?{...o,...data}:o)),createManualOrder:async(input:any)=>{const id=crypto.randomUUID();setOrders(os=>[...os,{id,storeId:STORE,orderNumber:1043,customerName:input.customerName,status:'received',paymentStatus:'pending',paymentMethod:input.paymentMethod,subtotal:45,total:45,deliveryType:'pickup',createdAt:new Date().toISOString(),items:[]}]);return{orderId:id};}}),[settings,products,orders]);
 return <ctx.Provider value={value}>{children}</ctx.Provider>;
}
