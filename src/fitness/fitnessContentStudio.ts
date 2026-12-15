export type ContentRole='training'|'nutrition'|'general';
export type ContentFormat='notification'|'post'|'story'|'reel';
export type ContentIdea={id:string;topic:string;title:string;body:string;category:'commercial'|'training'|'nutrition';accent:string;icon:string};
const general:ContentIdea[]=[
 {id:'routine',topic:'Constância',title:'Um passo de cada vez',body:'Uma rotina sustentável vale mais que tentar fazer tudo de uma vez. Organize seu dia, respeite seus limites e converse com seu profissional quando precisar ajustar o acompanhamento.',category:'commercial',accent:'#c8eea6',icon:'01'},
 {id:'checkin',topic:'Acompanhamento',title:'Como foi sua semana?',body:'Reserve um momento para avaliar como se sentiu e anote o que facilitou ou dificultou sua rotina. Compartilhe suas dúvidas no próximo atendimento.',category:'commercial',accent:'#a9e6d4',icon:'02'},
 {id:'rest',topic:'Recuperação',title:'Descansar também importa',body:'Respeitar os intervalos e a recuperação faz parte de uma rotina de bem-estar. Se estiver com dificuldade de se recuperar, converse com o profissional que acompanha você.',category:'commercial',accent:'#f9d89a',icon:'03'},
 {id:'schedule',topic:'Organização',title:'Planeje sua próxima semana',body:'Confira os horários que funcionam para você, prepare o que precisa e combine as próximas etapas com seu profissional. Pequenas escolhas ajudam a manter a rotina.',category:'commercial',accent:'#ceccfb',icon:'04'},
 {id:'questions',topic:'Educação',title:'Sua dúvida merece atenção',body:'Nem toda dica que circula nas redes vale para todo mundo. Leve suas dúvidas ao profissional habilitado e informe-se antes de mudar sua rotina.',category:'commercial',accent:'#a9e6d4',icon:'05'},
 {id:'achievement',topic:'Motivação',title:'Valorize suas conquistas',body:'Reconheça o esforço de construir hábitos e os motivos que levaram você a iniciar seu acompanhamento. Evoluir não exige competir com outras pessoas.',category:'commercial',accent:'#c8eea6',icon:'06'},
 {id:'arrival',topic:'Boas-vindas',title:'Seu acompanhamento começa aqui',body:'Confira seu espaço no VendeWeb e organize suas dúvidas para o atendimento. Estamos juntos nesta jornada, respeitando seu ritmo.',category:'commercial',accent:'#f9d89a',icon:'07'},
 {id:'feedback',topic:'Retorno',title:'O seu feedback faz diferença',body:'Conte ao seu profissional como está a sua experiência. Assim vocês podem conversar sobre ajustes e manter o acompanhamento alinhado às suas necessidades.',category:'commercial',accent:'#ceccfb',icon:'08'},
];
const training:ContentIdea[]=[
 {id:'loads',topic:'Carga e execução',title:'Qualidade antes de quantidade',body:'Registre como executou os exercícios e como se sentiu. Não compare suas cargas com as de outras pessoas: converse com seu personal sobre sua evolução e o que faz sentido para você.',category:'training',accent:'#c8eea6',icon:'09'},
 {id:'training-log',topic:'Treino',title:'Seu registro ajuda seu personal',body:'Ao finalizar o treino, registre as séries que realizou e suas percepções. Essas informações ajudam seu personal a acompanhar o que aconteceu durante a sessão.',category:'training',accent:'#a9e6d4',icon:'10'},
 {id:'training-review',topic:'Revisão de ficha',title:'Dúvidas sobre a ficha?',body:'Consulte as instruções do treino atribuído e leve dúvidas sobre execução ou desconforto ao seu personal. Não altere sua ficha por conta própria.',category:'training',accent:'#f9d89a',icon:'11'},
 {id:'training-consistency',topic:'Rotina de treino',title:'Respeite seu ritmo',body:'Organize os horários do treino conforme as orientações recebidas. Se a rotina mudar ou você não conseguir realizar alguma atividade, informe seu personal.',category:'training',accent:'#ceccfb',icon:'12'},
];
const nutrition:ContentIdea[]=[
 {id:'meals',topic:'Alimentação',title:'Alimentação sem extremos',body:'Procure manter uma alimentação suficiente e variada. Se tiver dificuldade com sua rotina alimentar, converse com sua nutricionista em vez de seguir restrições de redes sociais.',category:'nutrition',accent:'#c8eea6',icon:'13'},
 {id:'water',topic:'Hidratação',title:'Observe sua rotina de água',body:'Registre como está sua rotina de hidratação e converse com sua nutricionista sobre suas necessidades individuais. Evite seguir metas genéricas sem orientação.',category:'nutrition',accent:'#a9e6d4',icon:'14'},
 {id:'food-plan',topic:'Plano alimentar',title:'Confira as opções orientadas',body:'Consulte as orientações e substituições cadastradas pela sua nutricionista. Se precisar mudar um alimento ou horário, leve isso ao acompanhamento.',category:'nutrition',accent:'#f9d89a',icon:'15'},
 {id:'eating-routine',topic:'Hábitos',title:'Planejamento com tranquilidade',body:'Organize os alimentos e horários que fazem parte da sua rotina. Não é necessário perseguir perfeição: procure ajuda da nutricionista se surgirem dificuldades.',category:'nutrition',accent:'#ceccfb',icon:'16'},
];
export const formats:Record<ContentFormat,{label:string;detail:string;width:number;height:number}>={
 notification:{label:'Notificação',detail:'Aviso curto para a caixa de entrada',width:1080,height:1080},
 post:{label:'Post',detail:'Legenda e arte vertical 4:5',width:1080,height:1350},
 story:{label:'Story',detail:'Texto e arte vertical 9:16',width:1080,height:1920},
 reel:{label:'Reels',detail:'Roteiro curto e capa 9:16',width:1080,height:1920},
};
export function ideasForRole(kind:ContentRole){return kind==='training'?[...training,...general]:kind==='nutrition'?[...nutrition,...general]:general}
export function brazilDay(date=new Date()){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);return ['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value||'').join('-')}
export function dateTimeBrazil(date:Date){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date);const get=(key:string)=>parts.find(p=>p.type===key)?.value||'';return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`}
export function scheduledIso(value:string){if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return null;const date=new Date(value+'-03:00');if(!Number.isFinite(date.getTime())||dateTimeBrazil(date)!==value)return null;return date.toISOString()}
export function nextMonday(now=new Date()){const current=new Date(brazilDay(now)+'T12:00:00Z');current.setUTCDate(current.getUTCDate()+((8-current.getUTCDay())%7||7));return current.toISOString().slice(0,10)}
export function planContent(kind:ContentRole,start:string,count:number,time:string,edition:number){
 const pool=ideasForRole(kind), day=new Date(start+'T12:00:00Z');
 if(!Number.isFinite(day.getTime())||day.toISOString().slice(0,10)!==start||!/^\d{2}:\d{2}$/.test(time))return [];
 return Array.from({length:Math.max(1,Math.min(6,count))},(_,index)=>{
  if(day.getUTCDay()===0)day.setUTCDate(day.getUTCDate()+1);
  const date=day.toISOString().slice(0,10),idea=pool[(edition*count+index)%pool.length];day.setUTCDate(day.getUTCDate()+1);
  return {...idea,date,time,dayLabel:new Intl.DateTimeFormat('pt-BR',{weekday:'long',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'))};
 });
}
export function contentText(idea:ContentIdea,format:ContentFormat){
 if(format==='story')return `Story 1 · ${idea.title}\nStory 2 · ${idea.body}\nStory 3 · Tem dúvidas? Converse com seu profissional.`;
 if(format==='reel')return `Abertura (0–3s): ${idea.title}\nMensagem: ${idea.body}\nEncerramento: Convide a pessoa a conversar com seu profissional.\nSugestão visual: fale para a câmera e use legendas legíveis.`;
 if(format==='post')return `${idea.title}\n\n${idea.body}\n\nCompartilhe suas dúvidas no acompanhamento.`;
 return `${idea.title}\n\n${idea.body}`;
}
