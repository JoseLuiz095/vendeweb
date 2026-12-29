import { useId, useRef, useState, type Dispatch, type FormEventHandler, type ReactNode, type SetStateAction } from 'react';
import { ArrowLeft, ArrowRight, Box, Calculator, Check, ClipboardCheck, Paperclip, UserRound } from 'lucide-react';
import { moduleMoney } from '../modules/calculator';
import './printing-quote.css';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';

type Draft = { customer_name: string; customer_phone: string; quantity: number; size: string; material: string; color: string; due_at: string; notes: string; status: string; final: string };
type Props = { form: Draft; setForm: Dispatch<SetStateAction<Draft>>; description: string; setDescription: (value: string) => void; onQuantityChange: (value: number) => void; editing: boolean; busy: boolean; onSubmit: FormEventHandler<HTMLFormElement>; importTools?: ReactNode; calculator: ReactNode; productionTools?: ReactNode };
const steps = [
  { label: 'Cliente e peça', icon: UserRound, title: 'O que vamos imprimir?', help: 'Identifique o cliente e descreva a encomenda. Os campos desta etapa são obrigatórios, exceto a descrição.' },
  { label: 'Calcular preço', icon: Calculator, title: 'Como deseja definir o preço?', help: 'Use o arquivo do projeto e a calculadora, ou informe o valor por peça na revisão. Esta etapa é opcional.' },
  { label: 'Preparar produção', icon: Box, title: 'Organize a previsão do lote', help: 'Confira materiais e tempo. O orçamento não registra consumo no estoque.' },
  { label: 'Conferir e salvar', icon: ClipboardCheck, title: 'Confira antes de salvar', help: 'Revise prazo, situação e valor. Você pode salvar um orçamento sem preço fechado.' },
];

// shared_future: apresentação exclusiva da oficina 3D; contratos e cálculo permanecem no fluxo existente.
export default function PrintingQuoteForm({ form, setForm, description, setDescription, onQuantityChange, editing, busy, onSubmit, importTools, calculator, productionTools }: Props) {
  const [step, setStep] = useState(0);
  const [validationError, setValidationError] = useState('');
  const root = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const update = (key: keyof Draft, value: string) => { setValidationError(''); setForm(current => ({ ...current, [key]: value })); };
  const go = (index: number) => { setStep(index); requestAnimationFrame(() => heading.current?.focus()); };
  const next = () => {
    if (step === 1) { go(2); return; }
    const controls = root.current?.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[data-quote-step="${step}"] input, [data-quote-step="${step}"] select`);
    if (controls) for (const control of controls) if (!control.reportValidity()) return;
    go(Math.min(3, step + 1));
  };
  const cents = form.final === '' ? null : Math.round(Number(form.final) * 100);
  const total = cents === null ? null : cents * form.quantity;
  const priceValid = total !== null && Number.isSafeInteger(total) && total >= 0;
  return <form ref={root} className="p3-quote" aria-label="Orçamento personalizado" onSubmit={event => { if (step !== 3) { event.preventDefault(); next(); } else if (!busy) onSubmit(event); else event.preventDefault(); }} onInvalidCapture={event => {
    event.preventDefault();
    const target = event.target as HTMLInputElement;
    setValidationError(`Revise o campo ${target.closest('label')?.firstChild?.textContent || 'obrigatório'}: ${target.validationMessage}`);
    const panel = target.closest<HTMLElement>('[data-quote-step]');
    if (panel) { setStep(Number(panel.dataset.quoteStep)); requestAnimationFrame(() => { target.focus(); }); }
  }}>
    <nav aria-label="Etapas do orçamento" className="p3-quote-steps">{steps.map(({label, icon: Icon}, index) => <button key={label} type="button" disabled={busy} aria-current={index === step ? 'step' : undefined} aria-controls={`${id}-panel-${index}`} onClick={() => go(index)}><span><Icon size={18} aria-hidden="true"/></span><small>{index + 1}. {label}</small></button>)}</nav>
    <header className="p3-quote-heading"><span>ETAPA {step + 1} DE 4</span><h3 ref={heading} tabIndex={-1}>{steps[step].title}</h3><p>{steps[step].help}</p></header>
    {validationError && <p role="alert" className="p3-quote-note">{validationError}</p>}
    <div id={`${id}-panel-0`} data-quote-step="0" hidden={step !== 0}>
      <fieldset className="p3-quote-section"><legend><UserRound size={18} aria-hidden="true"/> Quem está pedindo?</legend><div className="module-grid">
        <label>Cliente ou empresa<input required readOnly={editing} minLength={2} maxLength={120} autoComplete="name" placeholder="Ex.: Ana Souza" value={form.customer_name} onChange={e => update('customer_name', e.target.value)}/></label>
        <label>WhatsApp<input required readOnly={editing} type="tel" autoComplete="tel" placeholder="Ex.: (11) 99999-9999" value={form.customer_phone} onChange={e => update('customer_phone', e.target.value)}/></label>
      </div>{editing && <p>Os dados de contato não podem ser alterados nesta edição.</p>}</fieldset>
      <fieldset className="p3-quote-section"><legend><Box size={18} aria-hidden="true"/> Detalhes da peça</legend>
        <label>Descrição da peça / projeto (opcional)<input maxLength={300} placeholder="Ex.: 20 chaveiros com o nome da empresa" value={description} onChange={e => setDescription(e.target.value)}/></label>
        <div className="module-grid"><label>Quantidade de peças<input required type="number" min="1" max="100000" step="1" value={form.quantity} onChange={e => onQuantityChange(Number(e.target.value))}/><small>Alterar a quantidade limpa o preço aplicado. Reconfira o arquivo e o cálculo.</small></label>
          <label>Tamanho / dimensões<input required placeholder="Ex.: 5 × 3 × 0,5 cm" value={form.size} onChange={e => update('size', e.target.value)}/><small>Informe as medidas e a unidade (cm ou mm).</small></label>
          <label>Material<input required placeholder="Ex.: PLA, PETG ou resina" value={form.material} onChange={e => update('material', e.target.value)}/></label>
          <label>Cor<input required placeholder="Ex.: azul e branco" value={form.color} onChange={e => update('color', e.target.value)}/></label>
        </div>
      </fieldset>
    </div>
    <div id={`${id}-panel-1`} data-quote-step="1" hidden={step !== 1}>
      <fieldset className="p3-quote-costs" disabled={step !== 1 || busy}>
      {importTools && <SmoothCollapse className="p3-quote-tool" variant="bare" keepMounted title={<><Paperclip size={19} aria-hidden="true"/><span><strong>Trazer dados do arquivo</strong><small>Importe peso e tempo do arquivo fatiado, ou visualize um STL.</small></span></>}><p>A quantidade atual é de <strong>{form.quantity} peças</strong>. Os totais da mesa serão divididos por essa quantidade para calcular o preço por peça. Confira se corresponde ao arquivo.</p>{importTools}</SmoothCollapse>}
      <SmoothCollapse className="p3-quote-tool" variant="bare" defaultOpen keepMounted title={<><Calculator size={19} aria-hidden="true"/><span><strong>Calcular preço sugerido</strong><small>Use peso, tempo e custos da loja. Confira e aplique o resultado.</small></span></>}>{calculator}</SmoothCollapse>
      </fieldset>
      <p className="p3-quote-note">Já sabe quanto cobrar? Continue até “Conferir e salvar” e informe o preço por unidade.</p>
    </div>
    <div id={`${id}-panel-2`} data-quote-step="2" hidden={step !== 2}>{productionTools || <p>A preparação pode ser conferida depois na fila de produção.</p>}<p className="p3-quote-note">Ao aprovar, será criado um trabalho aguardando produção. Se ele já existir, ajuste sua preparação na lista de produção.</p></div>
    <div id={`${id}-panel-3`} data-quote-step="3" hidden={step !== 3}>
      <section className="p3-quote-review" aria-label="Dados para conferência"><h4>{description || 'Projeto personalizado'}</h4><p>{form.customer_name || 'Cliente não informado'} · {form.quantity} peças</p><p>{[form.size, form.material, form.color].filter(Boolean).join(' · ') || 'Complete os detalhes da peça na primeira etapa.'}</p><button type="button" className="button" onClick={() => go(0)}>Editar cliente e peça</button></section>
      <div className="module-grid"><label>Prazo de entrega<input required type="datetime-local" value={form.due_at} onChange={e => update('due_at', e.target.value)}/></label><label>Situação<select value={form.status} onChange={e => update('status', e.target.value)}><option value="quote">Orçamento</option><option value="artwork_whatsapp">Arte pelo WhatsApp</option><option value="approved">Aprovado</option><option value="rejected">Recusado</option><option value="completed">Concluído</option></select></label></div>
      {form.status === 'approved' && <p className="p3-quote-note">Salvar como aprovado cria um trabalho aguardando produção, sem baixar material.</p>}
      <label>Preço final por unidade (R$)<input type="number" min="0" step="0.01" placeholder="Deixe vazio se ainda não definiu" value={form.final} onChange={e => update('final', e.target.value)}/><small>Valor de uma peça. O total considera as {form.quantity} peças.</small></label>
      <label>Observações (opcional)<textarea maxLength={2000} placeholder="Ex.: enviar uma foto para aprovação antes de imprimir." value={form.notes} onChange={e => update('notes', e.target.value)}/></label>
      <p className="p3-quote-note"><Paperclip size={18} aria-hidden="true"/> Depois de salvar, anexe fotos e modelos na área “Arquivos do projeto” do orçamento.</p>
    </div>
    <aside className="p3-quote-total" aria-label="Resumo do orçamento"><div><span>{form.quantity} {form.quantity === 1 ? 'peça' : 'peças'}</span><small>{cents === null ? 'Preço ainda não definido' : `${moduleMoney(cents)} por unidade`}</small></div><div><span>Total do orçamento</span><strong aria-live="polite">{priceValid ? moduleMoney(total!) : 'A definir'}</strong></div></aside>
    <footer className="p3-quote-footer"><button type="button" className="button" disabled={step === 0 || busy} onClick={() => go(step - 1)}><ArrowLeft size={17} aria-hidden="true"/> Voltar</button>{step < 3 ? <button type="button" className="button button-primary" disabled={busy} onClick={next}>Continuar <ArrowRight size={17} aria-hidden="true"/></button> : <button type="submit" className="button button-primary" disabled={busy}><Check size={17} aria-hidden="true"/>{busy ? 'Salvando…' : editing ? 'Atualizar orçamento' : 'Salvar orçamento'}</button>}</footer>
  </form>;
}
