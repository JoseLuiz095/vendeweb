import { InfoHint } from '../../components/ui/InfoHint';
import './orders-settings-navigation.css';
import StoreNameField from '../../components/admin/StoreNameField';
import { assertStoreNameAvailable } from '../../services/storeIdentityApi';
import { cleanStoreName, storeNameValidation } from '../../utils/storeName';
import StoreAppearanceEditor from '../../components/admin/StoreAppearanceEditor';
import ReceiptContactsSettings from '../../components/admin/ReceiptContactsSettings';
import CounterSalesSettings from '../../components/admin/CounterSalesSettings';
import { ArrowDown, ArrowUp, Banknote, ChevronDown, Clock3, CreditCard, ImagePlus, Info, QrCode, RotateCcw, Store, Truck, Bell, MessageCircle, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { SmoothCollapse } from '../../components/ui/MotionPrimitives';
import { Link, useLocation } from 'react-router-dom';
import { ImageWithFallback } from '../../components/ui/ImageWithFallback';
import { ErrorState, LoadingState } from '../../components/ui/AsyncState';
import { useStore } from '../../contexts/StoreContext';
import { useToast } from '../../contexts/ToastContext';
import type { PaymentMethod, StoreSettings } from '../../types';
import { buildPixCopyPasteWithAmount } from '../../utils/pix';
import { formatOpeningSchedule, openingDayName } from '../../utils/storeHours';
import { PasswordChangeCard } from '../../components/admin/PasswordChangeCard';
import { FloatingSaveBar } from '../../components/admin/FloatingSaveBar';
import { planHasFeature } from '../../utils/plan';
import { DEFAULT_CUSTOMER_MESSAGE_TEMPLATES, ensureCustomerMessageVariables, insertCustomerMessageVariable, normalizeCustomerMessageTemplates } from '../../utils/customerSales';
import { DEFAULT_STORE_VISUAL_THEME, isStoreVisualColor } from '../../utils/storeVisualTheme';
import { pwaPushStatus, requestPwaNotificationPermission, showPwaNotification, subscribeToPwaPush } from '../../services/pwaNotifications';
import { useAuth } from '../../contexts/AuthContext';
import { useStockMode } from '../../hooks/useStockMode';
import { stockModeApi } from '../../services/stockModeApi';
import { getBusinessSegment, resolveBusinessTheme } from '../../segments/businessSegments';

type SettingsField = { sectionId: string; section: string; label: string; description: string; target: HTMLLabelElement };

const normalizeSearch = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const isDoceLuaStore = (store: Pick<StoreSettings, 'slug' | 'name'>) =>
  `${store.slug} ${store.name}`.toLowerCase().replace(/[^a-z0-9]/g, '').includes('docelua');

const cloneSettingsForForm = (settings: StoreSettings) => {
  const next = structuredClone(settings);
  if (!isDoceLuaStore(next) && next.visualTheme.preset === 'doce_lua') next.visualTheme = { ...DEFAULT_STORE_VISUAL_THEME, businessSegment:next.visualTheme.businessSegment };
  next.visualTheme = resolveBusinessTheme(next.visualTheme);
  return next;
};

export default function SettingsAdmin() {
  const location = useLocation();
  const { settings, saveSettings, resetDemo, uploadStoreAsset, dataMode, loading, error, reloadAdmin, planUsage } = useStore();
  const { user, membership } = useAuth();
  const { showToast } = useToast();
  const {enabled:multiLocation,error:stockModeError,loading:stockModeLoading,reload:reloadStockMode}=useStockMode(membership?.storeId||'');
  const [changingStockMode,setChangingStockMode]=useState(false);
  const [form, setForm] = useState<StoreSettings>(() => cloneSettingsForForm(settings));
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [settingsQuery, setSettingsQuery] = useState('');
  const [fields, setFields] = useState<SettingsField[]>([]);
  const highlightTimer = useRef<number | undefined>(undefined);
  const [selectedSection, setSelectedSection] = useState<string | null>(null);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({ identity: false, stock: true, contacts: true, receipts: true, password: true, service: true, alerts: true, growth: true, messages: true, confirm: true, pix: true, card: true, cash: true, order: true });
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [orderTemplatesOpen, setOrderTemplatesOpen] = useState(true);
  const [relTemplatesOpen, setRelTemplatesOpen] = useState(false);
  const [messageCursor, setMessageCursor] = useState<{ key: keyof NonNullable<StoreSettings['messageTemplates']>; start: number; end: number }>({ key: 'received', start: 0, end: 0 });
  const canCustomBanner = planHasFeature(planUsage.plan, 'custom_banner');
  const canUseDoceLua = isDoceLuaStore(form);
  const businessProfile = getBusinessSegment(form.visualTheme);
  const isPrinting3d = businessProfile.id === 'printing3d';
  const messageTemplates = normalizeCustomerMessageTemplates(form.messageTemplates);
  const pristineSettings = useMemo(() => cloneSettingsForForm(settings), [settings]);
  const hasUnsavedChanges = Boolean(logoFile || coverFile) || JSON.stringify(form) !== JSON.stringify(pristineSettings);
  const pushStatus = pwaPushStatus();
  const toggleSection = (id: string) => {
    setSelectedSection(collapsedSections[id] ? id : null);
    setCollapsedSections((current) => ({ ...current, [id]: !current[id] }));
  };
  const settingsGroups = [
    { label: 'Loja e atendimento', items: [{ id: 'identity', label: 'Dados e visual', icon: Store, terms: 'logo nome endereço funcionamento horário aparência cores' }, { id: 'service', label: 'Pedidos e entregas', icon: Truck, terms: isPrinting3d ? 'retirada agendamento entrega prazo produção sociedade sócio divisão filamento' : 'retirada agendamento preparo delivery' }, { id: 'stock', label: 'Estoque', icon: Store, terms: 'locais depósitos' }] },
    { label: 'Recebimento das vendas', items: [{ id: 'counter', label: 'Venda presencial', icon: Store, terms: 'evento ponto conferencia contagem sobras dinheiro pix sem pedido' }, { id: 'confirm', label: 'Confirmação manual', icon: Banknote, terms: 'pagamento' }, { id: 'pix', label: 'Pix', icon: QrCode, terms: 'pagamento chave copia e cola conta banco notificação extrato recebimento' }, { id: 'card', label: 'Cartão', icon: CreditCard, terms: 'pagamento maquininha' }, { id: 'cash', label: 'Dinheiro', icon: Banknote, terms: 'pagamento troco' }, { id: 'order', label: 'Ordem no checkout', icon: CreditCard, terms: 'sequência pagamento' }] },
    { label: 'Comunicação e conta', items: [{ id: 'contacts', label: 'WhatsApp da loja', icon: MessageCircle, terms: 'telefone contato' }, { id: 'receipts', label: 'Destinos de comprovantes', icon: MessageCircle, terms: 'whatsapp telefone contato ponto retirada' }, { id: 'alerts', label: 'Notificações', icon: Bell, terms: 'alertas push' }, { id: 'messages', label: 'Mensagens', icon: MessageCircle, terms: 'modelos conversa' }, { id: 'growth', label: 'Vendas e relacionamento', icon: Sparkles, terms: 'marketing' }, { id: 'password', label: 'Senha da conta', icon: Store, terms: 'segurança alterar acesso' }] },
  ];
  const searchTerms = normalizeSearch(settingsQuery).split(/\s+/).filter(Boolean);
  const availableGroups = settingsGroups.map(group => ({ ...group, items: group.items.filter(item =>
    item.id !== 'stock' || ['food','confectionery','retail','florist','rentals','printing3d'].includes(businessProfile.id)
  ) })).filter(group => group.items.length > 0);
  const matchingGroups = availableGroups.map(group => ({ ...group, items: group.items.filter(item =>
    searchTerms.every(term => normalizeSearch(`${group.label} ${item.label} ${item.terms}`).includes(term))
  ) })).filter(group => group.items.length > 0);
  const fieldResults = fields.filter(field => {
    const aliases = field.label === 'Aceitar pedidos fora do horário' ? 'pedido agendado pedidos agendados horario futuro loja fechada' : '';
    const text = normalizeSearch(`${field.section} ${field.label} ${field.description} ${aliases}`);
    return searchTerms.length > 0 && searchTerms.every(term => text.includes(term));
  });
  useEffect(() => {
    if (loading || error) return;
    const sections: Array<[string, string]> = [
      ['counter', 'Venda presencial'], ['identity', 'Dados do estabelecimento'], ['service', 'Pedido e recebimento'], ['stock', 'Estoque'],
      ['contacts', 'Telefones para contato e comprovantes'], ['receipts', 'Destinos dos comprovantes'],
      ['alerts', 'Notificações do painel'], ['messages', 'Mensagens programadas'], ['growth', 'Vendas e relacionamento'],
      ['confirm', 'Confirmação manual'], ['pix', 'PIX'], ['card', 'Cartão'], ['cash', 'Dinheiro'],
      ['order', 'Ordem no checkout'], ['password', 'Senha da conta'],
    ];
    const roots = sections.flatMap(([id, section]) => {
      const root = document.getElementById(`settings-${id}`);
      return root ? [{ id, section, root }] : [];
    });
    const indexFields = () => {
      const next: SettingsField[] = [];
      for (const { id, section, root } of roots) {
        for (const target of root.querySelectorAll<HTMLLabelElement>('label')) {
          const control = target.control || target.querySelector('input, select, textarea');
          if (!control || (control instanceof HTMLInputElement && control.type === 'hidden') || target.closest('[hidden], [aria-hidden="true"]')) continue;
          const copy = target.cloneNode(true) as HTMLElement;
          copy.querySelectorAll('input, select, textarea, button, svg, small').forEach(node => node.remove());
          const label = (copy.textContent || '').replace(/\s+/g, ' ').trim();
          if (!label) continue;
          const description = Array.from(target.querySelectorAll('small')).map(node => node.textContent || '').join(' ');
          next.push({ sectionId: id, section, label, description, target });
        }
      }
      setFields(previous => previous.length === next.length && previous.every((item, index) =>
        item.target === next[index].target && item.label === next[index].label && item.description === next[index].description && item.section === next[index].section
      ) ? previous : next);
    };
    indexFields();
    const observer = new MutationObserver(indexFields);
    roots.forEach(({ root }) => observer.observe(root, { childList: true, subtree: true, characterData: true }));
    return () => observer.disconnect();
  }, [loading, error, businessProfile.id, settings.id]);
  useEffect(() => () => window.clearTimeout(highlightTimer.current), []);
  const goToSection = (id: string, field?: HTMLLabelElement) => {
    setSelectedSection(id);
    setCollapsedSections(current => ({ ...current, [id]: false }));
    if (field) {
      if (field.closest('.opening-hours-admin')) setScheduleOpen(true);
      if (field.closest('.settings-status-templates')) setOrderTemplatesOpen(true);
      if (field.closest('.settings-rel-templates')) setRelTemplatesOpen(true);
    }
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const destination = field?.isConnected ? field : document.getElementById(`settings-${id}`);
        if (!destination) return;
        if (field) {
          for (let parent = field.parentElement; parent; parent = parent.parentElement) {
            if (parent instanceof HTMLDetailsElement) parent.open = true;
          }
          document.querySelectorAll('.settings-field-highlight').forEach(node => node.classList.remove('settings-field-highlight'));
          field.classList.add('settings-field-highlight');
          window.clearTimeout(highlightTimer.current);
          highlightTimer.current = window.setTimeout(() => field.classList.remove('settings-field-highlight'), 4000);
          const control = field.control || field.querySelector<HTMLElement>('input, select, textarea');
          if (control instanceof HTMLElement && !control.matches(':disabled') && control.getClientRects().length) control.focus({ preventScroll: true });
          else { field.tabIndex = -1; field.focus({ preventScroll: true }); }
        }
        destination.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
      });
    });
  };
  useEffect(() => {
    if (loading || error || location.hash !== '#settings-pedidos-fora-horario') return;
    setSelectedSection('service');
    setCollapsedSections(current => ({ ...current, service: false }));
  }, [loading, error, location.hash, location.key]);
  useEffect(() => {
    if (loading || error || location.hash !== '#settings-pedidos-fora-horario' || collapsedSections.service) return;
    const frame = window.requestAnimationFrame(() => {
      const field = document.getElementById('settings-pedidos-fora-horario');
      field?.classList.add('settings-field-highlight');
      field?.scrollIntoView({ behavior: 'auto', block: 'center' });
      field?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
      window.clearTimeout(highlightTimer.current);
      highlightTimer.current = window.setTimeout(() => field?.classList.remove('settings-field-highlight'), 4000);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [loading, error, location.hash, location.key, collapsedSections.service]);
  useEffect(() => {
    if (loading || error || location.hash !== '#settings-pix') return;
    setSelectedSection('pix');
    setCollapsedSections(current => ({ ...current, pix: false }));
    const frame = window.requestAnimationFrame(() => document.getElementById('settings-pix')?.scrollIntoView({ block: 'start' }));
    return () => window.cancelAnimationFrame(frame);
  }, [loading, error, location.hash, location.key]);
  const sectionToggle = (id: string, label: string) => <button type="button" className="settings-section-toggle" onClick={() => toggleSection(id)} aria-expanded={!collapsedSections[id]}><span>{label}</span><ChevronDown size={17} /></button>;

  const draftScope = useRef({storeId:form.id,dirty:hasUnsavedChanges});
  draftScope.current={storeId:form.id,dirty:hasUnsavedChanges};
  useEffect(() => {
    if(draftScope.current.storeId===settings.id && draftScope.current.dirty)return;
    setForm(cloneSettingsForForm(settings));
  }, [settings]);
  const logoPreview = useMemo(() => logoFile ? URL.createObjectURL(logoFile) : form.logoUrl, [logoFile, form.logoUrl]);
  const coverPreview = useMemo(() => coverFile ? URL.createObjectURL(coverFile) : form.heroUrl, [coverFile, form.heroUrl]);
  useEffect(() => () => { if (logoFile) URL.revokeObjectURL(logoPreview); }, [logoFile, logoPreview]);
  useEffect(() => () => { if (coverFile) URL.revokeObjectURL(coverPreview); }, [coverFile, coverPreview]);
  const selectStoreImage = (file: File | undefined, kind: 'logo' | 'cover') => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast('Use uma imagem JPG, PNG ou WEBP.', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('A imagem excede 5 MB. Selecione uma menor.', 'error');
      return;
    }
    if (kind === 'logo') setLogoFile(file);
    else setCoverFile(file);
  };

  const update = <K extends keyof StoreSettings>(key: K, value: StoreSettings[K]) => setForm((current) => ({ ...current, [key]: value }));
  const updateDeliveryMode = (mode: NonNullable<StoreSettings['deliveryMode']>) => setForm((current) => ({
    ...current,
    deliveryMode: mode,
    deliveryEnabled: mode !== 'none',
    // Sem entrega, a operação precisa continuar com uma forma de recebimento.
    pickupEnabled: mode === 'none' ? true : current.pickupEnabled,
  }));
  const updateMessageTemplate = (key: keyof NonNullable<StoreSettings['messageTemplates']>, value: string) => setForm((current) => ({ ...current, messageTemplates: { ...normalizeCustomerMessageTemplates(current.messageTemplates), [key]: ensureCustomerMessageVariables(key, value) } }));
  const insertMessageVariable = (variable: string) => {
    const current = messageTemplates[messageCursor.key];
    const next = insertCustomerMessageVariable(current, variable, messageCursor.start, messageCursor.end);
    updateMessageTemplate(messageCursor.key, next.value);
    window.requestAnimationFrame(() => {
      const input = document.querySelector<HTMLTextAreaElement>(`textarea[data-message-template="${messageCursor.key}"]`);
      input?.focus(); input?.setSelectionRange(next.cursor, next.cursor);
    });
  };
  const rememberMessageCursor = (key: keyof NonNullable<StoreSettings['messageTemplates']>, element: HTMLTextAreaElement) => setMessageCursor({ key, start: element.selectionStart ?? 0, end: element.selectionEnd ?? 0 });
  const toggleDesktopNotifications = async (enabled: boolean) => {
    if (!enabled) { update('notificationsDesktopEnabled', false); return; }
    try {
      if (pwaPushStatus() === 'not_configured') {
        const permission = await requestPwaNotificationPermission();
        if (permission !== 'granted') throw new Error('Permissão de notificações não concedida no telefone.');
        update('notificationsDesktopEnabled', true);
        showToast('Avisos locais ativados. Para receber com o PWA fechado, configure as chaves VAPID no servidor.', 'info');
        return;
      }
      await subscribeToPwaPush(membership?.storeId, user?.id);
      update('notificationsDesktopEnabled', true);
      showToast('Notificações do telefone ativadas neste dispositivo.', 'success');
    } catch (notificationError) {
      update('notificationsDesktopEnabled', false);
      showToast(notificationError instanceof Error ? notificationError.message : 'Não foi possível ativar as notificações do telefone.', 'error');
    }
  };
  const sendTestNotification = async () => {
    try {
      if (form.notificationsDesktopEnabled && pwaPushStatus() === 'available') await subscribeToPwaPush(membership?.storeId, user?.id);
      else {
        const permission = await requestPwaNotificationPermission();
        if (permission !== 'granted') throw new Error('Permissão de notificações não concedida no telefone.');
      }
      const delivered = await showPwaNotification('VendeWeb · teste', 'Se você recebeu este aviso, o PWA está autorizado neste telefone.', { tag: `vendeweb:test:${settings.id}` });
      if (!delivered) throw new Error('O navegador não confirmou o envio. Confira as permissões do sistema e tente novamente.');
      showToast('Notificação de teste enviada.', 'success');
    } catch (notificationError) {
      showToast(notificationError instanceof Error ? notificationError.message : 'Não foi possível enviar o teste.', 'error');
    }
  };
  const movePaymentMethod = (method: PaymentMethod, direction: -1 | 1) => setForm((current) => {
    const order = [...current.paymentMethodOrder];
    const index = order.indexOf(method);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= order.length) return current;
    [order[index], order[target]] = [order[target], order[index]];
    return { ...current, paymentMethodOrder: order };
  });

  const updateOpeningDay = (day: number, patch: Partial<StoreSettings['openingSchedule']['days'][number]>) => setForm((current) => {
    const openingSchedule = { ...current.openingSchedule, days: current.openingSchedule.days.map((item) => item.day === day ? { ...item, ...patch } : item) };
    return { ...current, openingSchedule, openingHours: formatOpeningSchedule(openingSchedule) };
  });

  if (loading) return <LoadingState label="Carregando configurações..." />;
  if (error) return <ErrorState message={error} onRetry={() => void reloadAdmin()} />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const nameError = storeNameValidation(form.name);
    if (nameError) { showToast(nameError, 'error'); return; }
    if (!form.deliveryEnabled && !form.pickupEnabled) {
      showToast('Mantenha pelo menos uma opção ativa: Entrega ou Retirada.', 'error');
      return;
    }

    if (!isPrinting3d && form.averagePreparationMax < form.averagePreparationMin) {
      showToast('O tempo máximo de preparo não pode ser menor que o tempo mínimo.', 'error');
      return;
    }

    if (form.cardPaymentEnabled && (form.showWhatsApp === false || !form.whatsapp.trim())) {
      showToast('Para liberar cartão por aproximação, mantenha um WhatsApp cadastrado e visível na vitrine.', 'error');
      return;
    }

    const visualColors = [form.visualTheme.primaryColor, form.visualTheme.accentColor, form.visualTheme.highlightColor, form.visualTheme.backgroundColor, form.visualTheme.surfaceColor, form.visualTheme.textColor, form.visualTheme.mutedColor, form.visualTheme.borderColor];
    if (!visualColors.every(isStoreVisualColor) || !Number.isInteger(form.visualTheme.radius) || form.visualTheme.radius < 8 || form.visualTheme.radius > 32) {
      showToast('Revise a aparência: use cores válidas e raio de card entre 8 e 32 pixels.', 'error');
      return;
    }

    const hasPaymentMethod = form.confirmationPaymentEnabled
      || (form.pixEnabled && form.showPixBeforeConfirmation)
      || form.cardPaymentEnabled
      || form.cashPaymentEnabled;
    if (!hasPaymentMethod) {
      showToast('Mantenha pelo menos uma forma de pagamento ativa.', 'error');
      return;
    }

    if (form.pixEnabled && form.showPixBeforeConfirmation) {
      if (!form.pixReceiver.trim()) {
        showToast('Informe o nome do recebedor do PIX.', 'error');
        return;
      }
      try {
        buildPixCopyPasteWithAmount(form.pixCopyPaste, 1);
      } catch (pixError) {
        showToast(pixError instanceof Error ? pixError.message : 'PIX Copia e Cola inválido.', 'error');
        return;
      }
    }

    setSaving(true);
    try {
      if (form.name !== settings.name) await assertStoreNameAvailable(form.id, form.name);
      let next = { ...form, name: cleanStoreName(form.name), openingHours: formatOpeningSchedule(form.openingSchedule), messageTemplates: normalizeCustomerMessageTemplates(messageTemplates) };
      if (form.pixEnabled && form.showPixBeforeConfirmation) next = { ...next, pixReceiptMode: 'copy_paste' };
      if (!canUseDoceLua && next.visualTheme.preset === 'doce_lua') next = { ...next, visualTheme: { ...DEFAULT_STORE_VISUAL_THEME } };
      if (logoFile) {
        const upload = await uploadStoreAsset(logoFile, 'logo');
        next = { ...next, logoUrl: upload.url, logoStoragePath: upload.path };
      }
      if (coverFile && !canCustomBanner) throw new Error('Seu plano atual não inclui banner personalizado.');
      if (coverFile) {
        const upload = await uploadStoreAsset(coverFile, 'cover');
        next = { ...next, heroUrl: upload.url, heroStoragePath: upload.path };
      }
      await saveSettings(next);
      setLogoFile(null);
      setCoverFile(null);
      showToast('Configurações salvas.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar configurações.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="admin-page-title">
        <div><span className="eyebrow">LOJA</span><h1>Configurações</h1><InfoHint label="Sobre Configurações">Identidade, horários, recebimento e formas de pagamento do estabelecimento.</InfoHint></div>
        {dataMode === 'demo' && (
          <button className="secondary-button" onClick={() => void (async () => {
            if (confirm('Restaurar todos os dados da demonstração?')) {
              await resetDemo();
              showToast('Demonstração restaurada.', 'success');
            }
          })()}><RotateCcw size={17} />Restaurar demo</button>
        )}
      </div>

      <div className="settings-finder">
        <label htmlFor="settings-search">Buscar nas configurações</label>
        <input id="settings-search" type="search" value={settingsQuery} onChange={event => setSettingsQuery(event.target.value)} placeholder="Ex.: Pix, horários ou notificações" />
        {searchTerms.length ? <div className="settings-results vw-action-reveal" aria-label="Resultados da busca" aria-live="polite">
          {fieldResults.length > 0 && <ul>{fieldResults.map((field, index) => <li key={`${field.sectionId}-${index}`}><button type="button" onClick={() => goToSection(field.sectionId, field.target)}><strong>{field.label}</strong><small>{field.section}</small></button></li>)}</ul>}
          {matchingGroups.length > 0 && <nav className="settings-index settings-results__sections" aria-label="Seções encontradas">{matchingGroups.map(group => <div className="settings-index__group" key={group.label}><strong>{group.label}</strong><div>{group.items.map(({ id, label, icon: Icon }) => <button key={id} type="button" onClick={() => goToSection(id)}><Icon size={16}/>{label}</button>)}</div></div>)}</nav>}
          {!fieldResults.length && !matchingGroups.length && <p role="status">Nenhuma configuração encontrada. Tente outras palavras.</p>}
        </div> : <nav className="settings-index" aria-label="Ir para uma configuração">
          {availableGroups.map(group => <div className="settings-index__group" key={group.label}><strong>{group.label}</strong><div>{group.items.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-pressed={selectedSection === id} onClick={() => goToSection(id)}><Icon size={16}/>{label}</button>)}</div></div>)}
        </nav>}
      </div>
      {['food','confectionery','retail','florist','rentals','printing3d'].includes(businessProfile.id)&&<section id="settings-stock" className={`admin-card settings-stock-mode settings-collapsible ${collapsedSections.stock ? 'is-collapsed' : ''}`} aria-label="Preferência de estoque">{sectionToggle('stock', 'Estoque')}<SmoothCollapse open={!collapsedSections.stock} variant="bare" keepMounted><h2>Estoque</h2><p>{multiLocation === true ? 'Seu estoque está separado por local. Consulte cada ponto em Gerenciar locais; o saldo geral é a soma dos locais.' : 'Um único saldo é suficiente para começar. Seu estoque físico e reservado continuam disponíveis na tela Estoque.'}</p>{stockModeLoading?<p role="status">Consultando configuração...</p>:stockModeError?<p role="alert">Configuração de múltiplos locais indisponível neste ambiente. {stockModeError}</p>:<><label className="switch-row"><span><strong>Ativar múltiplos locais</strong><small>Para depósitos, pontos de retirada e transferências; dados existentes são preservados.</small></span><input type="checkbox" checked={multiLocation===true} disabled={changingStockMode} onChange={event=>void (async()=>{const target=event.target.checked;if(!target&&!window.confirm('Usar estoque simples? Saldos em locais secundários precisam ter sido transferidos para o principal.'))return;setChangingStockMode(true);try{await stockModeApi.set(settings.id,target);await reloadStockMode();showToast(target?'Múltiplos locais ativados.':'Estoque simples ativado.','success');}catch(cause){showToast(cause instanceof Error?cause.message:'Não foi possível alterar o modo.','error');}finally{setChangingStockMode(false);}})()}/></label>{multiLocation===true&&<a className="secondary-button" href="/admin/estoque-locais">Gerenciar locais</a>}</>}</SmoothCollapse></section>}
      <CounterSalesSettings key={`counter:${membership?.storeId}`} storeId={membership?.storeId === settings.id ? settings.id : ''} demo={dataMode === 'demo'}/>
      <section id="settings-contacts" className={`admin-card form-section settings-collapsible ${collapsedSections.contacts ? 'is-collapsed' : ''}`} aria-labelledby="payment-contacts-title">
        {sectionToggle('contacts', 'Telefones para contato e comprovantes')}
        <SmoothCollapse open={!collapsedSections.contacts} variant="bare" keepMounted>
        <div className="admin-card__header"><div><span className="eyebrow">ATENDIMENTO E PAGAMENTO</span><h2 id="payment-contacts-title">Telefones para contato e comprovantes</h2></div></div>
        <p>Cadastre aqui o WhatsApp da loja e os destinos que receberão comprovantes de PIX.</p>
        <div className="form-grid">
          <label>WhatsApp da loja<input form="settings-form" type="tel" inputMode="tel" value={form.whatsapp} onChange={(e) => update('whatsapp', e.target.value)} placeholder="55 + DDD + número" /><small className="field-help">Recebe comprovantes do link geral. Sem este número, o cliente escolhe um ponto com WhatsApp cadastrado abaixo. Salve as configurações da loja.</small></label>
          <label className="switch-row"><span><strong>Exibir WhatsApp na vitrine</strong><small>Controla apenas o atalho de atendimento. O número continua disponível para comprovantes de PIX.</small></span><input form="settings-form" type="checkbox" checked={form.showWhatsApp !== false} onChange={(e) => setForm((current) => ({ ...current, showWhatsApp: e.target.checked, cardPaymentEnabled: e.target.checked ? current.cardPaymentEnabled : false }))} /></label>
        </div>
        <button type="submit" form="settings-form" className="primary-button" disabled={saving}>Salvar WhatsApp da loja</button>
        </SmoothCollapse>
      </section>
      <div id="settings-receipts" className={`settings-collapsible admin-card ${collapsedSections.receipts ? 'is-collapsed' : ''}`}>{sectionToggle('receipts', 'Destinos dos comprovantes')}<SmoothCollapse open={!collapsedSections.receipts} variant="bare" keepMounted><ReceiptContactsSettings key={settings.id} storeId={settings.id} demo={dataMode === 'demo'}/></SmoothCollapse></div>
      <form id="settings-form" className="admin-form-layout" onSubmit={submit}>
        <section id="settings-identity" className={`admin-card form-section settings-collapsible ${collapsedSections.identity ? 'is-collapsed' : ''}`}>
          {sectionToggle('identity', 'Dados do estabelecimento')}
          <SmoothCollapse open={!collapsedSections.identity} variant="bare" keepMounted>
          <div className="admin-card__header"><div><span className="eyebrow">IDENTIDADE</span><h2>Dados do estabelecimento</h2></div></div>
          <div className="form-grid">
            <StoreNameField key={settings.id} storeId={form.id} value={form.name} originalName={settings.name} disabled={saving} onChange={name => update('name', name)} />
            <div className="full"><strong>Segmento: {businessProfile.label}</strong><InfoHint label="Sobre o segmento da loja">As regras iniciais e os módulos são gerenciados em <a href="/admin/negocio">Segmento e permissões</a>. A troca do segmento principal exige o Admin Master. Cores e identidade podem ser editadas aqui.</InfoHint></div>
            <label className="full">Frase da loja<input value={form.tagline} onChange={(e) => update('tagline', e.target.value)} /></label>
            <label>Cidade<input value={form.city} onChange={(e) => update('city', e.target.value)} /></label>
            <label>UF<input value={form.state} onChange={(e) => update('state', e.target.value.toUpperCase())} maxLength={2} /></label>
            <label>CEP<input value={form.zipCode ?? ''} onChange={(e) => update('zipCode', e.target.value)} /></label>
            <label>Pedido mínimo<input type="number" min="0" step="0.01" value={form.minimumOrder} onChange={(e) => update('minimumOrder', Number(e.target.value))} /></label>
            <label className="full">Endereço<input value={form.address} onChange={(e) => update('address', e.target.value)} /></label>
            <label>Instagram<input value={form.instagram} onChange={(e) => update('instagram', e.target.value)} /></label>
            <label>CPF/CNPJ de cobrança<input value={form.billingDocument ?? ''} onChange={(e) => update('billingDocument', e.target.value)} placeholder="CPF ou CNPJ de cobrança" /></label>
            <label>Telefone de cobrança<input value={form.billingPhone ?? ''} onChange={(e) => update('billingPhone', e.target.value)} placeholder="55 + DDD + número" /></label>
            <div className="full opening-hours-admin">
              <div className="opening-hours-admin__heading"><div><Clock3 size={19}/><span><strong>Horário de atendimento</strong><small>O status Aberto/Fechado da loja será calculado automaticamente.</small></span></div><span className="opening-hours-preview">{formatOpeningSchedule(form.openingSchedule)}</span></div>
              <SmoothCollapse open={scheduleOpen} onOpenChange={setScheduleOpen} variant="bare" keepMounted title="Editar grade semanal de horários">
                <div className="opening-hours-scroll-note">Em telas menores, deslize horizontalmente para editar todos os horários.</div><div className="opening-hours-grid">{form.openingSchedule.days.map((day)=><div className={`opening-day-row ${day.enabled?'is-enabled':''}`} key={day.day}>
                  <label className="opening-day-toggle"><input type="checkbox" checked={day.enabled} onChange={(e)=>updateOpeningDay(day.day,{enabled:e.target.checked})}/><span>{openingDayName(day.day)}</span></label>
                  <label>Abre<input type="time" disabled={!day.enabled} value={day.open} onChange={(e)=>updateOpeningDay(day.day,{open:e.target.value})}/></label>
                  <label>Fecha<input type="time" disabled={!day.enabled} value={day.close} onChange={(e)=>updateOpeningDay(day.day,{close:e.target.value})}/></label>
                  <label className="opening-break-toggle"><input type="checkbox" disabled={!day.enabled} checked={Boolean(day.breakStart && day.breakEnd)} onChange={(e)=>updateOpeningDay(day.day,e.target.checked?{breakStart:day.breakStart||'12:00',breakEnd:day.breakEnd||'13:00'}:{breakStart:'',breakEnd:''})}/><span>{isPrinting3d ? 'Pausa no atendimento' : 'Fechar para almoço'}</span></label>
                  <label>Início da pausa<input type="time" disabled={!day.enabled || !(day.breakStart && day.breakEnd)} value={day.breakStart || ''} onChange={(e)=>updateOpeningDay(day.day,{breakStart:e.target.value})}/></label>
                  <label>Fim da pausa<input type="time" disabled={!day.enabled || !(day.breakStart && day.breakEnd)} value={day.breakEnd || ''} onChange={(e)=>updateOpeningDay(day.day,{breakEnd:e.target.value})}/></label>
                </div>)}</div>
                <label className="timezone-field">Fuso horário<select value={form.openingSchedule.timezone} onChange={(e)=>setForm((current)=>({...current,openingSchedule:{...current.openingSchedule,timezone:e.target.value}}))}><option value="America/Sao_Paulo">Brasília / São Paulo</option><option value="America/Manaus">Manaus</option><option value="America/Belem">Belém</option><option value="America/Fortaleza">Fortaleza</option><option value="America/Recife">Recife</option><option value="America/Bahia">Salvador / Bahia</option></select></label>
              </SmoothCollapse>
            </div>
          </div>

          <div className="store-assets-editor">
            <div><span className="eyebrow">LOGO</span><ImageWithFallback src={logoPreview} alt="Prévia da logo" /><label className="secondary-button"><ImagePlus size={16} />Selecionar logo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { selectStoreImage(e.target.files?.[0], 'logo'); e.target.value = ''; }} /></label><small>JPG, PNG ou WEBP, até 5 MB. A prévia só será publicada ao salvar.</small>{logoFile && <button type="button" className="secondary-button compact-button" onClick={() => setLogoFile(null)}>Descartar nova logo</button>}</div>
            <div><span className="eyebrow">CAPA</span><ImageWithFallback src={coverPreview} alt="Prévia da capa" />{canCustomBanner?<><label className="secondary-button"><ImagePlus size={16} />Selecionar capa<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { selectStoreImage(e.target.files?.[0], 'cover'); e.target.value = ''; }} /></label><small>JPG, PNG ou WEBP, até 5 MB. A prévia só será publicada ao salvar.</small>{coverFile && <button type="button" className="secondary-button compact-button" onClick={() => setCoverFile(null)}>Descartar nova capa</button>}</>:<div className="plan-locked-inline"><strong>Banner disponível no Starter</strong><span>Seu banner atual é preservado, mas novas alterações ficam bloqueadas no Essencial.</span></div>}</div>
          </div>

          <StoreAppearanceEditor key={settings.id} theme={form.visualTheme} saved={pristineSettings.visualTheme} name={form.name} tagline={form.tagline} examples={canUseDoceLua ? ['Doce especial','Caixa para compartilhar','Favorito da casa'] : businessProfile.examples} disabled={saving} onChange={theme=>update('visualTheme',theme)}/>

          <section className="subform-section">
            <span className="eyebrow">COMUNICAÇÃO DA VITRINE</span>
            <h3>Orientações antes de pedir</h3>
            <div className="form-grid">
              <label className="full">Aviso operacional<textarea rows={3} maxLength={240} value={form.storefrontNotice ?? ''} onChange={(e) => update('storefrontNotice', e.target.value)} placeholder="Ex.: Encomendas confirmadas a partir das 18h." /></label>
              <label className="full">Instruções para retirada<textarea rows={3} maxLength={240} value={form.pickupInstructions ?? ''} onChange={(e) => update('pickupInstructions', e.target.value)} placeholder="Ex.: Retirada no local de trabalho, combinada após a confirmação do pedido." /></label>
              <label className="switch-row full"><span><strong>Ocultar endereço público</strong><small>O endereço não aparece na vitrine nem no checkout. Use as instruções de retirada para orientar o cliente.</small></span><input type="checkbox" checked={form.hidePublicAddress} onChange={(e) => update('hidePublicAddress', e.target.checked)} /></label>
            </div>
          </section>
          </SmoothCollapse>
        </section>

        <aside>
          <section id="settings-service" className={`admin-card form-section settings-collapsible ${collapsedSections.service ? 'is-collapsed' : ''}`}>
            {sectionToggle('service', 'Pedido e recebimento')}
            <SmoothCollapse open={!collapsedSections.service} variant="bare" keepMounted>
            <span className="eyebrow">ATENDIMENTO</span>
            <h2>Pedido e recebimento</h2>
            <label><span>Gestão da entrega</span><select value={form.deliveryMode || (form.deliveryEnabled ? 'own' : 'none')} onChange={(e) => updateDeliveryMode(e.target.value as NonNullable<StoreSettings['deliveryMode']>)}><option value="own">Entrega própria</option><option value="ninety_nine">99 Entrega · confirmar manualmente</option><option value="none">Somente retirada</option></select><small>{form.deliveryMode === 'ninety_nine' ? 'A API da 99 ainda não é acionada automaticamente. Confirme o pedido primeiro e solicite a entrega manualmente; quando as credenciais forem configuradas, a cotação poderá ser adicionada sem alterar o checkout.' : form.deliveryMode === 'none' ? 'O cliente verá somente a opção de retirada.' : 'A loja administra o envio e pode combinar o entregador após a confirmação.'}</small></label>
            <label className="switch-row"><span><strong>Entrega</strong><small>Permitir pedido para entrega</small></span><input type="checkbox" checked={form.deliveryEnabled} onChange={(e) => { const enabled = e.target.checked; update('deliveryEnabled', enabled); update('deliveryMode', enabled ? (form.deliveryMode === 'none' ? 'own' : (form.deliveryMode || 'own')) : 'none'); }} /></label>
            <label className="switch-row"><span><strong>Retirada</strong><small>Permitir retirada na loja</small></span><input type="checkbox" checked={form.pickupEnabled} onChange={(e) => update('pickupEnabled', e.target.checked)} /></label>
            {form.deliveryEnabled && <label><span>Início das entregas <small className="muted">opcional</small></span><input type="time" value={form.deliveryStartTime || ''} onChange={(e) => update('deliveryStartTime', e.target.value || undefined)} /><small>Antes deste horário, o delivery fica bloqueado. A retirada continua disponível.</small></label>}
            {form.pickupEnabled && <div className="form-grid"><label><span>Início da retirada</span><input type="time" value={form.pickupStartTime || '07:00'} onChange={(e) => update('pickupStartTime', e.target.value || undefined)} /></label><label><span>Fim da retirada</span><input type="time" value={form.pickupEndTime || '22:00'} onChange={(e) => update('pickupEndTime', e.target.value || undefined)} /></label><small className="muted full">A retirada usa esta janela própria, sem herdar o horário inicial do delivery.</small></div>}
            {isPrinting3d ? <div className="admin-info-box"><Info size={17}/><span>Defina o prazo de produção de cada peça em <Link to="/admin/produtos">Produtos</Link>, na disponibilidade do produto. Para dividir o faturamento por pedido entre sócios, empresa e ajuda de filamento, acesse <Link to="/admin/impressao-3d/sociedade">Sociedade na Oficina 3D</Link>.</span></div> : <div className="form-grid preparation-config"><label>Preparo mínimo (min)<input type="number" min="0" max="600" value={form.averagePreparationMin} onChange={(e)=>update('averagePreparationMin',Math.max(0,Number(e.target.value)))} /></label><label>Preparo máximo (min)<input type="number" min="0" max="600" value={form.averagePreparationMax} onChange={(e)=>update('averagePreparationMax',Math.max(0,Number(e.target.value)))} /></label></div>}
            <label id="settings-pedidos-fora-horario" className="switch-row"><span><strong>Aceitar pedidos fora do horário</strong><small>Quando ativado, o cliente pode pedir com a loja fechada e confirmar a próxima janela; também pode escolher um horário futuro.</small></span><input type="checkbox" checked={form.allowScheduledOrders} onChange={(e)=>update('allowScheduledOrders',e.target.checked)} /></label>
            {!isPrinting3d && <label className="switch-row"><span><strong>Modo cozinha / KDS</strong><small>Exibe um quadro operacional dentro de Pedidos e libera mensagens prontas de atualização para o cliente.</small></span><input type="checkbox" checked={form.kdsEnabled} onChange={(e)=>update('kdsEnabled',e.target.checked)} /></label>}
            {!isPrinting3d && form.kdsEnabled && <label className="switch-row"><span><strong>Preparar mensagem ao mudar status</strong><small>Ao avançar o pedido, abre o WhatsApp com uma mensagem pronta para o lojista apenas confirmar o envio.</small></span><input type="checkbox" checked={form.kdsNotifyCustomer} onChange={(e)=>update('kdsNotifyCustomer',e.target.checked)} /></label>}
            </SmoothCollapse>
          </section>

          <section id="settings-alerts" className={`admin-card form-section settings-collapsible ${collapsedSections.alerts ? 'is-collapsed' : ''}`}>
            {sectionToggle('alerts', 'Notificações do painel')}
            <SmoothCollapse open={!collapsedSections.alerts} variant="bare" keepMounted>
            <span className="eyebrow">ALERTAS DA OPERAÇÃO</span>
            <h2>Notificações do painel</h2>
            <InfoHint label="Sobre notificações no celular">Instale o Admin no telefone e permita notificações para receber avisos de novos pedidos, inclusive em segundo plano.</InfoHint>
            <label className="switch-row"><span><strong>Novo pedido</strong><small>Avisa assim que um pedido novo for registrado.</small></span><input type="checkbox" checked={form.notificationsNewOrderEnabled} onChange={(e)=>update('notificationsNewOrderEnabled',e.target.checked)} /></label>
            <label className="switch-row"><span><strong>Pedido agendado próximo</strong><small>Avisa antes do horário de um pedido agendado para você se preparar.</small></span><input type="checkbox" checked={form.notificationsScheduledEnabled} onChange={(e)=>update('notificationsScheduledEnabled',e.target.checked)} /></label>
            {form.notificationsScheduledEnabled && <label>Antecedência do lembrete (minutos)<input type="number" min="5" max="1440" step="5" value={form.notificationsScheduledLeadMinutes} onChange={(e)=>update('notificationsScheduledLeadMinutes',Math.min(1440,Math.max(5,Number(e.target.value)||5)))} /><small>Ex.: 30 avisa quando faltarem aproximadamente 30 minutos.</small></label>}
            <label className="switch-row"><span><strong>Avisos no celular / PWA</strong><small>Usa a barra de notificações do dispositivo quando a permissão estiver disponível.</small></span><input type="checkbox" checked={form.notificationsDesktopEnabled} onChange={(e)=>toggleDesktopNotifications(e.target.checked)} /></label>
            <label className="switch-row"><span><strong>Som do alerta</strong><small>Toca um aviso discreto junto com a notificação, quando permitido pelo navegador.</small></span><input type="checkbox" checked={form.notificationsSoundEnabled} onChange={(e)=>update('notificationsSoundEnabled',e.target.checked)} /></label>
            <div className="admin-info-box"><Info size={17}/><span>{pushStatus === 'available' ? 'Este dispositivo está apto a receber push. A assinatura será vinculada à loja ao ativar o botão.' : pushStatus === 'blocked' ? 'As notificações foram bloqueadas pelo navegador. Libere-as nas configurações do site e tente novamente.' : pushStatus === 'not_configured' ? 'O servidor ainda precisa da chave pública VAPID para ativar notificações em segundo plano.' : 'Instale o PWA pelo Chrome/Edge em um dispositivo compatível para receber notificações.'}</span></div>
            <button type="button" className="secondary-button" onClick={() => void sendTestNotification()}>Enviar notificação de teste</button>
            </SmoothCollapse>
          </section>

          <section id="settings-growth" className={`admin-card form-section growth-settings-v062 settings-collapsible ${collapsedSections.growth ? 'is-collapsed' : ''}`}>
            {sectionToggle('growth', 'Vendas e relacionamento')}
            <SmoothCollapse open={!collapsedSections.growth} variant="bare" keepMounted>
            <span className="eyebrow">VENDAS E RELACIONAMENTO</span>
            <h2>Recorrência e aumento de ticket</h2>
            <label className="switch-row"><span><strong>Recuperação de vendas</strong><small>Lista pedidos salvos cujo contato ainda não foi concluído.</small></span><input type="checkbox" checked={form.salesRecoveryEnabled} onChange={(e)=>update('salesRecoveryEnabled',e.target.checked)} /></label>
            {form.salesRecoveryEnabled && <div className="form-grid"><label>Considerar oportunidade após (min)<input type="number" min="5" max="1440" step="5" value={form.salesRecoveryMinutes} onChange={(e)=>update('salesRecoveryMinutes',Math.min(1440,Math.max(5,Number(e.target.value)||5)))} /></label><label>Manter oportunidade por (horas)<input type="number" min="1" max="168" value={form.salesRecoveryWindowHours ?? 48} onChange={(e)=>update('salesRecoveryWindowHours',Math.min(168,Math.max(1,Number(e.target.value)||1)))} /></label></div>}
            <label className="switch-row"><span><strong>CRM simples</strong><small>Agrupa clientes pelo telefone usando os pedidos já registrados.</small></span><input type="checkbox" checked={form.crmEnabled} onChange={(e)=>update('crmEnabled',e.target.checked)} /></label>{form.crmEnabled&&<label>Sugerir recompra após (dias)<input type="number" min="1" max="365" value={form.crmComeBackDays ?? 21} onChange={(e)=>update('crmComeBackDays',Math.min(365,Math.max(1,Number(e.target.value)||1)))} /></label>}
            <label className="switch-row"><span><strong>Pedir novamente</strong><small>Permite reconstruir o último pedido salvo no dispositivo do cliente.</small></span><input type="checkbox" checked={form.repeatOrderEnabled} onChange={(e)=>update('repeatOrderEnabled',e.target.checked)} /></label>{form.repeatOrderEnabled&&<label>Manter último pedido por (dias)<input type="number" min="1" max="365" value={form.repeatOrderMaxAgeDays ?? 90} onChange={(e)=>update('repeatOrderMaxAgeDays',Math.min(365,Math.max(1,Number(e.target.value)||1)))} /></label>}
            <label className="switch-row"><span><strong>Upsell no carrinho</strong><small>Sugere outros produtos disponíveis antes do checkout.</small></span><input type="checkbox" checked={form.upsellEnabled} onChange={(e)=>update('upsellEnabled',e.target.checked)} /></label>
            {form.upsellEnabled && <label>Quantidade de sugestões<select value={form.upsellLimit} onChange={(e)=>update('upsellLimit',Number(e.target.value))}><option value={1}>1 produto</option><option value={2}>2 produtos</option><option value={3}>3 produtos</option><option value={4}>4 produtos</option><option value={6}>6 produtos</option></select></label>}
            <div className="admin-info-box"><Info size={17}/><span>Esses recursos usam os dados operacionais que a VendeWeb já possui e não criam uma nova área de ERP.</span></div>
            </SmoothCollapse>
          </section>

          <section id="settings-messages" className={`admin-card form-section message-templates-v063 settings-collapsible ${collapsedSections.messages ? 'is-collapsed' : ''}`}>
            {sectionToggle('messages', 'Mensagens programadas')}
            <SmoothCollapse open={!collapsedSections.messages} variant="bare" keepMounted>
            <span className="eyebrow">COMUNICAÇÃO</span>
            <h2>Mensagens programadas</h2>
            <InfoHint label="Sobre Mensagens programadas">Edite as mensagens abertas manualmente no WhatsApp. As variáveis entre chaves são protegidas: se alguma for apagada, ela será recolocada automaticamente e também será corrigida ao salvar.</InfoHint>
            <div className="message-template-variables-v063" aria-label="Inserir variável na posição do cursor"><span>Toque para inserir:</span>{['{cliente}','{pedido}','{loja}','{total}','{previsao}','{status}'].map((variable)=><button type="button" key={variable} onMouseDown={(event)=>event.preventDefault()} onClick={()=>insertMessageVariable(variable)}>{variable}</button>)}</div>
            <SmoothCollapse open={orderTemplatesOpen} onOpenChange={setOrderTemplatesOpen} className="settings-status-templates" variant="bare" title="Status do pedido" keepMounted><div className="message-template-grid-v063">
              <label>Recebido<textarea data-message-template="received" rows={3} value={messageTemplates.received} onFocus={(e)=>rememberMessageCursor('received',e.currentTarget)} onSelect={(e)=>rememberMessageCursor('received',e.currentTarget)} onChange={(e)=>updateMessageTemplate('received',e.target.value)} /></label>
              <label>Confirmado<textarea data-message-template="confirmed" rows={3} value={messageTemplates.confirmed} onFocus={(e)=>rememberMessageCursor('confirmed',e.currentTarget)} onSelect={(e)=>rememberMessageCursor('confirmed',e.currentTarget)} onChange={(e)=>updateMessageTemplate('confirmed',e.target.value)} /></label>
              <label>Em preparação<textarea data-message-template="preparing" rows={3} value={messageTemplates.preparing} onFocus={(e)=>rememberMessageCursor('preparing',e.currentTarget)} onSelect={(e)=>rememberMessageCursor('preparing',e.currentTarget)} onChange={(e)=>updateMessageTemplate('preparing',e.target.value)} /></label>
              <label>Pronto<textarea data-message-template="ready" rows={3} value={messageTemplates.ready} onFocus={(e)=>rememberMessageCursor('ready',e.currentTarget)} onSelect={(e)=>rememberMessageCursor('ready',e.currentTarget)} onChange={(e)=>updateMessageTemplate('ready',e.target.value)} /></label>
              <label>Saiu para entrega<textarea data-message-template="outForDelivery" rows={3} value={messageTemplates.outForDelivery} onFocus={(e)=>rememberMessageCursor('outForDelivery',e.currentTarget)} onSelect={(e)=>rememberMessageCursor('outForDelivery',e.currentTarget)} onChange={(e)=>updateMessageTemplate('outForDelivery',e.target.value)} /></label>
              <label>Entregue<textarea data-message-template="delivered" rows={3} value={messageTemplates.delivered} onFocus={(e)=>rememberMessageCursor('delivered',e.currentTarget)} onSelect={(e)=>rememberMessageCursor('delivered',e.currentTarget)} onChange={(e)=>updateMessageTemplate('delivered',e.target.value)} /></label>
              <label>Retirado<textarea data-message-template="pickedUp" rows={3} value={messageTemplates.pickedUp} onFocus={(e)=>rememberMessageCursor('pickedUp',e.currentTarget)} onSelect={(e)=>rememberMessageCursor('pickedUp',e.currentTarget)} onChange={(e)=>updateMessageTemplate('pickedUp',e.target.value)} /></label>
              <label>Cancelado<textarea data-message-template="cancelled" rows={3} value={messageTemplates.cancelled} onFocus={(e)=>rememberMessageCursor('cancelled',e.currentTarget)} onSelect={(e)=>rememberMessageCursor('cancelled',e.currentTarget)} onChange={(e)=>updateMessageTemplate('cancelled',e.target.value)} /></label>
            </div></SmoothCollapse>
            <SmoothCollapse open={relTemplatesOpen} onOpenChange={setRelTemplatesOpen} className="settings-rel-templates" variant="bare" title="Relacionamento" keepMounted><div className="message-template-grid-v063"><label>Recuperação de venda<textarea rows={4} value={messageTemplates.salesRecovery} onChange={(e)=>updateMessageTemplate('salesRecovery',e.target.value)} /></label><label>Recompra / retorno<textarea rows={4} value={messageTemplates.comeBack} onChange={(e)=>updateMessageTemplate('comeBack',e.target.value)} /></label></div></SmoothCollapse>
            <button type="button" className="secondary-button" onClick={()=>setForm((current)=>({...current,messageTemplates:normalizeCustomerMessageTemplates(DEFAULT_CUSTOMER_MESSAGE_TEMPLATES)}))}>Restaurar mensagens padrão</button>
            </SmoothCollapse>
          </section>

          <section id="settings-confirm" className={`admin-card form-section payment-admin-section settings-collapsible ${collapsedSections.confirm ? 'is-collapsed' : ''}`}>
            {sectionToggle('confirm', 'Confirmação manual')}
            <SmoothCollapse open={!collapsedSections.confirm} variant="bare" keepMounted>
            <div className="admin-card__header"><div><span className="eyebrow">PAGAMENTOS</span><h2>Confirmação manual</h2></div><Info size={21} /></div>
            <label className="switch-row"><span><strong>Confirmar com a loja</strong><small>Permite finalizar sem escolher PIX, cartão ou dinheiro. A loja combina o pagamento pelo WhatsApp.</small></span><input type="checkbox" checked={form.confirmationPaymentEnabled} onChange={(e) => update('confirmationPaymentEnabled', e.target.checked)} /></label>
            </SmoothCollapse>
          </section>

          <section id="settings-pix" className={`admin-card form-section payment-admin-section settings-collapsible ${collapsedSections.pix ? 'is-collapsed' : ''}`}>
            {sectionToggle('pix', 'PIX')}
            <SmoothCollapse open={!collapsedSections.pix} variant="bare" keepMounted>
            <div className="admin-card__header"><div><span className="eyebrow">PAGAMENTOS</span><h2>PIX</h2></div><QrCode size={21} /></div>
            <div className="admin-info-box">
              <div><strong>Como conferir um Pix</strong>
                <p>Ative os avisos de Pix recebido no app do seu banco e permita as notificações no celular.</p>
                <p>Ao receber o aviso, abra o app do banco e confira o valor e o pagador no extrato. Só então marque o pedido como pago no VendeWeb.</p>
                <small>O VendeWeb não lê suas notificações. Um comprovante ou agendamento não confirma o crédito.</small>
              </div>
            </div>
            <label className="switch-row"><span><strong>PIX habilitado</strong><small>Mostrar PIX como opção no checkout</small></span><input type="checkbox" checked={form.pixEnabled} onChange={(e) => update('pixEnabled', e.target.checked)} /></label>

            {form.pixEnabled && (
              <>
                <label className="switch-row"><span><strong>Permitir pagamento direto por PIX</strong><small>Exibe o PIX no checkout e na confirmação</small></span><input type="checkbox" checked={form.showPixBeforeConfirmation} onChange={(e) => update('showPixBeforeConfirmation', e.target.checked)} /></label>

                <div className="admin-info-box"><Info size={17} /><span>Cadastre seu Pix Copia e Cola. Com um código estático compatível, a plataforma inclui o valor do pedido para o cliente pagar no aplicativo do banco.</span></div>
                {form.pixReceiptMode === 'key' && <div className="admin-info-box"><Info size={17} /><span>Seu cadastro anterior usava uma chave Pix. Para continuar usando Pix ao salvar as configurações, informe abaixo um código Pix Copia e Cola.</span></div>}
                    <label>Nome do recebedor<input value={form.pixReceiver} onChange={(e) => update('pixReceiver', e.target.value)} placeholder="Nome para identificar o recebedor" /></label>
                    <label className="pix-copy-paste-field">Pix Copia e Cola<textarea rows={5} value={form.pixCopyPaste} onChange={(e) => update('pixCopyPaste', e.target.value)} placeholder="Cole aqui o código Pix Copia e Cola gerado pelo seu banco" /></label>
                    <SmoothCollapse className="payment-help" variant="bare" title={<><Info size={16} />Como obter este código no banco?</>}>
                      <div>
                        <p>1. No aplicativo do banco, abra <strong>Pix → Receber → QR Code ou Pix Copia e Cola</strong>. Os nomes podem variar conforme o banco.</p>
                        <p>2. Escolha a chave da conta que receberá os pagamentos e gere um <strong>Pix estático sem valor</strong>. Não escolha uma cobrança dinâmica ou com vencimento.</p>
                        <p>3. Copie o código completo, cole no campo acima e salve. O sistema usará os dados desse código e incluirá o total de cada pedido.</p>
                        <p>O nome exibido no código ajuda na conferência, mas confirme também o recebedor no aplicativo do banco antes de pagar. Cobranças dinâmicas são controladas pelo banco e não podem ser usadas como base aqui.</p>
                      </div>
                    </SmoothCollapse>
              </>
            )}
            </SmoothCollapse>
          </section>

          <section id="settings-card" className={`admin-card form-section payment-admin-section settings-collapsible ${collapsedSections.card ? 'is-collapsed' : ''}`}>
            {sectionToggle('card', 'Cartão')}
            <SmoothCollapse open={!collapsedSections.card} variant="bare" keepMounted>
            <div className="admin-card__header"><div><span className="eyebrow">PAGAMENTOS</span><h2>Cartão</h2></div><CreditCard size={21} /></div>
            <label className="switch-row"><span><strong>Pagamento por cartão presencial</strong><small>A loja recebe com sua própria maquininha ou solução de terceiros e combina os detalhes com o cliente pelo WhatsApp.</small></span><input type="checkbox" checked={form.cardPaymentEnabled} disabled={form.showWhatsApp === false || !form.whatsapp.trim()} onChange={(e) => update('cardPaymentEnabled', e.target.checked)} /></label>
            {form.cardPaymentEnabled && <div className="admin-info-box"><Info size={17} /><span>O cartão é recebido presencialmente pela loja, usando sua própria maquininha ou solução de terceiros. Combine os detalhes com o cliente pelo WhatsApp. A plataforma não cadastra nem processa dados de cartão.</span></div>}
            {(!form.whatsapp.trim() || form.showWhatsApp === false) && <div className="admin-info-box"><Info size={17} /><span>Cadastre um WhatsApp e deixe a exibição ativa para liberar esta forma de pagamento.</span></div>}
            </SmoothCollapse>
          </section>

          <section id="settings-cash" className={`admin-card form-section payment-admin-section settings-collapsible ${collapsedSections.cash ? 'is-collapsed' : ''}`}>
            {sectionToggle('cash', 'Dinheiro')}
            <SmoothCollapse open={!collapsedSections.cash} variant="bare" keepMounted>
            <div className="admin-card__header"><div><span className="eyebrow">PAGAMENTOS</span><h2>Dinheiro</h2></div><Banknote size={21} /></div>
            <label className="switch-row"><span><strong>Pagamento em dinheiro</strong><small>Permitir que o cliente escolha pagar em dinheiro na entrega ou retirada.</small></span><input type="checkbox" checked={form.cashPaymentEnabled} onChange={(e) => update('cashPaymentEnabled', e.target.checked)} /></label>
            {form.cashPaymentEnabled && <div className="admin-info-box"><Info size={17} /><span>O pedido será registrado como pagamento em dinheiro. Se o cliente precisar de troco, o valor informado ficará registrado no pedido.</span></div>}
            </SmoothCollapse>
          </section>

          <section id="settings-order" className={`admin-card form-section payment-admin-section settings-collapsible ${collapsedSections.order ? 'is-collapsed' : ''}`}>
            {sectionToggle('order', 'Ordem no checkout')}
            <SmoothCollapse open={!collapsedSections.order} variant="bare" keepMounted>
            <div className="admin-card__header"><div><span className="eyebrow">EXIBIÇÃO</span><h2>Ordem no checkout</h2></div></div>
            <InfoHint label="Sobre a ordem dos pagamentos">Defina a sequência das formas de pagamento mostradas ao cliente. Opções desativadas ficam ocultas, mas mantêm sua posição.</InfoHint>
            <div className="payment-order-admin">
              {form.paymentMethodOrder.map((method, index) => {
                const labels: Record<PaymentMethod, string> = { confirm: 'Confirmar com a loja', pix: 'PIX', card: 'Cartão', cash: 'Dinheiro' };
                const enabled = (method === 'confirm' && form.confirmationPaymentEnabled) || (method === 'pix' && form.pixEnabled && form.showPixBeforeConfirmation) || (method === 'card' && form.cardPaymentEnabled && form.showWhatsApp !== false && Boolean(form.whatsapp.trim())) || (method === 'cash' && form.cashPaymentEnabled);
                return <div key={method} className={enabled ? 'is-enabled' : 'is-disabled'}>
                  <span><b>{index + 1}</b><strong>{labels[method]}</strong><small>{enabled ? 'Visível no checkout' : 'Desativada'}</small></span>
                  <div><button type="button" disabled={index === 0} onClick={() => movePaymentMethod(method, -1)} aria-label="Mover para cima"><ArrowUp size={15}/></button><button type="button" disabled={index === form.paymentMethodOrder.length - 1} onClick={() => movePaymentMethod(method, 1)} aria-label="Mover para baixo"><ArrowDown size={15}/></button></div>
                </div>;
              })}
            </div>
            </SmoothCollapse>
          </section>

          <div className="settings-save-hint">{hasUnsavedChanges ? 'Alterações pendentes. O salvamento fica disponível no canto inferior.' : 'Tudo salvo.'}</div>
        </aside>
      </form>
      {hasUnsavedChanges && <FloatingSaveBar label="Salvar configurações" description="As configurações da loja foram alteradas." saving={saving} onSave={() => { const formElement = document.getElementById('settings-form'); if (formElement instanceof HTMLFormElement) formElement.requestSubmit(); }} onCancel={() => { setLogoFile(null); setCoverFile(null); setForm(cloneSettingsForForm(settings)); }} />}
      <div id="settings-password" className={`settings-collapsible admin-card ${collapsedSections.password ? 'is-collapsed' : ''}`}>{sectionToggle('password', 'Senha da conta')}<SmoothCollapse open={!collapsedSections.password} variant="bare" keepMounted><PasswordChangeCard /></SmoothCollapse></div>
    </>
  );
}
