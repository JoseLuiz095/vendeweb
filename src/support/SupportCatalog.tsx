import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { cartItemIdFor, MAX_CART_ITEM_QUANTITY, useCart } from '../contexts/CartContext';
import { useStore } from '../contexts/StoreContext';
import { canAddWithoutOptions } from '../utils/cartAvailability';
import { currency } from '../utils/format';
import { storefrontPath } from '../utils/storefrontRoute';

export function SupportCatalog() {
  const { products, settings, storeBasePath } = useStore();
  const { items, addItem } = useCart();
  const { search } = useLocation();
  const [query, setQuery] = useState('');
  const [feedback, setFeedback] = useState('');
  const visible = products.filter(product => product.storeId === settings.id && product.active &&
    product.availabilityStatus === 'available' && product.stockStatus !== 'unavailable' &&
    product.name.toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR'))).slice(0, 8);

  return <section className="support-cart" aria-label="Produtos da loja">
    <h3>Produtos da loja</h3>
    <label htmlFor="support-catalog-search">Buscar pelo nome</label>
    <input id="support-catalog-search" type="search" value={query} onChange={event => setQuery(event.target.value)} />
    {visible.length === 0 && <p>Nenhum produto encontrado. Você pode pedir ajuda à loja.</p>}
    <ul>{visible.map(product => {
      const price = product.promotionalPrice ?? product.price;
      const direct = !product.trackStock && !product.madeToOrder && canAddWithoutOptions(product) &&
        !product.optionGroups.some(group => group.active) && !product.variations.length && !product.addons.length;
      const quantity = items.find(item => item.id === cartItemIdFor(product.id, []))?.quantity ?? 0;
      const point = new URLSearchParams(search).get('ponto');
      const path = storefrontPath(storeBasePath, `/produto/${encodeURIComponent(product.slug)}`);
      return <li key={product.id}><span>{product.name}<small>{currency.format(price)}</small></span>
        {direct ? <button type="button" className="secondary-button" aria-label={`Adicionar ${product.name}`}
          disabled={quantity >= MAX_CART_ITEM_QUANTITY} onClick={() => {
            addItem(product, 1);
            setFeedback(`${product.name} no carrinho · ${quantity + 1} unidade(s).`);
          }}>Adicionar{quantity > 0 ? ` · ${quantity}` : ''}</button> :
          <Link to={{pathname:path,search:point ? new URLSearchParams({ponto:point}).toString() : ''}}>Ver opções</Link>}
      </li>;
    })}</ul>
    <p role="status">{feedback}</p>
  </section>;
}
