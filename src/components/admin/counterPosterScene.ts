// Engine: Fabric.js 7.4 (MIT). See docs/VENDA_PRESENCIAL_VISUAL_20261129.md.
import { FabricImage, FabricObject, Rect, StaticCanvas, Textbox } from 'fabric';
import QRCode from 'qrcode';
import { drawModernPoster } from './counterPosterLayouts';
import type { Product, StoreSettings } from '../../types';
import type { CounterItem } from '../../services/counterSalesApi';
import { buildPixCopyPasteWithoutAmount, buildPixPayloadWithAmount } from '../../utils/pix';

declare module 'fabric' {
  interface FabricObject { name?: string; }
  interface SerializedObjectProps { name?: string; }
}
FabricObject.customProperties = [...new Set([...FabricObject.customProperties, 'name'])];
export type PosterOptions = { template: 'editorial' | 'blocks' | 'showcase' | 'list' | 'economy'; textSize: 'regular' | 'large'; orientation: 'portrait' | 'landscape'; columns: 1 | 2; color: string; title: string; subtitle: string; footer: string; photos: boolean; logo: boolean; fit: 'contain' | 'cover' };
export type PosterOverride = { left?: number; top?: number; scaleX?: number; scaleY?: number; angle?: number; fontSize?: number; width?: number; text?: string; fill?: string };
export type PosterOverrides = Record<string, PosterOverride>;
export type PosterPage = { json: Record<string, unknown>; data: string; width: number; height: number };
export const defaultPosterOptions = (settings: StoreSettings): PosterOptions => ({ template: 'editorial', textSize: 'regular', orientation: 'portrait', columns: 2, color: /^#[a-f\d]{6}$/i.test(settings.visualTheme.primaryColor) ? settings.visualTheme.primaryColor : '#56382f', title: 'Escolha seu favorito', subtitle: 'Pegue seu produto e pague aqui.', footer: settings.cashPaymentEnabled ? 'Dinheiro? Deixe o valor exato no local indicado pela loja.' : 'Obrigado pela preferência!', photos: true, logo: true, fit: 'contain' });
export function cleanPosterOptions(raw: Partial<PosterOptions>, settings: StoreSettings): PosterOptions {
  const d = defaultPosterOptions(settings);
  return { template: ['editorial','blocks','showcase','list','economy'].includes(raw.template || '') ? raw.template! : d.template, textSize: raw.textSize === 'large' ? 'large' : 'regular', orientation: raw.orientation === 'landscape' ? 'landscape' : 'portrait', columns: raw.columns === 1 ? 1 : 2, color: /^#[a-f\d]{6}$/i.test(raw.color || '') ? raw.color! : d.color, title: typeof raw.title === 'string' ? raw.title.slice(0,65) : d.title, subtitle: typeof raw.subtitle === 'string' ? raw.subtitle.slice(0,130) : d.subtitle, footer: typeof raw.footer === 'string' ? raw.footer.slice(0,150) : d.footer, photos: typeof raw.photos === 'boolean' ? raw.photos : true, logo: typeof raw.logo === 'boolean' ? raw.logo : true, fit: raw.fit === 'cover' ? 'cover' : 'contain' };
}
const money = (n: number | string) => Number(n).toLocaleString('pt-BR',{ style:'currency',currency:'BRL' });
export function applyPosterOverride(object: FabricObject, raw?: PosterOverride) {
  if (!raw || !object.selectable || !object.name) return;
  const patch: PosterOverride = {};
  for (const key of ['left','top','scaleX','scaleY','angle','fontSize','width'] as const) {
    const value = raw[key]; if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    const min = ['scaleX','scaleY'].includes(key) ? .005 : key === 'fontSize' ? 16 : key === 'width' ? 60 : -1800;
    const max = ['scaleX','scaleY'].includes(key) ? 5 : key === 'fontSize' ? 110 : 2000;
    patch[key] = Math.min(max,Math.max(min,value));
  }
  if (object instanceof Textbox && typeof raw.text === 'string') patch.text = raw.text.slice(0,180);
  if (object instanceof Textbox && /^#[a-f\d]{6}$/i.test(raw.fill || '')) patch.fill = raw.fill;
  object.set(patch); object.setCoords();
}
export function collectPosterOverrides(objects: FabricObject[]): PosterOverrides {
  return Object.fromEntries(objects.filter(o => o.selectable && o.name).map(o => [o.name!, { left:o.left,top:o.top,scaleX:o.scaleX,scaleY:o.scaleY,angle:o.angle,...(o instanceof Textbox ? {text:o.text,fontSize:o.fontSize,width:o.width,fill:typeof o.fill === 'string' ? o.fill : undefined} : {}) }]));
}
// Fresh scenes always generate price/QR from current trusted inputs. Saved drafts contain only visual overrides.
export async function buildPosterPages(settings: StoreSettings, name: string, items: CounterItem[], products: Product[], perProduct: boolean, options: PosterOptions, overrides: PosterOverrides, signal: AbortSignal) {
  if (!settings.pixEnabled) throw new Error('Configure e ative o Pix em Configurações da loja.');
  if (!items.length) return { pages: [] as PosterPage[], warnings: [] as string[] };
  const payload = (amount:number) => buildPixPayloadWithAmount({receiptMode:settings.pixReceiptMode,key:settings.pixKey,copyPaste:settings.pixCopyPaste,receiver:settings.pixReceiver,city:settings.city,amount});
  const general = buildPixCopyPasteWithoutAmount(payload(1));
  const W = options.orientation === 'portrait' ? 1240 : 1754, H = options.orientation === 'portrait' ? 1754 : 1240;
  const color = options.template === 'economy' ? '#242b27' : options.color;
  const rgb = color.slice(1).match(/../g)!.map(v => parseInt(v,16)/255).map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4);
  const ink = options.template === 'economy';
  const onColor = ink ? '#202c25' : rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722 > .179 ? '#000000' : '#ffffff';
  const textAccent = onColor === '#000000' ? '#202c25' : color;
  const warnings: string[] = [], pages: PosterPage[] = [];
  const images = new Map<string,Promise<HTMLImageElement | null>>();
  const load = (url:string, label:string) => {
    if (!url) return Promise.resolve(null);
    if (!images.has(url)) images.set(url,(async()=>{try { const img = await FabricImage.fromURL(url,{crossOrigin:'anonymous',signal:AbortSignal.any([signal,AbortSignal.timeout(8000)])}); return img.getElement() as HTMLImageElement; } catch { if(signal.aborted) throw new DOMException('Aborted','AbortError'); warnings.push(label); return null; }})());
    return images.get(url)!;
  };
  const modern = options.template === 'editorial' || options.template === 'blocks';
  const cols = modern || options.template === 'showcase' ? options.columns : 1;
  const perPage = modern && perProduct ? cols : modern || options.template === 'showcase' ? cols * (options.orientation === 'portrait' ? 2 : 1) : options.orientation === 'portrait' ? (perProduct ? 4 : 6) : (perProduct ? 3 : 4);
  for (let offset = 0; offset < items.length; offset += perPage) {
    signal.throwIfAborted();
    const canvas = new StaticCanvas(undefined,{width:W,height:H,backgroundColor:options.template === 'economy' ? '#ffffff' : '#faf8f3',enableRetinaScaling:false,renderOnAddRemove:false});
    try {
      const fixed: FabricObject[] = [];
      const rect = (x:number,y:number,w:number,h:number,fill:string,r=0) => canvas.add(new Rect({left:x,top:y,width:w,height:h,fill,rx:r,ry:r,originX:'left',originY:'top',selectable:false,evented:false}));
      const label = (value:string,x:number,y:number,width:number,size:number,fill='#202c25',id?:string,style:Partial<Textbox>={}) => {
        const t = new Textbox(value,{left:x,top:y,width,fontSize:size,fontFamily:'Arial',fontWeight:'bold',fill,originX:'left',originY:'top',selectable:!!id,evented:!!id,editable:!!id,name:id||'protected:label',lineHeight:1.12,lockScalingFlip:true,...style});
        const heightLimit = id==='headline'?80:id==='store-name'?54:id?.startsWith('product:')?88:undefined;
        if(heightLimit)while(t.height>heightLimit&&t.fontSize>18){t.set({fontSize:t.fontSize-2});t.initDimensions();}
        if(!id) fixed.push(t); else applyPosterOverride(t,overrides[t.name!]); canvas.add(t); return t;
      };
      const photo = async (url:string,x:number,y:number,w:number,h:number,id:string,description:string) => {
        const source = await load(url,description);
        if(!source) { label(url?'Foto indisponível':'Sem foto cadastrada',x+12,y+h/2-12,w-24,22,'#59635d'); return; }
        const img = new FabricImage(source,{originX:'left',originY:'top',name:id,lockScalingFlip:true,cornerColor:color,borderColor:color,cornerSize:18});
        const scale = options.fit === 'cover' ? Math.max(w/source.width,h/source.height) : Math.min(w/source.width,h/source.height);
        if(options.fit === 'cover') { const cropW=w/scale,cropH=h/scale;img.set({cropX:(source.width-cropW)/2,cropY:(source.height-cropH)/2,width:cropW,height:cropH}); }
        img.set({left:x+(w-img.width*scale)/2,top:y+(h-img.height*scale)/2,scaleX:scale,scaleY:scale});
        applyPosterOverride(img,overrides[id]); canvas.add(img);
      };
      const qr = async (code:string,x:number,y:number,size:number) => {
        const data = await QRCode.toDataURL(code,{width:Math.max(250,size),margin:4,errorCorrectionLevel:'M'});
        const image = await FabricImage.fromURL(data,{signal}); image.set({left:x,top:y,originX:'left',originY:'top',scaleX:size/image.width,scaleY:size/image.height,selectable:false,evented:false,name:'protected:qr'}); fixed.push(image); canvas.add(image);
      };
      if(modern) {
        await drawModernPoster({W,H,options,settings,name,items:items.slice(offset,offset+perPage),page:pages.length+1,perProduct,color,onColor,rect,label,
          photo: async(id,x,y,w,h)=>{const url=products.find(p=>p.id===id&&p.storeId===settings.id)?.imageUrl||'';await photo(url.includes('/placeholder-')?'':url,x,y,w,h,`photo:${id}`,items.find(i=>i.product_id===id)?.product_name||'Produto');},
          logo:async(x,y,size)=>{rect(x,y,size,size,'#ffffff',6);await photo(settings.logoUrl,x+4,y+4,size-8,size-8,'logo','Logo da loja');},
          qr:async(x,y,size,amount)=>qr(amount===undefined?general:payload(amount),x,y,size)});
      } else {
      const bandH = options.orientation === 'portrait' ? 310 : 245;
      rect(0,0,W,bandH,ink?'#ffffff':color);
      if(ink)rect(60,bandH-1,W-120,1,'#b6c0b5');
      const hasLogo = options.logo && !!settings.logoUrl && !settings.logoUrl.includes('/placeholder-');
      if(hasLogo) { rect(56,45,112,112,'#ffffff',16); await photo(settings.logoUrl,62,51,100,100,'logo','Logo da loja'); }
      label(settings.name,hasLogo?195:60,55,W-(hasLogo?260:120),38,onColor,'store-name');
      label(options.title,60,options.orientation==='portrait'?133:114,W-120,options.orientation==='portrait'?62:48,onColor,'headline');
      label(options.subtitle,60,options.orientation==='portrait'?222:178,W-120,28,onColor,'subtitle');
      const slice = items.slice(offset,offset+perPage), actualCols = Math.min(cols,slice.length), rows=Math.ceil(slice.length/actualCols);
      const top=bandH+56, footerH=perProduct?160:350, bottom=H-footerH-35, gap=28;
      const cw=(W-120-gap*(actualCols-1))/actualCols, ch=(bottom-top-gap*(rows-1))/rows;
      for(let index=0;index<slice.length;index++) {
        const item=slice[index], x=60+(index%actualCols)*(cw+gap), y=top+Math.floor(index/actualCols)*(ch+gap);
        rect(x,y,cw,ch,'#ffffff',16);
        const candidate=products.find(p=>p.id===item.product_id&&p.storeId===settings.id)?.imageUrl || '';
        const imageUrl=candidate.includes('/placeholder-')?'':candidate;
        if(options.template==='showcase') {
          const imageH = options.photos ? Math.max(100,ch-(perProduct?225:135)) : 0;
          if(options.photos) await photo(imageUrl,x+18,y+18,cw-36,imageH,`photo:${item.product_id}`,item.product_name);
          const textY=y+(options.photos?imageH+40:30);
          label(item.product_name,x+24,textY,cw-(perProduct?250:48),Math.min(34,actualCols===1?40:34),'#202c25',`product:${item.product_id}`);
          label(money(item.unit_price),x+24,y+ch-(perProduct?120:65),perProduct?cw-240:cw-48,actualCols===1?52:42,textAccent);
          if(perProduct&&Number(item.unit_price)>0) await qr(payload(Number(item.unit_price)),x+cw-220,y+ch-215,200);
        } else {
          const imageW=options.photos?Math.min(ch-24,140):0;
          if(options.photos) await photo(imageUrl,x+16,y+12,imageW,ch-24,`photo:${item.product_id}`,item.product_name);
          const tx=x+imageW+32;
          label(item.product_name,tx,y+24,cw-imageW-(perProduct?260:270),32,'#202c25',`product:${item.product_id}`);
          label(money(item.unit_price),perProduct?tx:x+cw-240,perProduct?y+80:y+30,220,40,textAccent);
          if(perProduct&&Number(item.unit_price)>0) await qr(payload(Number(item.unit_price)),x+cw-185,y+(ch-170)/2,170);
        }
      }
      const footY=H-footerH;
      if(!perProduct) {
        rect(60,footY,W-120,footerH-70,ink?'#ffffff':color,18);
        if(ink)rect(60,footY,W-120,1,'#b6c0b5');
        const size=options.orientation==='portrait'?255:235;
        await qr(general,W-92-size,footY+15,size);
        const width=W-230-size;
        label('Pague por Pix',90,footY+30,width,42,onColor);
        label('Some os produtos e informe o total no seu banco.',90,footY+94,width,26,onColor);
        label('Confira o recebedor antes de confirmar.',90,footY+175,width,24,onColor);
      } else label('Pix com valor de 1 unidade. Para várias, confira o total no banco.',60,footY+6,W-120,27);
      label(options.footer,60,H-66,W-120,22,'#404c43','footer');
      label(`${name} · Página ${pages.length+1}`,60,bandH+17,W-120,20,'#56635a');
      }
      // Keep machine-readable payment and immutable amounts above editable decoration.
      fixed.forEach(object=>canvas.bringObjectToFront(object));
      canvas.renderAll();
      pages.push({json:canvas.toObject(['name','selectable','evented','editable','lockScalingFlip']),data:canvas.toDataURL({format:'png',multiplier:1,enableRetinaScaling:false}),width:W,height:H});
    } finally { await canvas.dispose(); }
  }
  return {pages,warnings:[...new Set(warnings)]};
}
