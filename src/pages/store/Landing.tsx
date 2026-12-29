import { BUSINESS_SEGMENTS, normalizeBusinessSegment, type BusinessSegment } from '../../segments/businessSegments';
import { useSegmentPrices, segmentPrice } from '../../services/segmentPricingApi';
import {
  Activity,
  ArrowRight,
  CakeSlice,
  CalendarDays,
  Check,
  Dumbbell,
  Flower2,
  HeartPulse,
  Megaphone,
  MessageCircle,
  Printer,
  Scissors,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Utensils as UtensilsIcon,
  Wrench,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useState, type CSSProperties } from 'react';
import { LoadingState } from '../../components/ui/AsyncState';
import { SmoothCollapse } from '../../components/ui/MotionPrimitives';
import { loadPublicLanding, type LandingPlan, type PublicLanding } from '../../services/landingApi';
import { currency } from '../../utils/format';
import { ExistingValueSection } from '../../components/marketing/ExistingValueSection';
import '../../segments/commercial.css';
import { CommercialHero, CommercialModules, CommercialFinal } from '../../components/marketing/CommercialSegments';
import { CommercialOperationSuite } from '../../components/marketing/CommercialOperationSuite';
import { PLATFORM_BRAND } from '../../lib/brand';

const InteractiveShowcase = lazy(() =>
  import('../../components/marketing/InteractiveShowcase').then((module) => ({
    default: module.InteractiveShowcase,
  })),
);
const SegmentShowcase = lazy(() =>
  import('../../components/marketing/SegmentShowcase').then((module) => ({
    default: module.SegmentShowcase,
  })),
);

const SEGMENT_ICONS: Record<BusinessSegment, typeof Store> = {
  food: UtensilsIcon,
  confectionery: CakeSlice,
  retail: ShoppingBag,
  printing3d: Printer,
  rentals: CalendarDays,
  services: Wrench,
  florist: Flower2,
  personal: Dumbbell,
  fitness: Activity,
  nutrition: HeartPulse,
  beauty: Scissors,
  creator: Megaphone,
};

const SEGMENT_HIGHLIGHTS: Record<BusinessSegment, string[]> = {
  food: ['Mesas, Garçom & QR na Mesa', 'Cozinha / KDS & Térmica 80mm', 'Adicionais e Combos'],
  confectionery: ['Encomendas com Data & Cartão', 'Fichas Técnicas & Custo', 'Variações e Caixas'],
  retail: ['PDV com Leitor de Barras', 'XML NF-e & Etiquetas', 'Gaveta de Caixa & Vale-Troca'],
  printing3d: ['Orçamentos PDF + PIX', 'Projetos Sob Medida', 'Fila de Produção'],
  rentals: ['Agenda sem Conflito', 'Locação por Data', 'Sinal & Contratos'],
  services: ['Ordens de Serviço (O.S.)', 'Simulador m² & Corte 6m', 'Orçamentos PDF + PIX'],
  florist: ['Cartão & Data Programada', 'Zonas de Entrega', 'Presentes e Arranjos'],
  personal: ['Portal de Alunos', 'Rotinas & Avaliações', 'Agenda de Sessões'],
  fitness: ['Matrículas & Planos', 'Portal do Aluno & Treinos', 'Avaliação Física'],
  nutrition: ['Consultas & Retornos', 'Pacotes de Acompanhamento', 'Agenda Administrativa'],
  beauty: ['Agenda por Profissional', 'Preço por Porte/Duração', 'Sinal & Comissões'],
  creator: ['Página de Links & Portfólio', 'Produtos Digitais', 'Campanhas & Parcerias'],
};

type PlanMarketingContent = {
  eyebrow: string;
  description: string;
  idealFor: string;
  features: string[];
  contactLabel: string;
  intent: 'trial' | 'commercial';
};

const planMarketingContent: Record<string, PlanMarketingContent> = {
  ESSENTIAL: {
    eyebrow: 'PARA COMEÇAR',
    description:
      'A base para publicar seus produtos, receber pedidos e organizar o atendimento em um canal próprio.',
    idealFor: 'Negócios que estão começando e querem uma vitrine simples para vender.',
    features: [
      'Até 40 produtos no catálogo',
      'Até 12 categorias organizadas',
      '1 imagem por produto',
      'Pedidos online com carrinho',
      'WhatsApp integrado após o pedido salvo',
      'Delivery e retirada no local',
      'Cobrança por PIX dentro do fluxo',
    ],
    contactLabel: 'Quero saber sobre o Essencial',
    intent: 'commercial',
  },
  STARTER: {
    eyebrow: 'MAIS INDICADO',
    description:
      'O Profissional reúne os recursos mais importantes para vender melhor, acompanhar a operação e dar mais consistência à gestão do negócio.',
    idealFor: 'Lojas que querem acompanhar vendas, produtos e o financeiro do dia a dia.',
    features: [
      'Até 120 produtos no catálogo',
      'Até 30 categorias e 120 adicionais',
      'Até 5 imagens por produto',
      'Pedidos online com delivery e retirada',
      'WhatsApp integrado após o pedido salvo',
      'Analytics comercial para acompanhar desempenho',
      'Financeiro gerencial com entradas e saídas',
      'Leitura local de boletos, cupons e comprovantes',
      'Estoque de insumos com custo médio e alertas de reposição',
      'Fichas técnicas para consumo automático na produção',
      'Visão de custo e margem estimada por produto',
      'Banner personalizado na vitrine',
      'Experiência otimizada para celular',
    ],
    contactLabel: 'Quero testar o Profissional',
    intent: 'trial',
  },
  PROFESSIONAL: {
    eyebrow: 'MAIS COMPLETO',
    description: `Para quem quer transformar a ${PLATFORM_BRAND} em uma ferramenta contínua de venda, relacionamento e operação, com mais autonomia de marca e recursos para crescer sem trocar de plataforma.`,
    idealFor:
      'Operações com maior volume, identidade própria e necessidade de mais capacidade de catálogo.',
    features: [
      'Tudo do plano Profissional',
      'Produtos, categorias e adicionais sem limite definido',
      'Até 10 imagens por produto',
      'Financeiro gerencial completo',
      'Leitura de documentos financeiros',
    ],
    contactLabel: 'Quero crescer com o Premium',
    intent: 'commercial',
  },
};

const planFeatures = (plan: LandingPlan, content: PlanMarketingContent) => {
  const allowed = (feature: string) =>
    !(
      (!plan.customDomain && /dom[ií]nio pr[oó]prio/i.test(feature)) ||
      (!plan.reports && /analytics|relat[oó]rio/i.test(feature)) ||
      (!plan.prioritySupport && /suporte priorit[aá]rio/i.test(feature))
    );
  const limits = [
    plan.productLimit == null
      ? 'Produtos sem limite definido'
      : `Até ${plan.productLimit} produtos ativos`,
    plan.categoryLimit == null && plan.addonLimit == null
      ? 'Categorias e adicionais sem limite definido'
      : `Até ${plan.categoryLimit ?? 'sem limite'} categorias e ${plan.addonLimit ?? 'sem limite'} adicionais`,
    plan.imageLimitPerProduct == null
      ? 'Imagens por produto liberadas no catálogo'
      : `Até ${plan.imageLimitPerProduct} ${plan.imageLimitPerProduct === 1 ? 'imagem' : 'imagens'} por produto`,
  ];
  const fixed = content.features.filter(
    (feature) =>
      !/^(?:Até \d+|\d+) (?:produtos|categorias|imagem|imagens)|Produtos, categorias|Categorias e adicionais/i.test(
        feature,
      ),
  );
  const capabilities = [
    plan.customDomain && 'Domínio próprio incluído',
    plan.reports && 'Analytics e relatórios comerciais',
    plan.prioritySupport && 'Suporte prioritário para a operação',
  ].filter(Boolean) as string[];
  return [...limits, ...fixed, ...capabilities, ...(plan.marketingBenefits || [])]
    .filter(allowed)
    .filter((feature, index, all) => all.indexOf(feature) === index);
};

const getPlanContent = (plan: LandingPlan, trialDays: number): PlanMarketingContent => {
  if (plan.code === 'STARTER' && trialDays > 0) {
    return {
      ...planMarketingContent.STARTER,
      contactLabel: `Quero testar por ${trialDays} dias`,
    };
  }

  return (
    planMarketingContent[plan.code] ?? {
      eyebrow: plan.code,
      description: 'Recursos pensados para vender online com praticidade e gestão simples.',
      idealFor: 'Operações que buscam um processo digital mais organizado.',
      features: plan.featureCodes,
      contactLabel: `Quero falar sobre o ${plan.name}`,
      intent: 'commercial',
    }
  );
};

export default function Landing() {
  const { rows: segmentPrices, loading: pricesLoading } = useSegmentPrices();
  const [priceSegment, setPriceSegment] = useState<BusinessSegment>(() =>
    normalizeBusinessSegment(typeof window==='undefined' ? undefined : new URLSearchParams(window.location.search).get('segment')));
  const trialHref = `/cadastro?plan=DEMO&segment=${priceSegment}`;
  const [data, setData] = useState<PublicLanding | null>(null);
  const [deepDemoOpen, setDeepDemoOpen] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoadError(false);
    void loadPublicLanding()
      .then((value) => {
        if (active) setData(value);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  if (!data)
    return (
      <div className="food-sales-page food-sales-page--segments">
        <header className="sales-nav">
          <div className="sales-shell">
            <a className="sales-brand" href="/">
              VendeWeb
            </a>
            <nav aria-label="Navegação comercial">
              <a href="#recursos">Recursos</a>
              <a href="#ramos">Para seu negócio</a>
              <a href="#planos">Planos</a>
            </nav>
          </div>
        </header>
        <CommercialHero />
        <section id="recursos" className="sales-shell">
          <h2>Venda online com uma operação organizada</h2>
          <p>
            Publique seu catálogo, compartilhe o link da loja, receba pedidos e acompanhe seus
            produtos. Recursos adicionais dependem do plano e da liberação para cada negócio.
          </p>
        </section>
        <section id="ramos" className="sales-shell">
          <h2 id="demonstracao">Uma vitrine para diferentes negócios</h2>
          <p>
            Alimentação, floricultura, comércio, salões e barbearias podem começar com o catálogo e
            os recursos adequados ao seu segmento.
          </p>
        </section>
        <section id="planos" className="sales-shell">
          <h2>Conheça os planos da VendeWeb</h2>
          {loadError ? (
            <div role="alert">
              <p>Não foi possível consultar os planos e as lojas. Tente novamente.</p>
              <button type="button" onClick={() => setAttempt((value) => value + 1)}>
                Tentar novamente
              </button>
            </div>
          ) : (
            <p role="status">Consultando planos e lojas disponíveis…</p>
          )}
        </section>
      </div>
    );

  const view = data;
  const demoHref = `/${encodeURIComponent(view.demoStoreSlug)}`;
  const trialDays = view.demoEnabled ? view.demoDurationDays : 0;
  const activeSegmentProfile =
    BUSINESS_SEGMENTS.find((segment) => segment.id === priceSegment) ?? BUSINESS_SEGMENTS[0];
  const hasSegmentPrices = segmentPrices.some((row) => row.segment === priceSegment);
  const segmentHighlights = SEGMENT_HIGHLIGHTS[priceSegment] ?? [];
  const ActiveSegmentIcon = SEGMENT_ICONS[priceSegment];
  const segmentThemeStyle = {
    '--seg-primary': activeSegmentProfile.primaryColor,
    '--seg-accent': activeSegmentProfile.accentColor,
  } as CSSProperties;

  return (
    <div className="food-sales-page food-sales-page-v43 food-sales-page-v44 food-sales-page-v59 food-sales-page--segments">
      <header className="sales-nav sales-nav-v44">
        <div className="sales-shell">
          <a className="sales-brand" href="/">
            <img className="foodweb-brand-mark brand-mark-image" src="/assets/vendeweb-mark.svg" alt="" />
            <strong>
              {PLATFORM_BRAND}
              <small>Seu negócio, em movimento.</small>
            </strong>
          </a>
          <nav aria-label="Navegação comercial">
            <a href="#ramos">Para seu negócio</a>
            <a href="#recursos">Recursos</a>
            <a href="#demonstracao">Demonstração</a>
            <a href="#planos">Planos</a>
          </nav>
          <div className="sales-nav-actions">
            <a href="/admin/login">Entrar</a>
            <a className="sales-nav-primary" href={trialDays ? trialHref : "#planos"}>
              {trialDays ? "Comece grátis" : "Ver planos"} <ArrowRight size={15} />
            </a>
          </div>
        </div>
      </header>

      <main className="sales-main">
        <CommercialHero trialDays={trialDays} trialHref={trialHref} />

        <Suspense
          fallback={
            <section
              id="demonstracao"
              className="sales-shell showcase-loading"
              aria-label="Demonstração por segmento"
            >
              <strong>Experimente o VendeWeb para o seu negócio.</strong>
              <span>Preparando os exemplos interativos…</span>
            </section>
          }
        >
          <SegmentShowcase selected={priceSegment} trialDays={trialDays} onViewPlans={setPriceSegment} />
        </Suspense>

        <section className="sales-shell sales-start-journey" aria-labelledby="start-journey-title">
          <div><h2 id="start-journey-title">Sua loja pronta para o próximo pedido</h2><p>Organize seu negócio em três passos.</p></div>
          <ol><li><Store aria-hidden="true"/><strong>Personalize sua vitrine</strong><span>Escolha o ramo e publique seus produtos ou serviços.</span></li><li><MessageCircle aria-hidden="true"/><strong>Compartilhe seu link</strong><span>Divulgue pelo WhatsApp, Instagram ou QR Code.</span></li><li><Activity aria-hidden="true"/><strong>Acompanhe a operação</strong><span>Consulte pedidos e organize o atendimento pelo painel.</span></li></ol>
          <a className="sales-cta-primary" href={trialDays ? `/cadastro?plan=DEMO&segment=${priceSegment}` : "#planos"} aria-label={trialDays ? `Comece grátis · ${trialDays} dias com o segmento selecionado` : "Escolha seu plano"}>{trialDays ? `Comece grátis · ${trialDays} dias` : "Escolha seu plano"} <ArrowRight size={17}/></a>
        </section>
        <ExistingValueSection variant="food" />

        <CommercialOperationSuite trialDays={trialDays} />

        <CommercialModules />

        <SmoothCollapse
          className="commercial-deep-demo sales-shell"
          variant="bare"
          open={deepDemoOpen}
          onOpenChange={setDeepDemoOpen}
          title={
            <span className="vw-inline-icon">
              <UtensilsIcon />
              Quer explorar o fluxo completo de alimentação?
            </span>
          }
          badge={
            <span className="vw-inline-icon">
              Abrir demonstração detalhada <ArrowRight size={17} />
            </span>
          }
        >
          <div className="commercial-demo-context">
            <span className="commercial-eyebrow">DO CARDÁPIO À OPERAÇÃO</span>
            <p>
              Monte um pedido, experimente o checkout e acompanhe o painel de uma loja fictícia.
              Nenhuma cobrança é feita.
            </p>
          </div>
          {deepDemoOpen && (
            <Suspense
              fallback={
                <div className="showcase-loading">
                  <LoadingState label="Preparando demonstração detalhada…" />
                </div>
              }
            >
              <InteractiveShowcase
                variant="food"
                demoHref={demoHref}
                sectionId="demonstracao-alimentacao"
              />
            </Suspense>
          )}
        </SmoothCollapse>

        <section id="lojas" className="sales-stores sales-stores-v43">
          <div className="sales-shell">
            <div className="sales-section-heading split">
              <div>
                <span>NEGÓCIOS PUBLICADOS</span>
                <h2>Cada loja, uma história. Cada marca, seu espaço.</h2>
              </div>
              <Store size={28} />
            </div>
            {view.stores.length ? (
              <div className="sales-store-grid">
                {view.stores.map((store) => (
                  <a
                    key={store.id}
                    className="sales-store-card"
                    href={`/${encodeURIComponent(store.slug)}`}
                  >
                    <div
                      className="sales-store-cover"
                      style={store.coverUrl ? { backgroundImage: `url(${store.coverUrl})` } : undefined}
                    ></div>
                    <div className="sales-store-content">
                      <img
                        src={store.logoUrl || '/assets/marketing/app-splash-v2.webp?v=20261015'}
                        alt=""
                        loading="lazy"
                        decoding="async"
                      />
                      <div>
                        <h3>{store.name}</h3>
                        <p>{store.description}</p>
                        <span>
                          {[store.city, store.state].filter(Boolean).join(' · ') || 'Atendimento online'}
                        </span>
                      </div>
                    </div>
                    <div className="sales-store-footer">
                      <span>
                        {store.deliveryEnabled ? 'Delivery' : ''}
                        {store.deliveryEnabled && store.pickupEnabled ? ' + ' : ''}
                        {store.pickupEnabled ? 'Retirada' : ''}
                      </span>
                      <strong>
                        Conhecer a loja <ArrowRight size={15} />
                      </strong>
                    </div>
                  </a>
                ))}
              </div>
            ) : (
              <div className="sales-empty-stores">
                <Store size={30} />
                <h3>As lojas publicadas aparecerão aqui automaticamente.</h3>
              </div>
            )}
          </div>
        </section>

        <section
          id="planos"
          className="sales-plans sales-plans-v43"
          aria-labelledby="sales-plans-title"
          style={segmentThemeStyle}
        >
          <div className="sales-shell">
            <div className="sales-section-heading center">
              <span className="commercial-eyebrow">
                <span />
                PREÇOS TRANSPARENTES POR RAMO
              </span>
              <h2 id="sales-plans-title">Compare os planos para o seu negócio</h2>
              <p>
                Toque no seu ramo em 1 clique para ver os valores de mercado e os recursos prontos
                para a sua operação.
              </p>
            </div>

            <div
              className="sales-segment-pills"
              role="radiogroup"
              aria-label="Ramo de atuação"
            >
              {BUSINESS_SEGMENTS.map((segment) => {
                const Icon = SEGMENT_ICONS[segment.id];
                const selected = priceSegment === segment.id;
                const essential = view.plans.find(plan => plan.code === "ESSENTIAL");
                const startingPrice = essential ? segmentPrice(segmentPrices, segment.id, "ESSENTIAL", essential.monthlyPrice) : null;
                return (
                  <button
                    key={segment.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`sales-segment-pill ${selected ? 'is-selected' : ''}`}
                    style={
                      {
                        '--pill-primary': segment.primaryColor,
                        '--pill-accent': segment.accentColor,
                      } as CSSProperties
                    }
                    onClick={() => setPriceSegment(segment.id)}
                  >
                    <span className="sales-segment-pill__icon" aria-hidden="true">
                      <Icon size={17} />
                    </span>
                    <span className="sales-segment-pill__body">
                      <strong>{segment.label}</strong>
                      <small>{startingPrice === null ? "Consultar planos" : `a partir de ${currency.format(startingPrice)}`}</small>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="sales-segment-spotlight" role="status" aria-live="polite">
              <div className="sales-segment-spotlight__head">
                <span className="sales-segment-spotlight__icon" aria-hidden="true">
                  <ActiveSegmentIcon size={20} />
                </span>
                <div>
                  <strong>{activeSegmentProfile.label}</strong>
                  <span>
                    {pricesLoading
                      ? 'Sincronizando tabela de mensalidades…'
                      : hasSegmentPrices
                        ? 'Mensalidades vigentes para este ramo.'
                        : 'Valores gerais vigentes.'}
                  </span>
                </div>
                <a
                  className="sales-segment-spotlight__cta"
                  href={trialDays ? `/cadastro?plan=DEMO&segment=${priceSegment}` : "#planos"}
                >
                  {trialDays ? "Testar" : "Planos para"} {activeSegmentProfile.label} <ArrowRight size={14} />
                </a>
              </div>
              <div className="sales-segment-spotlight__chips">
                {segmentHighlights.map((item) => (
                  <span key={item}>
                    <Sparkles size={12} aria-hidden="true" />
                    {item}
                  </span>
                ))}
              </div>
            </div>

            <div className="sales-plan-grid">
              {view.plans
                .filter((plan) => !['DEMO', 'BUSINESS'].includes(plan.code.trim().toUpperCase()))
                .map((plan) => {
                  const recommended = plan.code === 'STARTER';
                  const content = getPlanContent(plan, trialDays);
                  const currentPrice = segmentPrice(
                    segmentPrices,
                    priceSegment,
                    plan.code,
                    plan.monthlyPrice,
                  );
                  return (
                    <article
                      key={plan.id}
                      className={`sales-plan-card ${recommended ? 'recommended' : ''}`}
                    >
                      {recommended && trialDays > 0 && (
                        <span className="sales-plan-badge">{trialDays} dias grátis</span>
                      )}
                      <div className="sales-plan-header-v59">
                        <small>{content.eyebrow}</small>
                        <h3>{plan.name}</h3>
                        <div className="sales-plan-price">
                          <strong key={`${priceSegment}-${plan.code}`}>
                            {currency.format(currentPrice)}
                          </strong>
                          <span>/mês</span>
                        </div>
                        <p className="sales-plan-description-v59">{content.description}</p>
                        <div className="sales-plan-fit-v59">
                          <strong>Indicado para</strong>
                          <span>{content.idealFor}</span>
                        </div>
                      </div>
                      <ul>
                        {planFeatures(plan, content).map((feature) => (
                          <li key={`${plan.id}-${feature}`}>
                            <Check size={15} />
                            {feature}
                          </li>
                        ))}
                      </ul>
                      <a className={`sales-plan-contact-v59 ${recommended ? "sales-plan-contact-v59--featured" : ""}`} href={`/cadastro?plan=${encodeURIComponent(plan.code)}&segment=${priceSegment}`}>
                        {`Escolher ${plan.name}`} <ArrowRight size={16}/>
                      </a>
                      {recommended && trialDays > 0 && <a className="sales-trial-secondary" href={`/cadastro?plan=DEMO&segment=${priceSegment}`}>Comece grátis por {trialDays} dias</a>}
                    </article>
                  );
                })}
            </div>
            <div className="commercial-plan-note">
              <ShieldCheck size={19} aria-hidden="true" />
              <p>
                <strong>Recursos e limites conforme o plano contratado.</strong> Módulos
                complementares precisam da liberação do Admin Master para cada negócio. Pagamentos,
                sinais e repasses que exigem conferência continuam com confirmação manual.
              </p>
            </div>
          </div>
        </section>

        <CommercialFinal trialDays={trialDays} trialHref={trialHref} />
        {trialDays > 0 && <aside className="sales-mobile-trial" aria-label="Começar avaliação gratuita"><div><strong>Comece grátis</strong><small>{trialDays} dias após aprovação</small></div><a className="sales-cta-primary" href={`/cadastro?plan=DEMO&segment=${priceSegment}`}>Criar minha loja <ArrowRight size={16}/></a></aside>}
      </main>

      <footer className="sales-footer">
        <div className="sales-shell">
          <a className="sales-brand" href="/">
            <img className="foodweb-brand-mark brand-mark-image" src="/assets/vendeweb-mark.svg" alt="" />
            <strong>{PLATFORM_BRAND}</strong>
          </a>
          <span>Produtos, serviços e novas possibilidades para o seu negócio.</span>
          <a href="/admin/login">Área do lojista</a>
        </div>
      </footer>
    </div>
  );
}
