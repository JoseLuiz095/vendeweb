import CommercialCustomerLookup from './CommercialCustomerLookup';
import { CalendarDays, CheckCircle2, MapPin, MessageCircle, Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useStore } from '../../../contexts/StoreContext';
import { useToast } from '../../../contexts/ToastContext';
import { loadCommercialSuite, syncCommercialSuiteFromServer, updateCommercialSuite, type WorkAgendaItem } from '../../../services/commercialSuiteStore';
import { deliverySearchUrl } from '../../../utils/deliveryMaps';
import { createId } from '../../../utils/id';
import { getWhatsAppUrl } from '../../../utils/whatsapp';

export default function WorkAgendaTab() {
  const { settings } = useStore();
  const { showToast } = useToast();
  const [suite, setSuite] = useState(() => loadCommercialSuite(settings.id));
  useEffect(() => {
    void syncCommercialSuiteFromServer(settings.id).then(setSuite);
  }, [settings.id]);

  const [kind, setKind] = useState<WorkAgendaItem['kind']>('medicao');
  const [title, setTitle] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [address, setAddress] = useState('');
  const [scheduledAt, setScheduledAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [assignee, setAssignee] = useState('');

  const addItem = (e: FormEvent) => {
    e.preventDefault();
    const item: WorkAgendaItem = {
      id: createId(),
      kind,
      title: title.trim() || `${kind.toUpperCase()} · ${customerName.trim()}`,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim() || undefined,
      address: address.trim(),
      scheduledAt,
      assignee: assignee.trim() || undefined,
      status: 'scheduled',
    };
    const updated = updateCommercialSuite(settings.id, (cur) => ({
      ...cur,
      agenda: [item, ...cur.agenda],
    }));
    setSuite(updated);
    setTitle('');
    setCustomerName('');
    setCustomerPhone('');
    setAddress('');
    showToast('Compromisso agendado!', 'success');
  };

  const markStatus = (id: string, status: WorkAgendaItem['status']) => {
    const updated = updateCommercialSuite(settings.id, (cur) => ({
      ...cur,
      agenda: cur.agenda.map((a) => (a.id === id ? { ...a, status } : a)),
    }));
    setSuite(updated);
  };

  return (
    <div className="ops-stack">
      <form className="admin-card" onSubmit={addItem}>
        <div className="admin-card__header">
          <div>
            <span className="eyebrow">VIDRAÇARIA, SERRALHERIA &amp; SERVIÇOS</span>
            <h2>Agenda de Medições e Instalações</h2>
          </div>
          <CalendarDays size={20} />
        </div>
        <div className="form-grid">
          <label>
            Tipo
            <select value={kind} onChange={(e) => setKind(e.target.value as WorkAgendaItem['kind'])}>
              <option value="medicao">Medição</option>
              <option value="instalacao">Instalação</option>
              <option value="manutencao">Manutenção</option>
              <option value="visita">Visita técnica</option>
              <option value="entrega">Entrega</option>
            </select>
          </label>
          <label>Data e hora *<input type="datetime-local" required value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} /></label>
          <CommercialCustomerLookup key={settings.id} suite={suite} onSelect={c => { setCustomerName(c.name); setCustomerPhone(c.phone || ""); setAddress(c.address || ""); }} />
          <label>Cliente *<input required value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></label>
          <label>WhatsApp<input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} /></label>
          <label>Título / Obra<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Box banheiro suíte" /></label>
          <label>Responsável<input value={assignee} onChange={(e) => setAssignee(e.target.value)} placeholder="Ex.: Equipe 1" /></label>
          <label className="full">Endereço completo da obra *<input required value={address} onChange={(e) => setAddress(e.target.value)} /></label>
        </div>
        <button type="submit" className="primary-button" style={{ marginTop: 10 }}>
          <Plus size={16} />Agendar compromisso
        </button>
      </form>

      <section className="admin-card">
        <h2>Compromissos ({suite.agenda.length})</h2>
        {suite.agenda.length === 0 ? (
          <p className="analytics-empty">Nenhum compromisso agendado.</p>
        ) : (
          <div className="ops-stack">
            {suite.agenda.map((a) => (
              <article key={a.id} className="ops-alert-row">
                <div>
                  <strong>{a.title} · {a.customerName}</strong>
                  <p>
                    {new Date(a.scheduledAt).toLocaleString('pt-BR')} · {a.address}
                    {a.assignee ? ` · Resp.: ${a.assignee}` : ''}
                  </p>
                </div>
                <div className="ops-toolbar" style={{ margin: 0 }}>
                  {a.address && (
                    <a className="secondary-button compact-button" href={deliverySearchUrl(a.address)} target="_blank" rel="noreferrer">
                      <MapPin size={14} />Maps
                    </a>
                  )}
                  {a.customerPhone && (
                    <a
                      className="secondary-button compact-button"
                      href={getWhatsAppUrl(a.customerPhone, `Olá ${a.customerName}! Confirmando nossa ${a.kind} (${a.title}) para ${new Date(a.scheduledAt).toLocaleString('pt-BR')} no endereço: ${a.address}.`)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <MessageCircle size={14} />WhatsApp
                    </a>
                  )}
                  {a.status === 'scheduled' ? (
                    <button type="button" className="primary-button compact-button" onClick={() => markStatus(a.id, 'done')}>
                      <CheckCircle2 size={14} />Concluir
                    </button>
                  ) : (
                    <span className="ops-pill is-ok">Concluído</span>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
