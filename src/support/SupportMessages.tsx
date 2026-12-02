import type { SupportMessage, SupportState } from '../services/customerSupportApi';

export const supportStateLabel:Record<SupportState,string>={bot:'Atendimento automático',waiting:'Aguardando a loja',human:'Atendimento com a loja',closed:'Atendimento encerrado'};
export function SupportMessages({messages}:{messages:SupportMessage[]}){
  return messages.length ? <ol className="support-messages" aria-label="Histórico da conversa">{messages.map(message=><li key={message.id} className={`support-message support-message--${message.sender}`}><strong>{message.sender==='customer'?'Cliente':message.sender==='store'?'Loja · atendimento humano':message.sender==='assistant'?'Assistente automático':'Sistema'}</strong><p>{message.body}</p><time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</time></li>)}</ol> : <p className="support-empty">A conversa está pronta. Escreva sua dúvida para começar.</p>;
}
