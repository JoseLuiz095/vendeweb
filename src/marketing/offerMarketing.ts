import type { Product } from '../types';
import { publicProductUrl, publicStorefrontUrl } from '../utils/storefrontRoute';

/** Only explicitly public commercial fields enter an artwork. No client/professional document fields. */
export type MarketingSource = {
  id:string;storeId:string;kind:'product'|'service';name:string;description:string;
  price:number|null;imageUrl:string;url:string;conditions:string;
};
export type MarketingCampaign={id:string;title:string};
const uuid=/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
export function productMarketingSource(product:Product,store:{id:string;slug:string},origin?:string):MarketingSource {
  if(product.storeId!==store.id||!product.active||product.availabilityStatus!=='available'||product.stockStatus==='unavailable')throw new Error('Escolha um produto publicado e disponível na loja selecionada.');
  const price=product.partyOrderConfig?.enabled?null:product.promotionalPrice??product.price;
  if(price!==null&&(!Number.isFinite(price)||price<0))throw new Error('O preço publicado precisa ser conferido antes de divulgar.');
  const conditions=product.partyOrderConfig?.enabled?'Encomenda por pacote e gramatura. Confira valor, quantidade mínima e prazo na oferta.':product.madeToOrder?'Sob encomenda. Confira prazo e condições na oferta.':product.optionGroups.length?'Valor base. Opções e disponibilidade são conferidas na oferta.':'Confira disponibilidade e condições na oferta.';
  return {id:product.id,storeId:store.id,kind:'product',name:product.name,description:product.description,price,imageUrl:product.imageUrl,url:publicProductUrl(store.slug,product.slug,origin),conditions};
}
export function serviceMarketingSource(service:{id:string;name:string;description:string;price_cents:number},store:{id:string;slug:string},origin?:string):MarketingSource {
  if(!uuid.test(service.id)||!service.name.trim()||!Number.isFinite(service.price_cents)||service.price_cents<0)throw new Error('A oferta pública deste serviço está inválida.');
  const url=new URL(publicStorefrontUrl(store.slug,origin));url.hash=`servico-${service.id}`;
  return {id:service.id,storeId:store.id,kind:'service',name:service.name,description:service.description,price:service.price_cents/100,imageUrl:'',url:url.href,conditions:'Consulte disponibilidade, responsável e condições de contratação na oferta.'};
}
export function marketingLink(source:MarketingSource,campaign?:MarketingCampaign):string {
  const url=new URL(source.url);
  if(!/^https?:$/.test(url.protocol)||url.username||url.password)throw new Error('Destino público inválido.');
  url.search=''; // Never inherit payment capabilities, auth tokens or incidental query values.
  if(campaign){if(!uuid.test(campaign.id))throw new Error('Campanha inválida.');url.searchParams.set('vw_campaign',campaign.id);}
  return url.href;
}
export function marketingCaption(source:MarketingSource,storeName:string,link:string):string {
  const price=source.price===null?'Consulte o valor na oferta.':source.price.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  return `${source.name}\n${storeName}\n${price}\n${source.conditions}\n${link}`;
}
export const marketingFormatSize={feed:{width:1080,height:1350,label:'Feed · 1080 × 1350'},story:{width:1080,height:1920,label:'Story · 1080 × 1920'}} as const;
