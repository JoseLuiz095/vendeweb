import { ArrowLeft, ArrowRight, CalendarDays, Gift, PartyPopper, Search, Sparkles, Package, ClipboardList } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Product } from '../../types';
import { normalizeText } from '../../utils/text';
import './event-budget.css';

export function EventBudgetCTA({ count, search }: { count:number; search:string }) {
  return <section id="orcar-evento" className="event-budget-entry" aria-label="Orçamento para eventos">
    <Link className="event-budget-entry__button" to={{search:`?${search}`}}>
      <PartyPopper size={23} aria-hidden="true"/>
      <span><strong>Faça seu orçamento para seu evento</strong><small>{count} {count===1?'produto':'produtos'} para eventos</small></span>
      <ArrowRight size={21} aria-hidden="true"/>
    </Link>
  </section>;
}

type Props={storeName:string; products:Product[]; returnSearch:string; pointSelection:ReactNode; renderProduct:(product:Product)=>ReactNode};

export function EventBudgetPage({storeName,products,returnSearch,pointSelection,renderProduct}:Props){
  const [query,setQuery]=useState('');
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    window.scrollTo({top:0,left:0,behavior:'auto'});
    heading.current?.focus({preventScroll:true});
  },[]);
  const term=normalizeText(query);
  const visible=products.filter(product=>!term||normalizeText(`${product.name} ${product.description}`).includes(term));
  return <div className="container event-budget-page">
    <nav className="event-budget-nav" aria-label="Voltar ao catálogo"><Link to={{search:returnSearch?`?${returnSearch}`:''}}><ArrowLeft size={18} aria-hidden="true"/> Voltar ao catálogo</Link><span>{storeName}</span></nav>
    <header className="event-budget-hero">
      <div className="event-budget-hero__art" aria-hidden="true"><Sparkles size={30}/><PartyPopper size={74}/><Gift size={35}/></div>
      <div className="event-budget-hero__copy">
        <span className="event-budget-eyebrow"><PartyPopper size={15} aria-hidden="true"/> Momentos especiais</span>
        <h1 ref={heading} tabIndex={-1}>Seu evento merece algo especial!</h1>
        <p>Monte seu orçamento com os produtos de {storeName}. Personalize a quantidade, confira o valor e escolha a data para sua comemoração.</p>
        <div className="event-budget-occasions"><span>🎂 Aniversários</span><span>💍 Casamentos</span><span>🎉 Confraternizações</span></div>
      </div>
    </header>
    <section className="event-budget-steps" aria-label="Como fazer seu orçamento">
      <div><span className="event-budget-step-icon"><Package size={21}/></span><span><strong>1. Escolha o produto</strong><small>Explore as opções para eventos.</small></span></div>
      <div><span className="event-budget-step-icon"><ClipboardList size={21}/></span><span><strong>2. Monte o orçamento</strong><small>Defina o peso e a quantidade.</small></span></div>
      <div><span className="event-budget-step-icon"><CalendarDays size={21}/></span><span><strong>3. Agende seu pedido</strong><small>Confira o valor e escolha a data.</small></span></div>
    </section>
    {pointSelection}
    <section id="cardapio" className="event-budget-products" aria-labelledby="event-budget-products-title">
      <div className="event-budget-section-heading"><div><span className="event-budget-eyebrow">Feito para celebrar</span><h2 id="event-budget-products-title">Escolha os produtos do seu evento</h2><p>Toque em montar orçamento para personalizar cada produto.</p></div><span className="event-budget-count">{products.length} {products.length===1?'produto':'produtos'}</span></div>
      {products.length>4&&<label className="store-search event-budget-search"><Search size={20} aria-hidden="true"/><input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Buscar produto para o evento" aria-label="Buscar produto para o evento"/></label>}
      {visible.length?<div className="product-grid food-product-grid event-budget-grid">{visible.map(renderProduct)}</div>:<div className="empty-state" role="status"><PartyPopper size={30}/><h3>{products.length?'Nenhum produto encontrado':'Nenhum produto para eventos no momento'}</h3><p>{products.length?'Tente outro termo de busca.':'Volte ao catálogo para explorar as opções da loja.'}</p></div>}
    </section>
    <div className="event-budget-note"><CalendarDays size={23} aria-hidden="true"/><div><strong>Planeje com antecedência</strong><p>Os produtos para eventos têm prazos e quantidades mínimas próprios. Confira essas informações ao montar seu orçamento. O pedido só é registrado ao finalizar.</p></div></div>
  </div>;
}
