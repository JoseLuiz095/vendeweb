import { useState } from 'react';
import { AlertTriangle, Ban, CheckCircle2, ExternalLink, Search } from 'lucide-react';
import {
  MAKERWORLD_DISCOVERY_CATEGORIES,
  buildCommercialRepositoriesUrls,
  buildMakerWorldSearchUrl,
} from './licenseCompliance';

export default function MakerWorldExplorer({
  initialKeyword = '',
}: {
  initialKeyword?: string;
}) {
  const [keyword, setKeyword] = useState(initialKeyword);
  const makerUrl = buildMakerWorldSearchUrl(keyword);
  const repos = buildCommercialRepositoriesUrls(keyword);

  return (
    <section className="p3-explorer" aria-label="Galeria guiada e semáforo de licenças">
      <div className="p3-explorer-search">
        <label>
          O que você quer procurar no MakerWorld?
          <div className="p3-explorer-input-row">
            <span className="p3-search">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                value={keyword}
                placeholder="Ex.: organizador, vaso, chaveiro, luminária..."
                onChange={(e) => setKeyword(e.target.value)}
              />
            </span>
            <a className="primary-button" href={makerUrl} target="_blank" rel="noreferrer">
              <ExternalLink size={16} aria-hidden="true" /> Pesquisar no MakerWorld
            </a>
          </div>
        </label>

        <div className="p3-preset-chips" role="group" aria-label="Nichos populares para impressão 3D">
          {MAKERWORLD_DISCOVERY_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className="p3-preset-chip"
              aria-pressed={keyword.trim().toLowerCase() === cat.query.toLowerCase()}
              onClick={() => setKeyword(cat.query)}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <p className="p3-explorer-alt-links">
          Outras bibliotecas de referência:{' '}
          <a href={repos.printablesCommercial} target="_blank" rel="noreferrer">
            Printables (filtro comercial) <ExternalLink size={13} aria-hidden="true" />
          </a>{' '}
          ·{' '}
          <a href={repos.thingiverse} target="_blank" rel="noreferrer">
            Thingiverse <ExternalLink size={13} aria-hidden="true" />
          </a>
          <small>O vínculo auditado no catálogo VendeWeb rastreia modelos com link oficial makerworld.com.</small>
        </p>
      </div>

      <div className="p3-license-traffic" aria-label="Guia rápido de direitos autorais">
        <article className="p3-traffic-card is-safe">
          <header>
            <CheckCircle2 size={17} aria-hidden="true" />
            <strong>Verde · Pode vender</strong>
          </header>
          <p>
            <code>CC0</code>, <code>CC BY</code>, <code>CC BY-SA</code>, <code>CC BY-ND</code>. Dê crédito ao criador e use{' '}
            <strong>apenas fotos reais suas</strong>.
          </p>
        </article>
        <article className="p3-traffic-card is-warn">
          <header>
            <AlertTriangle size={17} aria-hidden="true" />
            <strong>Amarelo · Assinatura ativa</strong>
          </header>
          <p>
            <code>Standard Digital File License</code> ou <code>Exclusive</code>. Só venda com Commercial License Membership / Patreon / Thangs ativo.
          </p>
        </article>
        <article className="p3-traffic-card is-blocked">
          <header>
            <Ban size={17} aria-hidden="true" />
            <strong>Vermelho · Proibido vender</strong>
          </header>
          <p>
            Qualquer licença com <code>NC</code> (Não Comercial). Trocar nome, cor ou foto <strong>não</strong> evita processo ou multa.
          </p>
        </article>
      </div>
    </section>
  );
}
