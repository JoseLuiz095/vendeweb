import type { BusinessSegment } from '../segments/businessSegments';
import type { Category, Product } from '../types';

export type StarterItemSeed = {
  name: string;
  description: string;
  price: number;
  visualEmoji: string;
  madeToOrder?: boolean;
  productionDays?: number;
};

export type SegmentStarterTemplate = {
  categoryName: string;
  categoryDescription: string;
  items: StarterItemSeed[];
};

const STARTER_BY_SEGMENT: Record<BusinessSegment, SegmentStarterTemplate> = {
  food: {
    categoryName: 'Destaques do Cardápio',
    categoryDescription: 'Itens iniciais para testar pedidos, adicionais e entrega.',
    items: [
      { name: 'Combo Artesanal da Casa', description: 'Lanche principal + acompanhamento + bebida.', price: 34.9, visualEmoji: '🍔' },
      { name: 'Porção Especial para Compartilhar', description: 'Ideal para 2 pessoas, preparada na hora.', price: 42.0, visualEmoji: '🍟' },
      { name: 'Bebida Gelada 350ml', description: 'Opção de bebida pronta para envio imediato.', price: 7.5, visualEmoji: '🥤' },
    ],
  },
  confectionery: {
    categoryName: 'Doces e Encomendas',
    categoryDescription: 'Exemplos de pronta entrega e encomenda.',
    items: [
      { name: 'Caixa com 6 Doces Gourmet', description: 'Sabores variados em embalagem para presente.', price: 28.0, visualEmoji: '🧁' },
      { name: 'Bolo Caseiro Especial', description: 'Massa fofinha com cobertura artesanal.', price: 48.0, visualEmoji: '🎂', madeToOrder: true, productionDays: 1 },
      { name: 'Combo Festa Pequena', description: 'Seleção pronta para comemorações.', price: 95.0, visualEmoji: '🎉', madeToOrder: true, productionDays: 2 },
    ],
  },
  retail: {
    categoryName: 'Seleção da Loja',
    categoryDescription: 'Produtos prontos para venda online ou balcão.',
    items: [
      { name: 'Produto Destaque da Vitrine', description: 'Item mais procurado da loja com envio rápido.', price: 59.9, visualEmoji: '🛍️' },
      { name: 'Kit Presente Combinado', description: 'Conjunto pronto para presentear.', price: 89.9, visualEmoji: '🎁' },
      { name: 'Acessório Essencial', description: 'Complemento prático para o dia a dia.', price: 24.9, visualEmoji: '✨' },
    ],
  },
  printing3d: {
    categoryName: 'Peças e Personalizados 3D',
    categoryDescription: 'Exemplos de peças prontas e sob encomenda.',
    items: [
      { name: 'Chaveiro Personalizado com Nome', description: 'Impressão 3D em PLA com acabamento fino.', price: 18.0, visualEmoji: '🔑', madeToOrder: true, productionDays: 2 },
      { name: 'Suporte Organizador de Mesa', description: 'Peça funcional resistente para escritório.', price: 45.0, visualEmoji: '🧩' },
      { name: 'Lote de Brindes Corporativos (10 un.)', description: 'Personalizável com logotipo sob aprovação.', price: 140.0, visualEmoji: '🏷️', madeToOrder: true, productionDays: 5 },
    ],
  },
  rentals: {
    categoryName: 'Brinquedos e Eventos',
    categoryDescription: 'Itens de exemplo para locação por data.',
    items: [
      { name: 'Pula-Pula Médio (Diária)', description: 'Montagem e desmontagem combinadas na região.', price: 180.0, visualEmoji: '🎪', madeToOrder: true, productionDays: 1 },
      { name: 'Piscina de Bolinhas Colorida', description: 'Ideal para festas infantis com até 10 crianças.', price: 150.0, visualEmoji: '🎈', madeToOrder: true, productionDays: 1 },
      { name: 'Combo Festa Completa', description: 'Dois brinquedos com condição especial para o evento.', price: 290.0, visualEmoji: '🥳', madeToOrder: true, productionDays: 1 },
    ],
  },
  services: {
    categoryName: 'Serviços Principais',
    categoryDescription: 'Serviços iniciais para orçamento e agendamento.',
    items: [
      { name: 'Atendimento / Diagnóstico Inicial', description: 'Avaliação completa com orientação técnica.', price: 80.0, visualEmoji: '🛠️' },
      { name: 'Serviço Padrão Completo', description: 'Execução completa com garantia combinada.', price: 160.0, visualEmoji: '⚙️', madeToOrder: true, productionDays: 1 },
      { name: 'Pacote Manutenção Preventiva', description: 'Revisão periódica para evitar imprevistos.', price: 220.0, visualEmoji: '📋' },
    ],
  },
  florist: {
    categoryName: 'Flores e Presentes',
    categoryDescription: 'Arranjos e presentes com entrega agendada.',
    items: [
      { name: 'Buquê do Dia com Cartão', description: 'Flores frescas da estação com mensagem personalizada.', price: 119.0, visualEmoji: '💐' },
      { name: 'Orquídea Phalaenopsis no Cachepô', description: 'Presente durável com embalagem especial.', price: 145.0, visualEmoji: '🪴' },
      { name: 'Cesta Carinho Especial', description: 'Arranjo floral acompanhado de mimo para presentear.', price: 189.0, visualEmoji: '🎀', madeToOrder: true, productionDays: 1 },
    ],
  },
  personal: {
    categoryName: 'Treinos e Consultorias',
    categoryDescription: 'Planos iniciais de acompanhamento.',
    items: [
      { name: 'Avaliação Física e Planejamento', description: 'Sessão inicial para definir metas e rotina.', price: 120.0, visualEmoji: '📏' },
      { name: 'Consultoria Online Mensal', description: 'Planilha personalizada com ajustes quinzenais.', price: 180.0, visualEmoji: '🏋️' },
      { name: 'Pacote Presencial 8 Sessões', description: 'Acompanhamento individualizado com horário reservado.', price: 560.0, visualEmoji: '🔥' },
    ],
  },
  fitness: {
    categoryName: 'Planos e Produtos',
    categoryDescription: 'Matrículas, avaliações e itens da academia.',
    items: [
      { name: 'Plano Mensal Academia', description: 'Acesso completo à musculação e acompanhamento.', price: 119.9, visualEmoji: '💪' },
      { name: 'Avaliação Física Completa', description: 'Bioimpedância e metas de treino.', price: 70.0, visualEmoji: '📊' },
      { name: 'Garrafa / Squeeze Oficial', description: 'Produto pronto para retirada na recepção.', price: 35.0, visualEmoji: '🥤' },
    ],
  },
  nutrition: {
    categoryName: 'Consultas e Pacotes',
    categoryDescription: 'Atendimentos nutricionais iniciais.',
    items: [
      { name: 'Consulta Nutricional Inicial', description: 'Anamnese completa e plano alimentar personalizado.', price: 220.0, visualEmoji: '🥗' },
      { name: 'Consulta de Retorno', description: 'Revisão de resultados e ajustes no cardápio.', price: 140.0, visualEmoji: '📅' },
      { name: 'Pacote Trimestral (3 Consultas)', description: 'Acompanhamento contínuo com suporte.', price: 490.0, visualEmoji: '🌿' },
    ],
  },
  beauty: {
    categoryName: 'Serviços de Beleza',
    categoryDescription: 'Serviços iniciais para agendamento rápido.',
    items: [
      { name: 'Corte e Finalização', description: 'Atendimento personalizado com lavagem inclusa.', price: 75.0, visualEmoji: '✂️' },
      { name: 'Manicure + Pedicure', description: 'Cuidado completo com esmaltação tradicional.', price: 65.0, visualEmoji: '💅' },
      { name: 'Hidratação + Escova', description: 'Tratamento capilar nutritivo e modelagem.', price: 95.0, visualEmoji: '✨' },
    ],
  },
  creator: {
    categoryName: 'Ofertas e Parcerias',
    categoryDescription: 'Produtos digitais, mentorias e publicidade.',
    items: [
      { name: 'Guia Digital / E-book Exclusivo', description: 'Material prático com entrega imediata.', price: 39.9, visualEmoji: '📘' },
      { name: 'Sessão de Mentoria Individual', description: 'Encontro online de 1 hora para tirar dúvidas.', price: 190.0, visualEmoji: '🎙️' },
      { name: 'Pacote Divulgação / Publi', description: 'Combo de stories + reels para marcas parceiras.', price: 450.0, visualEmoji: '📣' },
    ],
  },
};

export function getSegmentStarterTemplate(segment: BusinessSegment): SegmentStarterTemplate {
  return STARTER_BY_SEGMENT[segment] || STARTER_BY_SEGMENT.food;
}

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildSegmentStarterEntities(
  storeId: string,
  segment: BusinessSegment,
  createId: () => string,
  sortBase = 1,
): { category: Category; products: Product[] } {
  const template = getSegmentStarterTemplate(segment);
  const categoryId = createId();
  const category: Category = {
    id: categoryId,
    storeId,
    name: template.categoryName,
    slug: `${slugify(template.categoryName)}-${categoryId.slice(0, 6)}`,
    description: template.categoryDescription,
    active: true,
    sortOrder: sortBase,
  };

  const products: Product[] = template.items.map((item, idx) => {
    const id = createId();
    return {
      id,
      storeId,
      slug: `${slugify(item.name)}-${id.slice(0, 6)}`,
      name: item.name,
      description: item.description,
      categoryId,
      price: item.price,
      imageUrl: '',
      visualEmoji: item.visualEmoji,
      gallery: [],
      images: [],
      featured: idx === 0,
      active: true,
      madeToOrder: Boolean(item.madeToOrder),
      productionDays: item.productionDays ?? 0,
      stockStatus: 'available',
      availabilityStatus: 'available',
      trackStock: false,
      preparationTimeMinutes: 15,
      sortOrder: sortBase + idx,
      optionGroups: [],
      variations: [],
      addons: [],
    };
  });

  return { category, products };
}
