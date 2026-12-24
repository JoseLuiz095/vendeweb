import PartnershipReport from './PartnershipReport';
import { useEffect, useState } from 'react';
import { campaignVisitsReport, type CampaignVisits } from './campaignVisitsApi';
import { downloadCsv } from '../utils/exportCsv';
import { currency } from '../utils/format';

const day = (date: Date) => date.toISOString().slice(0, 10);
const dayMs = 86_400_000;

export default function CampaignVisitsPanel({ store }: { store: string }) {
  const [from, setFrom] = useState(() => day(new Date(Date.now() - 30 * dayMs)));
  const [to, setTo] = useState(() => day(new Date()));
  const [report,setReport]=useState<{key:string;data:CampaignVisits}|null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [campaign,setCampaign]=useState('');

  const requestKey=JSON.stringify([store,from,to,revision]);
  const result=report?.key===requestKey?report.data:null;
  useEffect(() => {
    let live = true;
    setReport(null);
    setCampaign('');
    setError('');
    const start = Date.parse(from + 'T00:00:00Z');
    const end = Date.parse(to + 'T00:00:00Z') + dayMs;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end || end - start > 366 * dayMs) {
      setLoading(false);
      setError('Escolha datas em ordem, com até 366 dias.');
      return;
    }
    setLoading(true);
    void campaignVisitsReport(store, new Date(start).toISOString(), new Date(end).toISOString())
      .then((next) => {
        if (!Array.isArray(next?.items) || next.scope !== 'checkout_campaign') throw new Error('Resposta de campanhas inválida.');
        if (live) setReport({key:requestKey,data:next});
      })
      .catch(() => { if (live) setError('Não foi possível consultar as métricas de campanha.'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [store, from, to, requestKey]);

  const rows=result?.items.filter(item=>!campaign||item.id===campaign)||[];
  const exportReport=()=>{
    if(!result||!rows.length)return;
    downloadCsv(`campanhas-${from}-${to}.csv`,
      ['Campanha','De (UTC)','Até (UTC, inclusive)','Sessões únicas','Visitas identificadas','Vendas pagas','Confirmações revertidas','Receita (BRL)'],
      rows.map(item=>[item.title,from,to,item.sessions,item.session_days,item.paid,item.reversed,item.revenue]));
  };
  return <section className="business-card" aria-label="Visitas e vendas por campanha">
    <div className="business-card-heading">
      <h2>Visitas e vendas por campanha</h2>
      <button type="button" className="secondary-button" onClick={() => setRevision((value) => value + 1)}>Atualizar métricas</button>
    </div>
    <div className="business-form-grid">
      <label>De (dia UTC)<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
      <label>Até (dia UTC, incluído)<input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
    </div>
    <p className="business-muted">A última campanha aberta nesta loja e nesta aba vale por 30 minutos. Acesso direto conserva a origem durante esse prazo. Os pedidos entram pela data de criação e contam como venda após a confirmação do pagamento.</p>
    {loading && <p role="status">Consultando visitas e vendas…</p>}
    {error && <p role="alert">{error}</p>}
    {result && <>
      <p>{result.unattributed_orders} pedidos sem atribuição · {result.unattributed_paid} com pagamento confirmado</p>
      {result.items.length > 0&&<div className="business-form-grid">
        <label>Campanha<select aria-label="Filtrar campanha" value={campaign} onChange={e=>setCampaign(e.target.value)}><option value="">Todas</option>{result.items.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <button className="secondary-button" type="button" disabled={!rows.length} onClick={exportReport}>Baixar relatório CSV</button>
      </div>}
      {campaign&&rows.length===1&&<PartnershipReport key={campaign} item={rows[0]} from={from} to={to}/>}
      {rows.length ? <ul className="business-record-list">
        {rows.map((item) => <li key={item.id}>
          <strong>{item.title}</strong>
          <span>{item.sessions} sessões anônimas únicas · {item.session_days} visitas identificadas</span>
          <span>{item.paid} vendas pagas · {currency.format(item.revenue)}</span>
          <small>{item.reversed} confirmações revertidas ou canceladas</small>
        </li>)}
      </ul> : <p>Nenhuma campanha cadastrada nesta loja.</p>}
      <p className="business-muted">As visitas contam uma abertura por sessão, campanha e dia UTC. Limpar o navegador ou trocar de dispositivo gera outra sessão. Cancelamentos e recebimentos revertidos saem do total pago.</p>
    </>}
  </section>;
}
