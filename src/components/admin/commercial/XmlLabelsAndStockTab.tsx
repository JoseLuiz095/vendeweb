import { AlertTriangle, Barcode, FileCode2, PackageCheck, Printer, RotateCcw, Save } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../../../contexts/StoreContext';
import { useToast } from '../../../contexts/ToastContext';
import { loadCommercialSuite, syncCommercialSuiteFromServer, updateCommercialSuite } from '../../../services/commercialSuiteStore';
import { currency } from '../../../utils/format';
import { createId } from '../../../utils/id';
import { calculateConvertedUnitCost, parseNfeXml, type NfeParsedDocument } from '../../../utils/nfeXmlParser';
import { openBarcodeLabelsPrintWindow, type BarcodeLabelItem } from '../../../utils/thermalPrintHtml';

export default function XmlLabelsAndStockTab() {
  const { settings, products, orders, updateProductStock } = useStore();
  const { showToast } = useToast();
  const [suite, setSuite] = useState(() => loadCommercialSuite(settings.id));
  useEffect(() => {
    void syncCommercialSuiteFromServer(settings.id).then(setSuite);
  }, [settings.id]);

  // Metadados SKU/EAN/Prateleira/Aplicação
  const [metaProductId, setMetaProductId] = useState('');
  const [sku, setSku] = useState('');
  const [ean, setEan] = useState('');
  const [location, setLocation] = useState('');
  const [application, setApplication] = useState('');

  // Etiquetas
  const [labelCols, setLabelCols] = useState<1 | 2 | 3>(2);
  const [labelQuantities, setLabelQuantities] = useState<Record<string, number>>({});

  // XML NF-e
  const [parsedNfe, setParsedNfe] = useState<NfeParsedDocument | null>(null);
  const [itemLinks, setItemLinks] = useState<Record<number, string>>({});
  const [boxFactors, setBoxFactors] = useState<Record<number, number>>({});
  const [xmlBusy, setXmlBusy] = useState(false);

  // Estoque Parado
  const [staleDays, setStaleDays] = useState(30);

  const storeProducts = useMemo(() => products.filter((p) => p.storeId === settings.id), [products, settings.id]);

  const selectMetaProduct = (id: string) => {
    setMetaProductId(id);
    const meta = suite.productMeta[id];
    setSku(meta?.sku || '');
    setEan(meta?.ean || '');
    setLocation(meta?.location || '');
    setApplication(meta?.application || '');
  };

  const saveMeta = () => {
    if (!metaProductId) return;
    const updated = updateCommercialSuite(settings.id, (cur) => ({
      ...cur,
      productMeta: {
        ...cur.productMeta,
        [metaProductId]: {
          productId: metaProductId,
          sku: sku.trim() || undefined,
          ean: ean.trim() || undefined,
          location: location.trim() || undefined,
          application: application.trim() || undefined,
        },
      },
    }));
    setSuite(updated);
    showToast('Dados de SKU, prateleira e aplicação salvos!', 'success');
  };

  const handleXmlUpload = async (file?: File) => {
    if (!file) return;
    try {
      const text = await file.text();
      const doc = parseNfeXml(text);
      const duplicate = suite.nfeHistory.some((h) => !h.undone && h.chaveAcesso && h.chaveAcesso === doc.chaveAcesso);
      if (duplicate) {
        showToast('Esta NF-e já foi lançada no estoque anteriormente!', 'error');
        return;
      }
      setParsedNfe(doc);
      const initialLinks: Record<number, string> = {};
      doc.items.forEach((item) => {
        const key = `${doc.fornecedorCnpj}:${item.cProd}`;
        if (suite.nfeSupplierLinks[key]) {
          initialLinks[item.nItem] = suite.nfeSupplierLinks[key];
        } else {
          const byEan = item.cEAN ? storeProducts.find((p) => suite.productMeta[p.id]?.ean === item.cEAN || p.internalCode === item.cEAN) : undefined;
          if (byEan) initialLinks[item.nItem] = byEan.id;
        }
      });
      setItemLinks(initialLinks);
      setBoxFactors({});
      showToast(`XML lido: NF ${doc.numero} (${doc.items.length} itens). Confira os vínculos.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao ler XML.', 'error');
    }
  };

  const commitXmlEntry = async () => {
    if (!parsedNfe || xmlBusy) return;
    setXmlBusy(true);
    const invoiceKey = (parsedNfe.chaveAcesso || `${parsedNfe.fornecedorCnpj}-${parsedNfe.numero}`).trim();
    const existingCompleted = suite.nfeHistory.find((h) => !h.undone && !h.partial && h.chaveAcesso === invoiceKey);
    if (existingCompleted) {
      showToast(`A NF ${parsedNfe.numero} já foi lançada no estoque anteriormente.`, 'error');
      setXmlBusy(false);
      return;
    }

    const existingPartial = suite.nfeHistory.find((h) => !h.undone && h.partial && h.chaveAcesso === invoiceKey);
    const entryId = existingPartial?.id || createId();
    const appliedItems = [...(existingPartial?.items || [])];
    const alreadyDoneNItems = new Set(appliedItems.map((it) => it.nItem).filter((n): n is number => typeof n === 'number'));
    const newLinks: Record<string, string> = { ...suite.nfeSupplierLinks };

    const persistHistory = (partial: boolean) => {
      if (!appliedItems.length) return;
      const entry = {
        id: entryId,
        chaveAcesso: invoiceKey,
        numero: parsedNfe.numero,
        fornecedorNome: parsedNfe.fornecedorNome,
        fornecedorCnpj: parsedNfe.fornecedorCnpj,
        importedAt: new Date().toISOString(),
        partial,
        items: appliedItems,
      };
      const updated = updateCommercialSuite(settings.id, (cur) => {
        const has = cur.nfeHistory.some((h) => h.id === entryId);
        return {
          ...cur,
          nfeSupplierLinks: newLinks,
          nfeHistory: has ? cur.nfeHistory.map((h) => (h.id === entryId ? entry : h)) : [entry, ...cur.nfeHistory],
        };
      });
      setSuite(updated);
    };

    try {
      for (const item of parsedNfe.items) {
        const targetProductId = itemLinks[item.nItem];
        if (!targetProductId || alreadyDoneNItems.has(item.nItem)) continue;
        const product = storeProducts.find((p) => p.id === targetProductId);
        if (!product) continue;

        const factor = boxFactors[item.nItem] || 1;
        const { finalUnits, unitCost } = calculateConvertedUnitCost(item.effectiveTotalCost, item.qCom, factor);
        const roundedUnits = Math.max(1, Math.round(finalUnits));

        if (product.trackStock) {
          await updateProductStock(product.id, {
            mode: 'add',
            quantity: roundedUnits,
            reason: `Entrada NF-e ${parsedNfe.numero} (${parsedNfe.fornecedorNome})`,
            idempotencyKey: `nfe-add:${settings.id}:${invoiceKey}:${item.nItem}:${product.id}`,
          });
        }

        newLinks[`${parsedNfe.fornecedorCnpj}:${item.cProd}`] = product.id;
        appliedItems.push({ nItem: item.nItem, productId: product.id, productName: product.name, addedUnits: roundedUnits, unitCost });
        alreadyDoneNItems.add(item.nItem);
      }

      if (!appliedItems.length) {
        showToast('Vincule pelo menos 1 item da nota a um produto do catálogo.', 'error');
        setXmlBusy(false);
        return;
      }

      persistHistory(false);
      setParsedNfe(null);
      showToast(`Entrada de ${appliedItems.length} item(ns) confirmada no estoque!`, 'success');
    } catch (err) {
      persistHistory(true);
      showToast(
        err instanceof Error
          ? `Falha parcial ao gravar NF-e (${err.message}). Os itens já processados foram salvos; tente novamente para concluir o restante.`
          : 'Falha parcial ao gravar entrada da NF-e. Tente novamente para concluir os itens restantes.',
        'error',
      );
    } finally {
      setXmlBusy(false);
    }
  };

  const undoXmlEntry = async (entryId: string) => {
    const entry = suite.nfeHistory.find((h) => h.id === entryId);
    if (!entry || entry.undone) return;

    const updatedItems = entry.items.map((item) => ({ ...item }));
    const failedItems: string[] = [];

    for (let idx = 0; idx < updatedItems.length; idx += 1) {
      const item = updatedItems[idx];
      if (item.reversed) continue;
      const prod = storeProducts.find((p) => p.id === item.productId);
      if (prod?.trackStock) {
        try {
          await updateProductStock(prod.id, {
            mode: 'remove',
            quantity: item.addedUnits,
            reason: `Estorno NF-e ${entry.numero}`,
            idempotencyKey: `nfe-undo:${settings.id}:${entry.id}:${idx}:${item.productId}`,
          });
          updatedItems[idx] = { ...item, reversed: true };
        } catch {
          failedItems.push(item.productName);
        }
      } else {
        updatedItems[idx] = { ...item, reversed: true };
      }
    }

    const allDone = failedItems.length === 0;
    const updated = updateCommercialSuite(settings.id, (cur) => ({
      ...cur,
      nfeHistory: cur.nfeHistory.map((h) =>
        h.id === entryId ? { ...h, items: updatedItems, undone: allDone, partial: !allDone } : h,
      ),
    }));
    setSuite(updated);
    if (allDone) {
      showToast(`Entrada da NF ${entry.numero} estornada.`, 'info');
    } else {
      showToast(`Estorno parcial na NF ${entry.numero}. Não foi possível estornar: ${failedItems.join(', ')}.`, 'error');
    }
  };

  const printSelectedLabels = () => {
    const list: BarcodeLabelItem[] = [];
    for (const p of storeProducts) {
      const qty = labelQuantities[p.id] || 0;
      if (qty <= 0) continue;
      const meta = suite.productMeta[p.id];
      list.push({
        storeName: settings.name,
        productName: p.name,
        locationLabel: meta?.location,
        code: meta?.ean || meta?.sku || p.internalCode || p.id.slice(0, 8).toUpperCase(),
        price: p.promotionalPrice ?? p.price,
        quantity: qty,
      });
    }
    if (!list.length) {
      showToast('Informe a quantidade de etiquetas em pelo menos 1 produto.', 'error');
      return;
    }
    openBarcodeLabelsPrintWindow(list, labelCols);
  };

  const staleProducts = useMemo(() => {
    const cutoff = Date.now() - staleDays * 86_400_000;
    const lastSaleByProduct = new Map<string, number>();
    for (const o of orders) {
      if (o.status === 'cancelled') continue;
      const t = new Date(o.createdAt).getTime();
      for (const item of o.items || []) {
        if (!item.productId) continue;
        const prev = lastSaleByProduct.get(item.productId) || 0;
        if (t > prev) lastSaleByProduct.set(item.productId, t);
      }
    }
    return storeProducts
      .filter((p) => p.active && p.trackStock && (p.stockQuantity || 0) > 0)
      .filter((p) => {
        const last = lastSaleByProduct.get(p.id) || 0;
        return last < cutoff;
      })
      .map((p) => ({
        product: p,
        qty: p.stockQuantity || 0,
        immobilized: (p.stockQuantity || 0) * (p.promotionalPrice ?? p.price),
      }));
  }, [storeProducts, orders, staleDays]);

  return (
    <div className="ops-stack">
      <section className="admin-card">
        <div className="admin-card__header">
          <div>
            <span className="eyebrow">AUTO/MOTO PEÇAS &amp; VAREJO</span>
            <h2>SKU, EAN, Prateleira e Aplicação</h2>
          </div>
          <PackageCheck size={20} />
        </div>
        <div className="form-grid">
          <label className="full">
            Produto do catálogo
            <select value={metaProductId} onChange={(e) => selectMetaProduct(e.target.value)}>
              <option value="">Selecione um produto...</option>
              {storeProducts.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <label>SKU / Cód. Fabricante<input value={sku} onChange={(e) => setSku(e.target.value)} placeholder="Ex.: NGK-CR8E" /></label>
          <label>EAN / Código de Barras<input value={ean} onChange={(e) => setEan(e.target.value)} placeholder="Ex.: 7891234567890" /></label>
          <label>Localização Física<input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Ex.: Prateleira 3, Gaveta B" /></label>
          <label>Aplicação / Compatibilidade<input value={application} onChange={(e) => setApplication(e.target.value)} placeholder="Ex.: Gol G6, CG 160 Titan" /></label>
        </div>
        <button type="button" className="primary-button" style={{ marginTop: 10 }} disabled={!metaProductId} onClick={saveMeta}>
          <Save size={16} />Salvar metadados da peça/produto
        </button>
      </section>

      <section className="admin-card">
        <div className="admin-card__header">
          <div>
            <span className="eyebrow">ENTRADA AUTOMÁTICA</span>
            <h2>Importar XML de NF-e de Compra</h2>
            <p>Rateia frete, desconto, IPI e ICMS-ST automaticamente e memoriza o vínculo fornecedor → produto.</p>
          </div>
          <FileCode2 size={20} />
        </div>
        <input type="file" accept=".xml,text/xml" onChange={(e) => void handleXmlUpload(e.target.files?.[0])} />

        {parsedNfe && (
          <div style={{ marginTop: 12 }}>
            <p><strong>NF {parsedNfe.numero}</strong> · {parsedNfe.fornecedorNome} (CNPJ: {parsedNfe.fornecedorCnpj}) · Total NF: {currency.format(parsedNfe.totals.vNF)}</p>
            <div className="ops-stack">
              {parsedNfe.items.map((item) => {
                const factor = boxFactors[item.nItem] || 1;
                const conv = calculateConvertedUnitCost(item.effectiveTotalCost, item.qCom, factor);
                return (
                  <article key={item.nItem} className="admin-card" style={{ margin: 0 }}>
                    <strong>{item.xProd}</strong> <small>(Cód: {item.cProd} · Qtd NF: {item.qCom} {item.uCom} · Custo efetivo: {currency.format(conv.unitCost)}/un)</small>
                    <div className="form-grid" style={{ marginTop: 6 }}>
                      <label>
                        Vincular ao produto
                        <select value={itemLinks[item.nItem] || ''} onChange={(e) => setItemLinks((c) => ({ ...c, [item.nItem]: e.target.value }))}>
                          <option value="">Ignorar este item</option>
                          {storeProducts.map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Unidades por caixa (fator)
                        <input type="number" min={1} value={factor} onChange={(e) => setBoxFactors((c) => ({ ...c, [item.nItem]: Math.max(1, Number(e.target.value) || 1) }))} />
                      </label>
                    </div>
                  </article>
                );
              })}
            </div>
            <button type="button" className="primary-button" style={{ marginTop: 10 }} disabled={xmlBusy} onClick={() => void commitXmlEntry()}>
              {xmlBusy ? 'Gravando...' : 'Confirmar entrada no estoque'}
            </button>
          </div>
        )}

        {suite.nfeHistory.length > 0 && (
          <div className="ops-stack" style={{ marginTop: 12 }}>
            <h3>Notas lançadas</h3>
            {suite.nfeHistory.slice(0, 5).map((h) => (
              <div key={h.id} className="ops-alert-row">
                <span>NF {h.numero} · {h.fornecedorNome} · {h.items.length} item(ns) {h.undone ? '(Estornada)' : h.partial ? '(Parcial — retomar)' : ''}</span>
                {!h.undone && (
                  <button type="button" className="secondary-button compact-button" onClick={() => void undoXmlEntry(h.id)}>
                    <RotateCcw size={14} />{h.partial ? 'Retomar estorno' : 'Desfazer entrada'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="admin-card">
        <div className="admin-card__header">
          <div>
            <h2>Etiquetas de Código de Barras (Code 128)</h2>
            <p>Compatível com Elgin L42 Pro, térmicas de etiqueta e folha A4.</p>
          </div>
          <Barcode size={20} />
        </div>
        <div className="ops-toolbar">
          <label>
            Colunas:
            <select value={labelCols} onChange={(e) => setLabelCols(Number(e.target.value) as 1 | 2 | 3)}>
              <option value={1}>1 coluna (térmica)</option>
              <option value={2}>2 colunas</option>
              <option value={3}>3 colunas</option>
            </select>
          </label>
          <button type="button" className="primary-button" onClick={printSelectedLabels}>
            <Printer size={16} />Imprimir etiquetas selecionadas
          </button>
        </div>
        <div className="ops-stack" style={{ maxHeight: 240, overflowY: 'auto' }}>
          {storeProducts.slice(0, 40).map((p) => (
            <div key={p.id} className="ops-alert-row">
              <span>{p.name} · {currency.format(p.promotionalPrice ?? p.price)}</span>
              <input
                type="number"
                min={0}
                max={200}
                placeholder="Qtd"
                style={{ width: 70 }}
                value={labelQuantities[p.id] || ''}
                onChange={(e) => setLabelQuantities((c) => ({ ...c, [p.id]: Math.max(0, Number(e.target.value) || 0) }))}
              />
            </div>
          ))}
        </div>
      </section>

      <section className="admin-card">
        <div className="admin-card__header">
          <div>
            <h2>Estoque Parado e Capital Imobilizado</h2>
            <p>Itens com saldo em estoque sem nenhuma saída nos últimos {staleDays} dias.</p>
          </div>
          <AlertTriangle size={20} />
        </div>
        <div className="ops-toolbar">
          {[30, 60, 90].map((d) => (
            <button key={d} type="button" className={staleDays === d ? 'primary-button compact-button' : 'secondary-button compact-button'} onClick={() => setStaleDays(d)}>
              {d} dias
            </button>
          ))}
        </div>
        <p><strong>Capital imobilizado: {currency.format(staleProducts.reduce((s, x) => s + x.immobilized, 0))}</strong> ({staleProducts.length} produtos)</p>
        {staleProducts.slice(0, 15).map((item) => (
          <div key={item.product.id} className="ops-alert-row">
            <span>{item.product.name} · {item.qty} un.</span>
            <strong>{currency.format(item.immobilized)}</strong>
          </div>
        ))}
      </section>
    </div>
  );
}
