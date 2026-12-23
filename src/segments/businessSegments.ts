import type { StoreVisualTheme } from '../types';
import { normalizeStoreVisualTheme, STORE_VISUAL_THEME_PRESETS } from '../utils/storeVisualTheme';

export type BusinessSegment = 'food' | 'confectionery' | 'retail' | 'printing3d' | 'rentals' | 'services' | 'florist' | 'personal' | 'fitness' | 'nutrition' | 'creator' | 'beauty';
type SegmentProfile = {
  id: BusinessSegment; label: string; description: string; catalogLabel: string; productLabel: string;
  searchPlaceholder: string; heroEyebrow: string; heroTitle: string; heroDescription: string;
  adminTitle: string; primaryColor: string; accentColor: string; examples: string[];
};

export const BUSINESS_SEGMENTS: SegmentProfile[] = [
  {id:'food',label:'Alimentação',description:'Restaurantes, lanchonetes e delivery.',catalogLabel:'Cardápio',productLabel:'Produto',searchPlaceholder:'Buscar no cardápio...',heroEyebrow:'PEDIDO DIRETO',heroTitle:'Seu próximo favorito está aqui',heroDescription:'Escolha seus produtos e faça seu pedido direto com a loja.',adminTitle:'Operação da loja',primaryColor:'#17633D',accentColor:'#A94726',examples:['Especial da casa','Combo para compartilhar','Favorito da semana']},
  {id:'confectionery',label:'Doces e confeitaria',description:'Doces prontos, lembranças e encomendas.',catalogLabel:'Catálogo de doces',productLabel:'Produto',searchPlaceholder:'Buscar doces e encomendas...',heroEyebrow:'FEITO PARA CELEBRAR',heroTitle:'Pequenos detalhes, grandes momentos',heroDescription:'Encontre doces, presentes e produtos para sua ocasião.',adminTitle:'Ateliê e encomendas',primaryColor:'#803E57',accentColor:'#AD5E35',examples:['Doce especial','Caixa para presentear','Favorito da casa']},
  {id:'retail',label:'Produtos e varejo',description:'Lojas, presentes, acessórios e produtos prontos.',catalogLabel:'Catálogo',productLabel:'Produto',searchPlaceholder:'Buscar produtos...',heroEyebrow:'ESCOLHAS DA LOJA',heroTitle:'Encontre o que combina com você',heroDescription:'Explore os produtos, confira os detalhes e compre direto da loja.',adminTitle:'Loja e catálogo',primaryColor:'#2157A0',accentColor:'#9D4D21',examples:['Novidade da loja','Seleção especial','Mais procurado']},
  {id:'printing3d',label:'Impressão 3D e personalizados',description:'Peças, chaveiros, brindes e projetos sob medida.',catalogLabel:'Peças e personalizados',productLabel:'Peça',searchPlaceholder:'Buscar peças e brindes...',heroEyebrow:'IDEIAS QUE GANHAM FORMA',heroTitle:'Do seu projeto à peça pronta',heroDescription:'Conheça as peças disponíveis. Projetos sob medida são combinados com a loja.',adminTitle:'Produção e projetos',primaryColor:'#3C4B9D',accentColor:'#A04724',examples:['Chaveiro personalizado','Peça funcional','Brinde para empresas']},
  {id:'rentals',label:'Aluguel e eventos',description:'Pula-pula, piscina de bolinhas e brinquedos para festas.',catalogLabel:'Catálogo de brinquedos e eventos',productLabel:'Brinquedo',searchPlaceholder:'Encontre o brinquedo ideal para sua festa...',heroEyebrow:'DIVERSÃO PARA TODOS OS MOMENTOS',heroTitle:'Diversão para todos os momentos!',heroDescription:'Aluguel de brinquedos para sua festa ficar ainda mais especial. Consulte a disponibilidade na data desejada.',adminTitle:'Agenda e locações',primaryColor:'#6D28D9',accentColor:'#F97316',examples:['Pula-pula','Piscina de bolinhas','Combos e Brinquedos']},
  {id:'services',label:'Serviços e outros negócios',description:'Serviços, ateliês e operações com catálogo próprio.',catalogLabel:'Produtos e serviços',productLabel:'Item',searchPlaceholder:'Buscar produtos e serviços...',heroEyebrow:'FEITO PARA VOCÊ',heroTitle:'Soluções com atendimento próximo',heroDescription:'Conheça o catálogo e os detalhes de cada produto ou serviço.',adminTitle:'Serviços e atendimento',primaryColor:'#246565',accentColor:'#9B4B2C',examples:['Serviço especial','Projeto sob medida','Seleção do negócio']},
  {id:'florist',label:'Floricultura',description:'Arranjos, presentes e encomendas.',catalogLabel:'Flores e presentes',productLabel:'Arranjo',searchPlaceholder:'Buscar flores e presentes...',heroEyebrow:'PARA ALGUÉM ESPECIAL',heroTitle:'Um gesto que floresce',heroDescription:'Escolha seu arranjo e combine os detalhes da entrega com a floricultura.',adminTitle:'Arranjos e encomendas',primaryColor:'#6B4965',accentColor:'#817B41',examples:['Buquê da estação','Arranjo para presentear','Orquídea especial']},
  {id:'personal',label:'Personal trainer',description:'Consultorias, serviços e acompanhamento de alunos.',catalogLabel:'Treinos e consultorias',productLabel:'Serviço',searchPlaceholder:'Buscar consultorias e serviços...',heroEyebrow:'MOVIMENTO COM ORIENTAÇÃO',heroTitle:'Seu próximo passo, acompanhado',heroDescription:'Conheça os serviços e organize seu atendimento com o profissional.',adminTitle:'Alunos e atendimentos',primaryColor:'#245B48',accentColor:'#C06532',examples:['Avaliação inicial','Consultoria de treino','Acompanhamento mensal']},
  {id:'fitness',label:'Fitness/Academia',description:'Academia, Personal Trainer, treinos e acompanhamento de alunos.',catalogLabel:'Produtos e serviços',productLabel:'Item',searchPlaceholder:'Buscar produtos e serviços...',heroEyebrow:'TREINO COM ACOMPANHAMENTO',heroTitle:'Treine com orientação e constância',heroDescription:'Conheça os serviços, produtos e horários disponíveis da academia.',adminTitle:'Academia e alunos',primaryColor:'#245B48',accentColor:'#C06532',examples:['Avaliação física','Acompanhamento de treino','Produtos da academia']},
  {id:'nutrition',label:'Nutricionista',description:'Consultas, pacotes e gestão administrativa.',catalogLabel:'Consultas e serviços',productLabel:'Serviço',searchPlaceholder:'Buscar consultas e pacotes...',heroEyebrow:'CUIDADO NA SUA ROTINA',heroTitle:'Acompanhamento que cabe na sua vida',heroDescription:'Conheça as consultas e combine seu atendimento com o profissional.',adminTitle:'Clientes e consultas',primaryColor:'#577348',accentColor:'#AC654D',examples:['Consulta inicial','Consulta de retorno','Pacote de acompanhamento']},
  {id:'beauty',label:'Beleza e Estética',description:'Salões, barbearias, unhas, maquiagem e cuidados estéticos não médicos.',catalogLabel:'Serviços de beleza',productLabel:'Serviço',searchPlaceholder:'Buscar serviços...',heroEyebrow:'SEU MOMENTO DE CUIDADO',heroTitle:'Reserve seu próximo momento de beleza',heroDescription:'Escolha os serviços, conheça os valores e encontre um horário.',adminTitle:'Agenda e salão',primaryColor:'#79534A',accentColor:'#B67560',examples:['Escova','Corte','Manicure']},
  {id:'creator',label:'Influenciador digital',description:'Produtos, campanhas, links e parcerias.',catalogLabel:'Produtos e parcerias',productLabel:'Oferta',searchPlaceholder:'Buscar produtos e serviços...',heroEyebrow:'IDEIAS QUE CONECTAM',heroTitle:'Conteúdo, produtos e novas conexões',heroDescription:'Explore as ofertas, os serviços e os links deste criador.',adminTitle:'Campanhas e conteúdo',primaryColor:'#5743A3',accentColor:'#BD5B48',examples:['Material digital','Consultoria criativa','Parceria comercial']},
];

/** Primary registration choices; all supported business segments are selectable. */
export const PRIMARY_BUSINESS_SEGMENTS: BusinessSegment[] = BUSINESS_SEGMENTS.map(segment => segment.id);

/** Segments whose primary storefront operation requires active catalog products. */
const PRODUCT_CATALOG_SEGMENTS: ReadonlySet<BusinessSegment> = new Set(['food', 'confectionery', 'retail', 'printing3d', 'florist']);

export function segmentRequiresCatalogProducts(theme: unknown): boolean {
  return PRODUCT_CATALOG_SEGMENTS.has(getBusinessSegment(theme).id);
}

export function getStoreOnboardingStatus(store: {
  accessStatus?: string;
  businessSegment?: unknown;
  activeProductCount: number;
  adminUserCount: number;
}): { pending: boolean; badge: string; reason: string } {
  if (store.accessStatus && store.accessStatus !== 'online') return { pending: false, badge: '', reason: '' };
  if (store.adminUserCount === 0) return { pending: true, badge: 'Sem acesso', reason: 'Nenhum usuário administrativo ativo vinculado' };
  const profile = getBusinessSegment(store.businessSegment);
  if (segmentRequiresCatalogProducts(profile.id) && store.activeProductCount === 0) {
    return { pending: true, badge: '0 ativos', reason: `Nenhum ${profile.productLabel.toLocaleLowerCase('pt-BR')} ativo publicado` };
  }
  return { pending: false, badge: '', reason: '' };
}

export function normalizeBusinessSegment(value: unknown): BusinessSegment {
  return BUSINESS_SEGMENTS.some(segment => segment.id === value) ? value as BusinessSegment : 'food';
}

export function isDefaultStoreImage(url: string): boolean {
  return ['/assets/placeholder-food.svg','/assets/marketing/app-splash-v2.png','/assets/marketing/app-splash-v2.webp'].includes(url.split('?')[0]);
}

export function getBusinessSegment(theme: unknown): SegmentProfile {
  const value = theme && typeof theme === 'object' ? (theme as {businessSegment?: unknown}).businessSegment : theme;
  return BUSINESS_SEGMENTS.find(segment => segment.id === normalizeBusinessSegment(value))!;
}

/** Shared storefront wording; presentation never changes the selling rules. */
export function catalogNavigationLabels(theme: unknown): { back: string; browse: string; empty: string; changed: string } {
  const catalog = getBusinessSegment(theme).catalogLabel.toLocaleLowerCase('pt-BR');
  return {
    back: /^(catálogo|cardápio)/.test(catalog) ? `Voltar ao ${catalog}` : `Voltar para ${catalog}`,
    browse: `Ver ${catalog}`,
    empty: `Escolha seus itens em ${catalog} e volte aqui para finalizar.`,
    changed: `Os itens do último pedido mudaram ou não estão disponíveis. Escolha novamente em ${catalog}.`,
  };
}

/** Presentation only: never enables operational modules or changes selling rules. */
export function resolveBusinessTheme(theme: unknown): StoreVisualTheme {
  const safe = normalizeStoreVisualTheme(theme);
  const segment = getBusinessSegment(safe);
  if (safe.preset !== 'foodweb' || segment.id === 'food') return safe;
  return {...safe, primaryColor:segment.primaryColor, accentColor:segment.accentColor};
}

export function selectBusinessSegment(theme: unknown, segment: BusinessSegment): StoreVisualTheme {
  const safe = normalizeStoreVisualTheme(theme);
  const selected = normalizeBusinessSegment(segment);
  if (safe.preset === 'foodweb' && selected === 'food') return {...STORE_VISUAL_THEME_PRESETS.foodweb,businessSegment:selected};
  return resolveBusinessTheme({...safe, businessSegment:selected});
}

export type StorefrontThemePreset = {
  id: string;
  label: string;
  segment: BusinessSegment;
  primaryColor: string;
  accentColor: string;
  heroEyebrow: string;
  heroTitle: string;
  searchPlaceholder: string;
  categories: string[];
};

export const STOREFRONT_THEME_PRESETS: StorefrontThemePreset[] = [
  { id: 'kids_rentals', label: 'Brinquedos infantis e pula-pula', segment: 'rentals', primaryColor: '#6D28D9', accentColor: '#F97316', heroEyebrow: 'DIVERSÃO PARA TODOS OS MOMENTOS', heroTitle: 'Diversão para todos os momentos!', searchPlaceholder: 'Encontre o brinquedo ideal para sua festa...', categories: ['Pula-pula', 'Piscina de Bolinhas', 'Combos e Brinquedos'] },
  { id: 'icecream_popsicles', label: 'Picolé, sorvetes e açaí', segment: 'food', primaryColor: '#0284C7', accentColor: '#F59E0B', heroEyebrow: 'REFRESCÂNCIA NO SEU DIA', heroTitle: 'Escolha seu sabor favorito!', searchPlaceholder: 'Buscar picolés, sorvetes e combos...', categories: ['Picolés', 'Sorvetes no pote', 'Combos família'] },
  { id: 'popcorn_sweets', label: 'Pipoca gourmet e doces (Doce Lua)', segment: 'confectionery', primaryColor: '#7C2D12', accentColor: '#D97706', heroEyebrow: 'FEITO PARA CELEBRAR', heroTitle: 'Crocância e carinho em cada pedido', searchPlaceholder: 'Buscar pipocas gourmet, doces e kits...', categories: ['Pipocas gourmet', 'Doces artesanais', 'Kits para festa'] },
  { id: 'printing3d_studio', label: 'Impressão 3D e personalizados', segment: 'printing3d', primaryColor: '#3C4B9D', accentColor: '#A04724', heroEyebrow: 'IDEIAS QUE GANHAM FORMA', heroTitle: 'Do seu projeto à peça pronta', searchPlaceholder: 'Buscar peças, miniaturas e brindes 3D...', categories: ['Peças prontas', 'Personalizados', 'Brindes e lotes'] },
  { id: 'fitness_gym', label: 'Academia e Fitness', segment: 'fitness', primaryColor: '#245B48', accentColor: '#C06532', heroEyebrow: 'TREINO COM ACOMPANHAMENTO', heroTitle: 'Treine com orientação e constância', searchPlaceholder: 'Buscar planos, treinos e produtos...', categories: ['Planos e matrículas', 'Avaliação física', 'Suplementos e kits'] },
];

