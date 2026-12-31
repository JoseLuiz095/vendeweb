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
  const example = catalogExamples[segment];
  const suggested = categoriesFromOffering(offering);
  const automatic = suggested.length === categories.length && suggested.every((name, i) => name === categories[i]);
  return <div className="stack-form full catalog-setup-fields">
    <label>O que você pretende vender?<textarea required maxLength={500} rows={2}
      value={offering} placeholder={`Ex.: ${catalogExamples[segment]}`}
      onChange={event => onChange(event.target.value, automatic ? categoriesFromOffering(event.target.value) : categories)}/>
      <small>Separe os tipos de produto ou serviço por vírgula. Eles serão usados para preparar seu catálogo.</small></label>
    {!offering.trim() && !categories.length && (
      <button type="button" className="secondary-button" onClick={() => onChange(example, categoriesFromOffering(example))}>
        Usar exemplos deste ramo
      </button>
    )}
    <label>Categorias iniciais<input required maxLength={1000} value={categories.join(', ')}
      onChange={event => onChange(offering, event.target.value.split(',').map(name => name.trimStart()))}
      onBlur={() => onChange(offering, categories.map(name => name.trim()).filter(Boolean))}/>
      <small>{automatic ? 'Confira as categorias sugeridas antes de criar a loja.' : 'Suas categorias manuais serão mantidas ao editar a descrição.'}</small></label>
    {!automatic && suggested.length > 0 && (
      <button type="button" className="secondary-button" onClick={() => onChange(offering, suggested)}>
        Substituir pelas sugestões da descrição
      </button>
    )}
  </div>;
}
