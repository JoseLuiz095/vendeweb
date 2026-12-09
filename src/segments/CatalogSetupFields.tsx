import type { BusinessSegment } from './businessSegments';

export const catalogExamples: Record<BusinessSegment, string> = {
  food: 'Pratos, Lanches, Bebidas', confectionery: 'Pipocas gourmet, Doces, Bolos',
  retail: 'Roupas, Acessórios, Presentes', printing3d: 'Chaveiros, Peças funcionais, Decoração',
  florist: 'Buquês, Arranjos, Plantas', rentals: 'Brinquedos, Equipamentos, Decoração',
  services: 'Instalação, Manutenção, Consultoria', personal: 'Avaliações, Consultorias, Treinos',
  fitness: 'Avaliações, Planos, Produtos', nutrition: 'Consultas, Retornos, Acompanhamento',
  beauty: 'Cortes, Escovas, Coloração, Unhas, Sobrancelhas',
  creator: 'Materiais digitais, Consultorias, Parcerias',
};

export function categoriesFromOffering(value: string): string[] {
  return [...new Set(value.split(/[,;\n]/).map(name => name.trim()).filter(Boolean))].slice(0, 12);
}

export function CatalogSetupFields({ segment, offering, categories, onChange }: {
  segment: BusinessSegment; offering: string; categories: string[];
  onChange: (offering: string, categories: string[]) => void;
}) {
  return <div className="stack-form full catalog-setup-fields">
    <label>O que você pretende vender?<textarea required maxLength={500} rows={2}
      value={offering} placeholder={`Ex.: ${catalogExamples[segment]}`}
      onChange={event => onChange(event.target.value, categoriesFromOffering(event.target.value))}/>
      <small>Separe os tipos de produto ou serviço por vírgula. Eles serão usados para preparar seu catálogo.</small></label>
    <label>Categorias iniciais<input required maxLength={1000} value={categories.join(', ')}
      onChange={event => onChange(offering, event.target.value.split(',').map(name => name.trimStart()))}
      onBlur={() => onChange(offering, categories.map(name => name.trim()).filter(Boolean))}/>
      <small>Confira os nomes antes de criar a loja. Depois você poderá editar, ocultar ou adicionar categorias no painel.</small></label>
  </div>;
}
