import { billingApi, type SegmentRenewalSelection } from '../../services/billingApi';
import { useEffect, useState } from 'react';
import { BUSINESS_SEGMENTS, type BusinessSegment } from '../../segments/businessSegments';
import { PROPOSED_MONTHLY_CENTS_BY_SEGMENT, quoteSegmentMonthlyPrice } from '../../segments/segmentPricing';
import { currency } from '../../utils/format';

export function SegmentPricingPreview({ storeId, currentSegment }: { storeId: string; currentSegment: BusinessSegment }) {
  const [selected, setSelected] = useState<BusinessSegment[]>([currentSegment]);
  const [contract, setContract] = useState<SegmentRenewalSelection | null>(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!storeId) return;
    let active = true;
    void billingApi.getSegmentRenewal(storeId).then(value => {
      if (!active || !value || !Array.isArray(value.activeSegments)) return;
      setContract(value);
      setSelected(value.nextSegments ?? value.activeSegments);
    }).catch(() => {
      if (active) setError('Não foi possível consultar o agendamento de ramos.');
    });
    return () => { active = false; };
  }, [storeId]);

  async function schedule() {
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      const value = await billingApi.scheduleSegmentRenewal(storeId, selected);
      setContract(value);
      setFeedback(`Próxima renovação agendada por ${currency.format(value.monthlyCents / 100)}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível agendar a troca de ramos.');
    } finally {
      setSaving(false);
    }
  }

  const quote = quoteSegmentMonthlyPrice(selected);

  return (
    <details className="admin-card plan-comparison-details">
      <summary>
        <strong>{contract ? 'Ramos da assinatura' : 'Simular mensalidade por ramo'}</strong>
        <span>Confira valores propostos e combine ramos para estimar uma única mensalidade</span>
      </summary>
      <fieldset disabled={saving}>
        <legend>Ramos da loja</legend>
        <ul>{BUSINESS_SEGMENTS.map(({ id, label }) => (
          <li key={id}><label>
            <input
              type="checkbox"
              checked={selected.includes(id)}
              onChange={event => {
                const checked = event.currentTarget.checked;
                setSelected(previous => checked ? [...previous, id] : previous.filter(segment => segment !== id));
              }}
            />
            {' '}{label} · {currency.format(PROPOSED_MONTHLY_CENTS_BY_SEGMENT[id] / 100)}/mês
          </label></li>
        ))}</ul>
      </fieldset>
      <p role="status">
        {quote ? <>
          <strong>Mensalidade estimada {currency.format(quote.monthlyCents / 100)}</strong>
          {' · '}{BUSINESS_SEGMENTS.filter(segment => quote.highestPricedSegments.includes(segment.id)).map(segment => segment.label).join(', ')}
        </> : 'Selecione pelo menos um ramo para calcular a mensalidade.'}
      </p>
      {contract ? <>
        <p>A troca vale na próxima renovação, depois da confirmação do pagamento.</p>
        <p>Ramos ativos · {BUSINESS_SEGMENTS.filter(segment => contract.activeSegments.includes(segment.id)).map(segment => segment.label).join(', ')}</p>
        {contract.nextSegments && <p>Próxima renovação · {BUSINESS_SEGMENTS.filter(segment => contract.nextSegments?.includes(segment.id)).map(segment => segment.label).join(', ')}</p>}
        <button type="button" className="primary-button" disabled={!quote || saving} onClick={() => void schedule()}>
          {saving ? 'Agendando…' : 'Agendar para a próxima renovação'}
        </button>
      </> : <p>A estimativa usa o maior preço selecionado e serve para comparar combinações.</p>}
      {feedback && <p role="status">{feedback}</p>}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
