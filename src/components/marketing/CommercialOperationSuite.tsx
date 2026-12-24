import { useState } from 'react';
import {
  ArrowRight,
  Barcode,
  Check,
  ClipboardCheck,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Printer,
  QrCode,
  Receipt,
  Ruler,
  Scissors,
  Sparkles,
  Tag,
  Ticket,
  UtensilsCrossed,
  Wallet,
  Wrench,
} from 'lucide-react';

type OperationPillarId = 'pdv' | 'tables' | 'quotes' | 'stock';

type OperationPillar = {
  id: OperationPillarId;
  tabLabel: string;
  eyebrow: string;
  title: string;
  description: string;
  highlights: string[];
  badge: string;
  accent: string;
  previewHeader: string;
  previewSub: string;
  previewRows: { label: string; value: string; tone?: 'ok' | 'accent' | 'muted' }[];
  previewFooter: string;
  icon: typeof Barcode;
};

const OPERATION_PILLARS: OperationPillar[] = [
  {
    id: 'pdv',
    tabLabel: 'PDV Express, Caixa & Vale-Troca',
    eyebrow: 'BALCÃO ÁGIL E GAVETA CONFERIDA',
    title: 'Venda no balcão com leitor de barras, troco e vale-troca automático.',
    description:
      'Bipe produtos por SKU ou código de barras, calcule troco em dinheiro na hora, emita crédito de devolução com código único e feche o caixa do dia sem planilha paralela.',
    highlights: [
      'Leitura rápida por código de barras ou busca instantânea',
      'Abertura, sangria, suprimento e conferência da gaveta de caixa',
      'Vale-troca VT-XXXXXX abatido direto no pagamento ou PIX',
      'Impressão térmica 80mm e 58mm compatível com o painel',
    ],
    badge: 'Varejo, Lojas & Balcão',
    accent: '#2157A0',
    previewHeader: 'PDV Express · Caixa #01 Aberto',
    previewSub: 'Leitor ativo · Cupom térmico 80mm pronto',
    previewRows: [
      { label: '2x Camiseta Algodão (SKU 789102)', value: 'R$ 119,80' },
      { label: 'Vale-troca aplicado (VT-492810)', value: '- R$ 30,00', tone: 'accent' },
      { label: 'Total líquido · PIX ou Dinheiro', value: 'R$ 89,80', tone: 'ok' },
    ],
    previewFooter: 'Gaveta conferida em tempo real · Comissão por vendedor',
    icon: Barcode,
  },
  {
    id: 'tables',
    tabLabel: 'Mesas, Comandas & QR na Mesa',
    eyebrow: 'SALÃO SEM ERRO DE ANOTAÇÃO',
    title: 'Mapa de mesas ao vivo, lançamento pelo garçom e QR Code exclusivo.',
    description:
      'Cada mesa tem seu próprio QR Code (?mesa=XX). O cliente pede direto da mesa ou o garçom lança pelo celular, com divisão de conta e fechamento completo.',
    highlights: [
      'Mapa visual com status livre, ocupada e tempo de atendimento',
      'QR Code imprimível por mesa para autoatendimento sem app',
      'Lançamento rápido pelo garçom integrado à cozinha / KDS',
      'Fechamento da mesa com divisão por pessoa e recibo térmico',
    ],
    badge: 'Restaurantes, Bares & Cafés',
    accent: '#A94726',
    previewHeader: 'Salão · Mesa 05 Ocupada (4 pessoas)',
    previewSub: 'QR Code ?mesa=05 ativo · Garçom: Lucas',
    previewRows: [
      { label: '2x Burger Artesanal + Bacon extra', value: 'R$ 68,00' },
      { label: '1x Jarra Suco Natural 1L', value: 'R$ 24,00' },
      { label: 'Divisão sugerida (4 pessoas)', value: 'R$ 23,00 / pessoa', tone: 'ok' },
    ],
    previewFooter: 'Pedidos vão direto para a cozinha / KDS sem papel rasurado',
    icon: UtensilsCrossed,
  },
  {
    id: 'quotes',
    tabLabel: 'Orçamentos PDF+PIX, O.S. & Simuladores',
    eyebrow: 'SERVIÇOS, OFICINAS E SOB MEDIDA',
    title: 'Ordens de Serviço, simulador de vidro m² e plano de corte de 6 metros.',
    description:
      'Registre laudo técnico, senha e acessórios na O.S., calcule chapas por m² com margem de perda ou otimize barras de 6m na serralheria — e gere PDF já com QR PIX.',
    highlights: [
      'O.S. (OS-XXXX) com laudo técnico, peças do catálogo e garantia',
      'Simulador de vidraçaria por m² com cálculo automático de perda',
      'Plano de corte linear (barras de 6m) para serralheria e esquadrias',
      'Orçamento em PDF pronto para WhatsApp com QR Code PIX embutido',
    ],
    badge: 'Assistência, Vidraçaria & Serralheria',
    accent: '#246565',
    previewHeader: 'Ordem de Serviço OS-1048 · Em Bancada',
    previewSub: 'Simulador m² e Plano de Corte 6m integrados',
    previewRows: [
      { label: 'Troca de tela + película (laudo anexado)', value: 'R$ 280,00' },
      { label: 'Box Vidro Temperado 1,40 × 1,90m (2,66 m²)', value: 'R$ 745,00' },
      { label: 'PDF com QR PIX gerado', value: 'Pronto para envio', tone: 'ok' },
    ],
    previewFooter: 'Conversão de orçamento para O.S. ou venda em 1 clique',
    icon: Wrench,
  },
  {
    id: 'stock',
    tabLabel: 'XML NF-e, Etiquetas & Crediário',
    eyebrow: 'REPOSIÇÃO RÁPIDA E COBRANÇA PRÓPRIA',
    title: 'Importe XML de nota fiscal, imprima etiquetas e controle o carnê.',
    description:
      'Dê entrada no estoque lendo o XML da NF-e com estorno seguro item a item, gere etiquetas de gôndola com código de barras e acompanhe parcelas do crediário.',
    highlights: [
      'Entrada assistida de XML NF-e com vínculo de produtos e estorno',
      'Gerador de etiquetas de preço e código de barras para impressão',
      'Crediário e carnê da loja com controle de parcelas e vencimentos',
      'Despesas fixas mensais e fluxo de caixa gerencial no mesmo lugar',
    ],
    badge: 'Comércio, Autopeças & Roupas',
    accent: '#3C4B9D',
    previewHeader: 'Entrada XML NF-e #45892 · 18 itens',
    previewSub: 'Etiquetas geradas · Crediário ativo',
    previewRows: [
      { label: 'XML NF-e processado (custo médio atualizado)', value: '18 / 18 itens', tone: 'ok' },
      { label: 'Etiquetas com código de barras', value: 'Prontas p/ A4 ou térmica' },
      { label: 'Carnê / Crediário · Parcela 2/4', value: 'Vence em 10 dias', tone: 'accent' },
    ],
    previewFooter: 'Progresso salvo item a item com histórico auditável',
    icon: FileSpreadsheet,
  },
];

export function CommercialOperationSuite({ trialDays = 0 }: { trialDays?: number }) {
  const [activeId, setActiveId] = useState<OperationPillarId>('pdv');
  const active = OPERATION_PILLARS.find((item) => item.id === activeId) ?? OPERATION_PILLARS[0];
  const ActiveIcon = active.icon;

  return (
    <section
      className="commercial-op-suite"
      aria-labelledby="commercial-op-suite-title"
    >
      <div className="sales-shell">
        <div className="commercial-op-suite__heading">
          <div>
            <span className="commercial-eyebrow">
              <span />
              DO BALCÃO À ASSISTÊNCIA TÉCNICA
            </span>
            <h2 id="commercial-op-suite-title">
              Ferramentas reais de operação,
              <br />
              <em>prontas para acelerar sua rotina.</em>
            </h2>
          </div>
          <p>
            Além da vitrine online, o VendeWeb entrega PDV, mesas com QR Code,
            ordens de serviço, simuladores de medida, entrada de XML NF-e e crediário
            no mesmo painel.
          </p>
        </div>

        <div
          className="commercial-op-suite__tabs"
          role="tablist"
          aria-label="Recursos operacionais do VendeWeb"
        >
          {OPERATION_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            const selected = pillar.id === active.id;
            return (
              <button
                key={pillar.id}
                type="button"
                role="tab"
                aria-selected={selected}
                className={selected ? 'is-active' : undefined}
                style={{ '--op-accent': pillar.accent } as React.CSSProperties}
                onClick={() => setActiveId(pillar.id)}
              >
                <span className="commercial-op-suite__tab-icon" aria-hidden="true">
                  <Icon size={18} />
                </span>
                <span>{pillar.tabLabel}</span>
              </button>
            );
          })}
        </div>

        <div
          key={active.id}
          className="commercial-op-suite__panel"
          role="tabpanel"
          style={{ '--op-accent': active.accent } as React.CSSProperties}
        >
          <div className="commercial-op-suite__copy">
            <span className="commercial-op-suite__badge">
              <Sparkles size={13} aria-hidden="true" />
              {active.badge}
            </span>
            <small className="commercial-op-suite__eyebrow">{active.eyebrow}</small>
            <h3>{active.title}</h3>
            <p>{active.description}</p>
            <ul className="commercial-op-suite__list">
              {active.highlights.map((item) => (
                <li key={item}>
                  <Check size={15} aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <div className="commercial-op-suite__actions">
              <a
                className="sales-cta-primary"
                href={trialDays ? "/cadastro?plan=DEMO" : "#planos"}
                aria-label={trialDays ? `Comece grátis · ${trialDays} dias na operação completa` : "Ver planos da operação"}
              >
                {trialDays ? `Comece grátis · ${trialDays} dias` : "Ver planos"} <ArrowRight size={16} />
              </a>
              <a className="commercial-hero-pricing-link" href="#planos">
                Ver planos por ramo
              </a>
            </div>
          </div>

          <div className="commercial-op-suite__preview" aria-label={`Prévia ilustrativa: ${active.tabLabel}`}>
            <div className="commercial-op-suite__preview-top">
              <span className="commercial-op-suite__preview-icon" aria-hidden="true">
                <ActiveIcon size={20} />
              </span>
              <div>
                <strong>{active.previewHeader}</strong>
                <small>{active.previewSub}</small>
              </div>
              <span className="commercial-op-suite__live-dot">NO PAINEL</span>
            </div>

            <div className="commercial-op-suite__preview-rows">
              {active.previewRows.map((row) => (
                <div
                  key={row.label}
                  className={`commercial-op-suite__preview-row ${row.tone ? `is-${row.tone}` : ''}`}
                >
                  <span>{row.label}</span>
                  <strong>{row.value}</strong>
                </div>
              ))}
            </div>

            <div className="commercial-op-suite__preview-icons" aria-hidden="true">
              <span><QrCode size={14} /> QR & PIX</span>
              <span><Printer size={14} /> Térmica</span>
              <span><Receipt size={14} /> PDF</span>
              <span><Tag size={14} /> Etiquetas</span>
              <span><Ruler size={14} /> m² / 6m</span>
              <span><ClipboardCheck size={14} /> O.S.</span>
              <span><Ticket size={14} /> Vale-Troca</span>
              <span><Wallet size={14} /> Caixa</span>
              <span><CreditCard size={14} /> Carnê</span>
              <span><Scissors size={14} /> Corte</span>
              <span><FileText size={14} /> XML NF-e</span>
            </div>

            <footer>
              <Check size={14} aria-hidden="true" />
              <span>{active.previewFooter}</span>
            </footer>
          </div>
        </div>
      </div>
    </section>
  );
}
