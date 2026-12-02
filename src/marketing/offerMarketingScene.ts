import { FabricImage, Rect, StaticCanvas, Textbox } from 'fabric';
import QRCode from 'qrcode';
import type { StoreSettings } from '../types';
import type { PosterPage } from '../components/admin/counterPosterScene';
import { marketingFormatSize, type MarketingSource } from './offerMarketing';

/** A social composition for the existing Fabric editor. Payment data is never used. */
export async function buildMarketingArtwork(source:MarketingSource,settings:StoreSettings,format:keyof typeof marketingFormatSize,link:string,signal:AbortSignal):Promise<{page:PosterPage;warnings:string[]}> {
  if(source.storeId!==settings.id)throw new Error('A loja selecionada mudou. Abra a divulgação novamente.');
  signal.throwIfAborted();const {width:W,height:H}=marketingFormatSize[format];
  const color=/^#[\da-f]{6}$/i.test(settings.visualTheme.primaryColor)?settings.visualTheme.primaryColor:'#245b48';
  const canvas=new StaticCanvas(undefined,{width:W,height:H,enableRetinaScaling:false,renderOnAddRemove:false,backgroundColor:'#faf8f3'});
  const warnings:string[]=[];
  const text=(value:string,left:number,top:number,width:number,size:number,id:string,fill='#24392d',editable=false)=>{
    const object=new Textbox(value,{left,top,width,fontSize:size,fontFamily:'Arial',fill,fontWeight:'bold',lineHeight:1.15,originX:'left',originY:'top',name:id,selectable:editable,evented:editable,editable,lockScalingFlip:true});
    canvas.add(object);return object;
  };
  try {
    canvas.add(new Rect({left:0,top:0,width:W,height:28,fill:color,selectable:false,evented:false,name:'protected:band'}));
    text(settings.name,64,65,W-128,35,'store-name');
    const title=text(source.name,64,145,W-128,64,'headline','#24392d',true);
    while(title.height>190&&title.fontSize>28){title.set({fontSize:title.fontSize-2});title.initDimensions();}
    const pictureTop=350,pictureHeight=format==='story'?760:430;
    canvas.add(new Rect({left:64,top:pictureTop,width:W-128,height:pictureHeight,fill:'#e9eee6',rx:16,ry:16,selectable:false,evented:false,name:'protected:photo-background'}));
    if(source.imageUrl&&!source.imageUrl.includes('/placeholder-')){
      try {
        const image=await FabricImage.fromURL(source.imageUrl,{crossOrigin:'anonymous',signal:AbortSignal.any([signal,AbortSignal.timeout(8000)])});
        const scale=Math.min((W-160)/image.width,(pictureHeight-30)/image.height);
        image.set({left:(W-image.width*scale)/2,top:pictureTop+(pictureHeight-image.height*scale)/2,scaleX:scale,scaleY:scale,name:'photo:offer',lockScalingFlip:true});canvas.add(image);
      }catch(error){if(signal.aborted)throw error;warnings.push('A foto da oferta não carregou. Confira a imagem antes de compartilhar.');text('Foto indisponível',95,pictureTop+pictureHeight/2,W-190,35,'protected:photo-unavailable','#5e6f60');}
    }else text(source.kind==='service'?'Atendimento com a sua loja':'Produto da sua loja',95,pictureTop+pictureHeight/2-30,W-190,43,'subtitle',color,true);
    const priceTop=pictureTop+pictureHeight+45;
    text(source.price===null?'Consulte o valor na oferta':source.price.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),64,priceTop,W-128,source.price===null?43:68,'protected:price');
    text(source.conditions,64,priceTop+105,W-128,29,'protected:conditions','#475e4c');
    const qrSize=210,qrTop=H-295;
    const data=await QRCode.toDataURL(link,{width:qrSize,margin:3,errorCorrectionLevel:'M'});
    const qr=await FabricImage.fromURL(data,{signal});qr.set({left:W-64-qrSize,top:qrTop,scaleX:qrSize/qr.width,scaleY:qrSize/qr.height,selectable:false,evented:false,name:'protected:destination-qr'});canvas.add(qr);
    text('Confira a oferta',64,qrTop+20,W-qrSize-170,39,'protected:cta');
    text('Leia o QR ou use o link da legenda.',64,qrTop+83,W-qrSize-170,27,'protected:destination-instruction','#475e4c');
    text('Preço e disponibilidade sujeitos à conferência na oferta.',64,H-57,W-128,20,'protected:footer','#475e4c');
    signal.throwIfAborted();canvas.renderAll();
    return {page:{json:canvas.toObject(['name','selectable','evented','editable','lockScalingFlip']),data:canvas.toDataURL({format:'png',multiplier:1,enableRetinaScaling:false}),width:W,height:H},warnings};
  }finally{await canvas.dispose();}
}
