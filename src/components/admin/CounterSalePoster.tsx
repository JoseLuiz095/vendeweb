import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import type { StoreSettings } from '../../types';
import type { CounterItem } from '../../services/counterSalesApi';
import { buildPixCopyPasteWithoutAmount, buildPixPayloadWithAmount } from '../../utils/pix';

const money = (n: number | string) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const loadImage = (src: string, cors = false) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image(); if (cors) image.crossOrigin = 'anonymous';
  image.onload = () => resolve(image); image.onerror = reject; image.src = src;
});
function text(c: CanvasRenderingContext2D, value: string, x: number, y: number, width: number, size: number) {
  c.font = `700 ${size}px Arial, sans-serif`;
  while (size > 22 && c.measureText(value).width > width) c.font = `700 ${--size}px Arial, sans-serif`;
  while (value.length > 1 && c.measureText(value).width > width) value = value.slice(0, -2) + '…';
  c.fillText(value, x, y);
}
export async function makeCounterSalePosters(settings: StoreSettings, name: string, items: CounterItem[], perProduct: boolean) {
  if (!settings.pixEnabled) throw new Error('Ative e configure o Pix da loja antes de gerar o material.');
  if (!items.length) throw new Error('Selecione pelo menos um produto para a impressão.');
  const payload = (amount: number) => buildPixPayloadWithAmount({ receiptMode: settings.pixReceiptMode, key: settings.pixKey, copyPaste: settings.pixCopyPaste, receiver: settings.pixReceiver, city: settings.city, amount });
  const general = perProduct ? '' : buildPixCopyPasteWithoutAmount(payload(1));
  const pages: string[] = [];
  let logo: HTMLImageElement | null = null;
  if (settings.logoUrl) { try { logo = await loadImage(settings.logoUrl, true); } catch { /* Nome da loja permanece no material. */ } }
  const pageSize = perProduct ? 5 : 9;
  for (let offset = 0; offset < items.length; offset += pageSize) {
    const canvas = document.createElement('canvas'); canvas.width = 1240; canvas.height = 1754;
    const c = canvas.getContext('2d'); if (!c) throw new Error('Seu navegador não conseguiu criar o material.');
    c.fillStyle = '#fff'; c.fillRect(0, 0, 1240, 1754);
    const primary = /^#[a-f0-9]{6}$/i.test(settings.visualTheme.primaryColor) ? settings.visualTheme.primaryColor : '#56382f';
    c.fillStyle = primary; c.fillRect(40, 40, 1160, 16); c.fillStyle = '#222';
    if (logo) c.drawImage(logo, 70, 85, 110, 110);
    text(c, settings.name, logo ? 210 : 70, 145, logo ? 950 : 1100, 58);
    text(c, name, 70, 225, 1100, 36);
    text(c, 'Pegue seu produto e pague aqui', 70, 310, 1100, 48);
    text(c, perProduct ? 'Pix com o valor de 1 unidade por produto.' : 'Some os produtos e informe o total no seu banco.', 70, 367, 1100, 30);
    const slice = items.slice(offset, offset + pageSize);
    for (const [index, item] of slice.entries()) {
      const y = 450 + index * (perProduct ? 210 : 75);
      c.fillStyle = '#222'; text(c, item.product_name, 75, y + 40, 810, 36);
      text(c, money(item.unit_price), perProduct ? 75 : 940, y + (perProduct ? 105 : 40), 260, 40);
      if (perProduct && Number(item.unit_price) > 0) {
        const qr = await QRCode.toDataURL(payload(Number(item.unit_price)), { width: 200, margin: 4, errorCorrectionLevel: 'M' });
        c.drawImage(await loadImage(qr), 955, y - 25, 205, 205);
      }
      c.strokeStyle = '#ddd'; c.beginPath(); c.moveTo(70, y + (perProduct ? 185 : 65)); c.lineTo(1170, y + (perProduct ? 185 : 65)); c.stroke();
    }
    if (!perProduct) {
      const qr = await QRCode.toDataURL(general, { width: 390, margin: 4, errorCorrectionLevel: 'M' });
      c.drawImage(await loadImage(qr), 425, 1180, 390, 390);
    }
    c.fillStyle = '#222';
    text(c, perProduct ? 'Mais de uma unidade? Confira o total antes de pagar.' : 'Confira o total e o recebedor no banco antes de confirmar.', 70, 1595, 1100, 29);
    text(c, settings.cashPaymentEnabled ? 'Dinheiro: deixe o valor exato no local indicado pela loja.' : 'Pagamento direto por Pix, sem abrir pedido.', 70, 1645, 1100, 28);
    text(c, `Preços deste período · Página ${pages.length + 1} · ${new Date().toLocaleDateString('pt-BR')}`, 70, 1700, 1100, 24);
    pages.push(canvas.toDataURL('image/png'));
  }
  return { pages, logoMissing: Boolean(settings.logoUrl && !logo) };
}

export default function CounterSalePoster({ settings, name, items }: { settings: StoreSettings; name: string; items: CounterItem[] }) {
  const [selected, setSelected] = useState(() => items.map(i => i.product_id));
  const [mode, setMode] = useState('general');
  const [pages, setPages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [logoMissing, setLogoMissing] = useState(false);
  useEffect(() => { setPages([]); }, [selected, mode, settings, items]);
  const generate = async () => {
    setBusy(true); setError(''); setPages([]);
    try { const result = await makeCounterSalePosters(settings, name, items.filter(i => selected.includes(i.product_id)), mode === 'product'); setPages(result.pages); setLogoMissing(result.logoMissing); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível gerar a arte.'); }
    finally { setBusy(false); }
  };
  const print = () => {
    const win = window.open('', '_blank');
    if (!win) { setError('Permita abrir uma janela para imprimir ou salvar em PDF.'); return; }
    win.document.title = 'Venda presencial — tabela e Pix';
    const style = win.document.createElement('style');
    style.textContent = '@page{size:A4 portrait;margin:0}body{margin:0}img{display:block;width:210mm;height:297mm;break-after:page}img:last-child{break-after:auto}';
    win.document.head.appendChild(style);
    let loaded = 0;
    for (const page of pages) {
      const img = win.document.createElement('img'); img.alt = `Tabela de ${settings.name}`;
      img.onload = () => { if (++loaded === pages.length) { win.focus(); win.print(); } }; img.src = page; win.document.body.appendChild(img);
    }
  };
  return <section className="admin-card counter-poster" aria-labelledby="counter-poster-title">
    <h2 id="counter-poster-title">Material para o ponto</h2>
    <p>Escolha o que vai aparecer. Desmarcar aqui não inativa nem exclui o produto da loja. Os preços são os registrados na abertura deste período.</p>
    <fieldset disabled={busy}><legend>Produtos na impressão</legend>{items.map(item => <label className="counter-check" key={item.product_id}><input type="checkbox" checked={selected.includes(item.product_id)} onChange={e => setSelected(current => e.target.checked ? [...current, item.product_id] : current.filter(id => id !== item.product_id))}/><span>{item.product_name} · {money(item.unit_price)}</span></label>)}
    {!items.length && <p>Nenhum produto ativo deste período para imprimir.</p>}
    <label>Tipo de QR Code<select value={mode} onChange={e => setMode(e.target.value)}><option value="general">Tabela de preços + Pix para informar o total</option><option value="product">QR Code com valor unitário por produto</option></select></label></fieldset>
    <button type="button" className="primary-button" disabled={busy || !selected.length} onClick={() => void generate()}>{busy ? 'Preparando material…' : 'Gerar material'}</button>
    {error && <p role="alert">{error}</p>}{logoMissing && <p role="status">A logo não pôde ser incluída. O nome da loja aparece na arte.</p>}
    {!!pages.length && <><p>Confira os preços e teste o Pix no aplicativo do banco, incluindo o recebedor, antes de distribuir.</p><div className="counter-actions"><button type="button" className="primary-button" onClick={print}>Imprimir / salvar PDF</button>{pages.map((page, index) => <a key={index} className="secondary-button" href={page} download={`venda-presencial-${index + 1}.png`}>Baixar imagem {index + 1}</a>)}</div><div className="counter-poster-pages">{pages.map((page, index) => <img key={index} src={page} alt={`Prévia da tabela de preços e Pix, página ${index + 1}`}/>)}</div></>}
  </section>;
}
