import { useState } from 'react';
import { useStore } from '../contexts/StoreContext';
import { PLATFORM_URL } from '../lib/brand';
import { getBusinessSegment } from '../segments/businessSegments';
import { publicStorefrontUrl } from '../utils/storefrontRoute';

const guides: Record<string, string> = {
  food: 'Confira horário, ponto de retirada, disponibilidade e adicionais. Encaminhe para o checkout da loja.',
  confectionery: 'Confira o prazo e as opções da encomenda. Use o tamanho ou a gramatura cadastrada.',
  printing3d: 'Peça a referência ou o arquivo pelo fluxo de personalizados. Use o orçamento da oficina para confirmar material, preço e prazo.',
  rentals: 'Confira equipamento, período e disponibilidade. Quando a loja exigir sinal, confirme a reserva pelo fluxo de locação.',
  fitness: 'Apresente apenas ofertas publicadas. Use a área do aluno para fichas e o fluxo de agenda para consultas. Encaminhe orientações clínicas ao profissional.',
  personal: 'Use as ofertas, a agenda e a área do aluno. O profissional responsável orienta e libera o conteúdo.',
  nutrition: 'Use a agenda para consultas e preserve o acesso privado às fichas. O profissional responsável orienta e libera o conteúdo.',
};

export function SupportGuide({ storeId }: { storeId: string }) {
  const { settings } = useStore();
  const [feedback, setFeedback] = useState('');
  if (settings.id !== storeId || !settings.slug) return <p role="status">Carregando dados da loja…</p>;
  const segment = getBusinessSegment(settings.visualTheme).id;

  return <section className="support-context" aria-labelledby="support-guide-title">
    <h2 id="support-guide-title">Guia do atendimento</h2>
    <p>Confirme o que o cliente procura, consulte os dados da loja e encaminhe ao produto, serviço ou pedido. Confira valores, disponibilidade e status no VendeWeb. Se faltar informação, assuma a conversa.</p>
    <p>{guides[segment] ?? 'Mostre as opções publicadas na vitrine. Para serviços, use a agenda da loja quando estiver habilitada.'}</p>
    <p>Use <strong>Conhecimento da loja</strong> para adaptar orientações e políticas. Publique as respostas aprovadas para uso automático e mantenha as instruções da equipe como internas.</p>
    <h3>Links para mensagens e bots</h3>
    <p>Cole o link de atendimento na resposta automática do WhatsApp ou do Instagram. O cliente abre a vitrine com o chat. Use o link da vitrine quando ele preferir comprar direto.</p>
    <ul>{(['whatsapp', 'instagram', 'vitrine'] as const).map(channel => {
      const url = new URL(publicStorefrontUrl(settings.slug, PLATFORM_URL));
      if (channel !== 'vitrine') {
        url.searchParams.set('atendimento', '1');
        url.searchParams.set('canal', channel);
      }
      const name = { whatsapp: 'WhatsApp', instagram: 'Instagram', vitrine: 'Vitrine' }[channel];
      return <li key={channel}><a href={url.href} target="_blank" rel="noreferrer">{name}</a>{' '}
        <button type="button" className="secondary-button" onClick={async () => {
          try { await navigator.clipboard.writeText(url.href); setFeedback(`Link de ${name} copiado.`); }
          catch { setFeedback('Abra o link e copie o endereço do navegador.'); }
        }}>Copiar link de {name}</button>
      </li>;
    })}</ul>
    <p role="status">{feedback}</p>
  </section>;
}
