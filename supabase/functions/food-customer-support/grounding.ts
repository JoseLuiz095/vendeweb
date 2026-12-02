export type SupportFacts = {
 products: Array<{id:string;name:string;price:number}>;
 knowledge: Array<{id:string;title:string;body:string;updatedAt:string}>;
};
export type SupportIntent = {kind:'catalog'|'knowledge'|'checkout'|'order'|'human'|'hello';ids?:string[]};
export function maskSupportContext(text:string):string {
 return text.replace(/https?:\/\/\S+/gi,'[link omitido]').replace(/\b[A-Za-z0-9_-]{32,}\b/g,'[credencial omitida]').replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[e-mail omitido]').replace(/(?:\+?\d[\d\s().-]{8,}\d)/g,'[contato omitido]');
}
export function supportQuickIntent(message: string): SupportIntent | undefined {
 const text = message.trim().toLocaleLowerCase('pt-BR');
 if (text === 'como faço para comprar ou contratar?') return {kind:'checkout'};
 if (text === 'como acompanho um pedido?') return {kind:'order'};
}

export function renderSupportAnswer(intent:SupportIntent,facts:SupportFacts):string {
 switch(intent.kind){
  case 'catalog': {
   const products=facts.products.filter(p=>!intent.ids?.length||intent.ids.includes(p.id)).slice(0,8);
   return products.length?`${products.map(p=>`${p.name}: ${new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(p.price)}`).join('\n')}\n\nPreços base consultados agora. Opções, estoque no ponto, taxas e disponibilidade serão conferidos ao escolher e finalizar. Abra o catálogo para selecionar os itens.`:'Não consegui localizar esses itens no catálogo consultado. Veja as ofertas da loja ou solicite atendimento humano.';
  }
  case 'knowledge': {
   const entries=facts.knowledge.filter(k=>intent.ids?.includes(k.id)).slice(0,2);
   return entries.length?entries.map(k=>`${k.title}\n${k.body}`).join('\n\n').slice(0,2000):'Não encontrei uma orientação publicada para essa dúvida. Solicite atendimento humano para conferir com a loja.';
  }
  case 'checkout': return 'Use Escolher produtos nesta conversa ou consulte as ofertas na vitrine. O resumo do carrinho aparece aqui; revise entrega, retirada ou agendamento no fluxo de compra da loja. O pedido só será registrado quando você confirmar na etapa final. Valores e disponibilidade serão revalidados pelo VendeWeb.';
  case 'order': return 'Para acompanhar um pedido, use a confirmação e o link privado recebidos ao finalizar a compra, ou solicite atendimento humano. Não envie senha, dados bancários ou comprovante aqui. Uma mensagem dizendo que pagou não confirma o recebimento.';
  case 'human': return 'Vou solicitar atendimento à loja. O histórico continuará disponível nesta conversa.';
  default: return 'Olá! Posso ajudar a consultar o catálogo e as orientações publicadas da loja. Você também pode escolher os itens pelo catálogo ou pedir atendimento humano. Como posso ajudar?';
 }
}
/** Only approved tool output is rendered. Free-form model prose is never shown. */
export function parseSupportIntent(result:unknown,facts:SupportFacts):SupportIntent {
 const value=result as {steps?:Array<{type?:string;name?:string;arguments?:unknown}>};
 const calls=value?.steps?.filter(step=>step.type==='function_call');
 if(calls?.length!==1||calls[0].name!=='route_support')throw Error('INVALID_AI_RESPONSE');
 let args=calls[0].arguments;
 if(typeof args==='string')args=JSON.parse(args);
 const intent=args as SupportIntent;
 if(!intent||!['catalog','knowledge','checkout','order','human','hello'].includes(intent.kind))throw Error('INVALID_AI_INTENT');
 if(intent.ids!==undefined&&(!Array.isArray(intent.ids)||intent.ids.length>8||intent.ids.some(id=>typeof id!=='string')))throw Error('INVALID_AI_IDS');
 const allowed=new Set((intent.kind==='knowledge'?facts.knowledge:facts.products).map(item=>item.id));
 if(intent.ids?.some(id=>!allowed.has(id)))throw Error('UNKNOWN_AI_FACT');
 return intent;
}
