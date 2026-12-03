import { useState } from 'react';
import { BUSINESS_SEGMENTS, type BusinessSegment } from '../../segments/businessSegments';
import { PROPOSED_MONTHLY_CENTS_BY_SEGMENT, quoteSegmentMonthlyPrice } from '../../segments/segmentPricing';
import { currency } from '../../utils/format';

export function SegmentPricingPreview({ currentSegment }: { currentSegment: BusinessSegment }) {
  const [selected, setSelected] = useState<BusinessSegment[]>([currentSegment]);
  const quote = quoteSegmentMonthlyPrice(selected);

  return (
    <details className="admin-card plan-comparison-details">
      <summary>
        <strong>Simular mensalidade por ramo</strong>
        <span>Confira valores propostos e combine ramos para estimar uma única mensalidade</span>
      </summary>
      <fieldset>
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
      <p>A estimativa usa o maior preço entre os ramos selecionados. A simulação não modifica a assinatura nem gera cobrança.</p>
    </details>
  );
}
