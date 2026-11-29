// Adapted from OpenTempl's MIT food-menu wineList / colourCards compositions.
// Palette and composition source, pinned revision and notice: docs/CARTAZ_MOBILE_20261129.md.
import type { Textbox } from 'fabric';
import type { StoreSettings } from '../../types';
import type { CounterItem } from '../../services/counterSalesApi';
import type { PosterOptions } from './counterPosterScene';

type Layout = {
  W: number; H: number; options: PosterOptions; settings: StoreSettings; name: string;
  items: CounterItem[]; page: number; perProduct: boolean; color: string; onColor: string;
  rect: (x:number,y:number,w:number,h:number,fill:string,r?:number)=>unknown;
  label: (text:string,x:number,y:number,w:number,size:number,fill?:string,id?:string,style?:Partial<Textbox>)=>Textbox;
  photo: (id:string,x:number,y:number,w:number,h:number)=>Promise<void>;
  logo: (x:number,y:number,size:number)=>Promise<void>;
  qr: (x:number,y:number,size:number,amount?:number)=>Promise<void>;
};
const money=(n:number|string)=>Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export async function drawModernPoster({W,H,options:o,settings,name,items,page,perProduct,color,onColor,rect,label,photo,logo,qr}:Layout) {
  const blocks=o.template==='blocks', landscape=W>H, cream='#F1E6D6', ink='#2A1A18';
  // OpenTempl colourCards palette; catalog photos replace its category illustrations.
  const swatches=['#9CC9F2','#F0B84A','#F08A66','#A9D4A4'];
  const bg=blocks?'#111111':cream, fg=blocks?'#F4EFE4':ink;
  rect(0,0,W,H,bg);
  const header=landscape?258:340, footer=perProduct?132:324;
  rect(56,56,W-112,2,blocks?fg:color);
  const hasLogo=o.logo&&!!settings.logoUrl&&!settings.logoUrl.includes('/placeholder-');
  if(hasLogo)await logo(64,76,64);
  label(settings.name,hasLogo?148:64,83,W-(hasLogo?212:128),28,fg,'store-name');
  label(o.title,64,landscape?136:150,W-128,o.textSize==='large'?84:72,fg,'headline',{fontFamily:blocks?'Arial':'Georgia',fontWeight:blocks?'bold':'normal'});
  label(o.subtitle,64,landscape?207:253,W-128,26,fg,'subtitle',{fontWeight:'normal'});
  const top=header+38,bottom=H-footer-38,cols=Math.min(o.columns,items.length),rows=Math.ceil(items.length/cols),gap=28;
  const cw=(W-128-gap*(cols-1))/cols,ch=(bottom-top-gap*(rows-1))/rows;
  for(let i=0;i<items.length;i++) {
    const item=items[i],x=64+(i%cols)*(cw+gap),y=top+Math.floor(i/cols)*(ch+gap);
    const panel=blocks?swatches[i%swatches.length]:'#FFFCF7';
    rect(x,y,cw,ch,panel,blocks?0:10);
    // Extra space for a unit QR; modern templates paginate before squeezing the photo.
    const photoH=o.photos?Math.max(100,ch-(perProduct?360:210)):0;
    if(o.photos)await photo(item.product_id,x+22,y+22,cw-44,photoH);
    const nameY=o.photos?y+photoH+40:y+28;
    label(item.product_name,x+24,nameY,cw-48,o.textSize==='large'?40:34,ink,`product:${item.product_id}`,{fontFamily:blocks?'Arial':'Georgia',fontWeight:blocks?'bold':'normal'});
    const priceY=y+ch-(perProduct?140:67),priceW=perProduct?cw-235:cw-48;
    const price=label(money(item.unit_price),x+24,priceY,priceW,cols===1?54:44,ink);
    while(price.height>(perProduct?100:60)&&price.fontSize>24){price.set({fontSize:price.fontSize-2});price.initDimensions();}
    if(perProduct&&Number(item.unit_price)>0) {
      await qr(x+cw-202,y+ch-224,180,Number(item.unit_price));
      label('1 unidade',x+cw-194,y+ch-34,164,18,ink,undefined,{textAlign:'center',fontWeight:'normal'});
    }
  }
  const footY=H-footer;
  if(!perProduct) {
    rect(64,footY,W-128,footer-90,color,blocks?0:10);
    const payInk=onColor, size=224;
    await qr(W-92-size,footY+5,size);
    const textW=W-200-size;
    label('Escolheu? Pague aqui.',88,footY+18,textW,38,payInk,undefined,{fontFamily:blocks?'Arial':'Georgia',fontWeight:blocks?'bold':'normal'});
    label('Abra o banco, escaneie o Pix\ne informe o total dos produtos.',88,footY+83,textW,26,payInk,undefined,{fontWeight:'normal'});
    label('Confira o recebedor antes de pagar.',88,footY+167,textW,22,payInk,undefined,{fontWeight:'normal'});
  } else label('Pix de 1 unidade. Para levar mais, confira o total no banco.',64,footY,W-128,25,fg,undefined,{fontWeight:'normal'});
  label(o.footer,64,H-75,W-128,21,fg,'footer',{fontWeight:'normal'});
  label(`${name} · Página ${page}`,64,header+6,W-128,18,fg,undefined,{fontWeight:'normal'});
}
