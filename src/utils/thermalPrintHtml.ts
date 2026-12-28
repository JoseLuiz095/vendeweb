import { buildCode128Svg } from './barcodeSvg';

export type ThermalWidth = '80mm' | '58mm';

const esc = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const money = (value: number): string =>
  Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function openThermalPrintWindow(title: string, bodyHtml: string, width: ThermalWidth = '80mm'): boolean {
  if (typeof window === 'undefined') return false;
  const win = window.open('', '_blank', 'width=420,height=720');
  if (!win) return false;
  const maxWidth = width === '58mm' ? '54mm' : '74mm';
  win.document.open();
  win.document.write(`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>${esc(title)}</title>
  <style>
    @page { size: ${width} auto; margin: 2mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Courier New', Courier, monospace;
      font-size: ${width === '58mm' ? '11px' : '12px'};
      line-height: 1.35;
      color: #000;
      width: ${maxWidth};
      margin: 0 auto;
      padding: 4px 2px 14px;
    }
    h1, h2, h3, p { margin: 0 0 4px; }
    .center { text-align: center; }
    .right { text-align: right; }
    .bold { font-weight: 700; }
    .hr { border-top: 1px dashed #000; margin: 6px 0; }
    .row { display: flex; justify-content: space-between; gap: 6px; }
    .item { margin-bottom: 4px; }
    .small { font-size: 10px; }
    .qr { display: block; margin: 6px auto; width: 140px; height: 140px; }
    .cut { margin-top: 12px; border-top: 1px dashed #000; padding-top: 4px; text-align: center; font-size: 10px; }
    @media print { .no-print { display: none !important; } }
  </style>
</head>
<body>
  <div class="no-print" style="margin-bottom:8px;text-align:center;">
    <button type="button" id="vw-print-btn" style="padding:6px 12px;font-weight:700;cursor:pointer;">Imprimir (${width})</button>
  </div>
  ${bodyHtml}
</body>
</html>`);
  win.document.close();
  const printBtn = win.document.getElementById('vw-print-btn');
  printBtn?.addEventListener('click', () => {
    win.focus();
    win.print();
  });
  window.setTimeout(() => {
    try {
      win.focus();
      win.print();
    } catch {
      /* impressão manual pelo botão */
    }
  }, 250);
  return true;
}

export type ThermalOrderReceiptInput = {
  storeName: string;
  storePhone?: string;
  storeAddress?: string;
  orderNumber: number | string;
  createdAt?: string;
  customerName: string;
  customerPhone?: string;
  fulfillmentLabel: string;
  addressText?: string;
  paymentLabel: string;
  paymentStatusLabel?: string;
  items: Array<{ name: string; quantity: number; unitPrice: number; total: number; details?: string }>;
  subtotal: number;
  deliveryFee?: number;
  discount?: number;
  total: number;
  notes?: string;
  pixQrDataUrl?: string;
  width?: ThermalWidth;
};

export function buildOrderThermalHtml(input: ThermalOrderReceiptInput): string {
  const itemsHtml = input.items
    .map(
      (item) => `<div class="item">
        <div class="row"><span>${item.quantity}x ${esc(item.name)}</span><span>${money(item.total)}</span></div>
        ${item.details ? `<div class="small">  ${esc(item.details)}</div>` : ''}
      </div>`,
    )
    .join('');

  return `
    <div class="center bold">${esc(input.storeName)}</div>
    ${input.storePhone ? `<div class="center small">WhatsApp: ${esc(input.storePhone)}</div>` : ''}
    ${input.storeAddress ? `<div class="center small">${esc(input.storeAddress)}</div>` : ''}
    <div class="hr"></div>
    <div class="center bold">PEDIDO #${esc(input.orderNumber)}</div>
    ${input.createdAt ? `<div class="center small">${esc(input.createdAt)}</div>` : ''}
    <div class="hr"></div>
    <div><strong>Cliente:</strong> ${esc(input.customerName)}</div>
    ${input.customerPhone ? `<div><strong>Tel:</strong> ${esc(input.customerPhone)}</div>` : ''}
    <div><strong>Tipo:</strong> ${esc(input.fulfillmentLabel)}</div>
    ${input.addressText ? `<div class="small"><strong>End:</strong> ${esc(input.addressText)}</div>` : ''}
    <div class="hr"></div>
    ${itemsHtml}
    <div class="hr"></div>
    <div class="row"><span>Subtotal</span><span>${money(input.subtotal)}</span></div>
    ${input.deliveryFee ? `<div class="row"><span>Entrega</span><span>${money(input.deliveryFee)}</span></div>` : ''}
    ${input.discount ? `<div class="row"><span>Desconto</span><span>-${money(input.discount)}</span></div>` : ''}
    <div class="row bold"><span>TOTAL</span><span>${money(input.total)}</span></div>
    <div class="hr"></div>
    <div><strong>Pagamento:</strong> ${esc(input.paymentLabel)} ${input.paymentStatusLabel ? `(${esc(input.paymentStatusLabel)})` : ''}</div>
    ${input.notes ? `<div class="hr"></div><div class="small"><strong>Obs:</strong> ${esc(input.notes)}</div>` : ''}
    ${input.pixQrDataUrl ? `<div class="hr"></div><div class="center small bold">PAGUE COM PIX</div><img class="qr" src="${input.pixQrDataUrl}" alt="QR Code PIX"/>` : ''}
    <div class="cut">Documento sem valor fiscal · VendeWeb</div>
  `;
}

export type ThermalServiceOrderInput = {
  storeName: string;
  storePhone?: string;
  osNumber: string;
  createdAt: string;
  statusLabel: string;
  customerName: string;
  customerPhone?: string;
  equipment: string;
  imeiOrSerial?: string;
  defect: string;
  diagnosis?: string;
  items: Array<{ name: string; quantity: number; total: number }>;
  laborCost: number;
  discount: number;
  total: number;
  warrantyDays: number;
  pixQrDataUrl?: string;
};

export function buildServiceOrderThermalHtml(input: ThermalServiceOrderInput): string {
  return `
    <div class="center bold">${esc(input.storeName)}</div>
    ${input.storePhone ? `<div class="center small">WhatsApp: ${esc(input.storePhone)}</div>` : ''}
    <div class="hr"></div>
    <div class="center bold">ORDEM DE SERVIÇO #${esc(input.osNumber)}</div>
    <div class="center small">${esc(input.createdAt)} · ${esc(input.statusLabel)}</div>
    <div class="hr"></div>
    <div><strong>Cliente:</strong> ${esc(input.customerName)}</div>
    ${input.customerPhone ? `<div><strong>Tel:</strong> ${esc(input.customerPhone)}</div>` : ''}
    <div><strong>Equipamento:</strong> ${esc(input.equipment)}</div>
    ${input.imeiOrSerial ? `<div><strong>IMEI/Série:</strong> ${esc(input.imeiOrSerial)}</div>` : ''}
    <div class="hr"></div>
    <div class="small"><strong>Defeito:</strong> ${esc(input.defect)}</div>
    ${input.diagnosis ? `<div class="small"><strong>Laudo:</strong> ${esc(input.diagnosis)}</div>` : ''}
    ${input.items.length ? `<div class="hr"></div>${input.items.map((i) => `<div class="row"><span>${i.quantity}x ${esc(i.name)}</span><span>${money(i.total)}</span></div>`).join('')}` : ''}
    <div class="hr"></div>
    <div class="row"><span>Mão de obra</span><span>${money(input.laborCost)}</span></div>
    ${input.discount ? `<div class="row"><span>Desconto</span><span>-${money(input.discount)}</span></div>` : ''}
    <div class="row bold"><span>TOTAL</span><span>${money(input.total)}</span></div>
    <div class="small"><strong>Garantia:</strong> ${input.warrantyDays} dia(s) após a entrega.</div>
    ${input.pixQrDataUrl ? `<div class="hr"></div><div class="center small bold">PIX PARA PAGAMENTO</div><img class="qr" src="${input.pixQrDataUrl}" alt="QR PIX"/>` : ''}
    <div class="hr"></div>
    <div class="small" style="margin-top:14px;">Assinatura: ________________________</div>
    <div class="cut">Via do cliente · Documento sem valor fiscal</div>
  `;
}

export type ThermalCarneInput = {
  storeName: string;
  customerName: string;
  customerDoc?: string;
  contractNumber: string;
  totalAmount: number;
  downPayment: number;
  installments: Array<{ number: number; dueDate: string; amount: number; status: string }>;
};

export function buildCarneThermalHtml(input: ThermalCarneInput): string {
  const blades = input.installments
    .map(
      (inst) => `
      <div class="hr"></div>
      <div class="center bold">${esc(input.storeName)} · CARNÊ</div>
      <div class="row"><span>Contrato: #${esc(input.contractNumber)}</span><span>Parc. ${inst.number}/${input.installments.length}</span></div>
      <div><strong>Cliente:</strong> ${esc(input.customerName)}</div>
      <div class="row"><span>Vencimento: <strong>${esc(inst.dueDate)}</strong></span><span>Valor: <strong>${money(inst.amount)}</strong></span></div>
      <div class="small">Situação: ${esc(inst.status)}</div>
    `,
    )
    .join('');

  return `
    <div class="center bold">${esc(input.storeName)}</div>
    <div class="center">CARNÊ DE CREDIÁRIO #${esc(input.contractNumber)}</div>
    <div class="hr"></div>
    <div><strong>Cliente:</strong> ${esc(input.customerName)}</div>
    ${input.customerDoc ? `<div><strong>CPF/Doc:</strong> ${esc(input.customerDoc)}</div>` : ''}
    <div class="row"><span>Total: ${money(input.totalAmount)}</span><span>Entrada: ${money(input.downPayment)}</span></div>
    ${blades}
    <div class="cut">Guarde este carnê para conferência</div>
  `;
}

export type ThermalExchangeVoucherInput = {
  storeName: string;
  voucherCode: string;
  customerName: string;
  returnedItems: string[];
  newItems: string[];
  creditAmount: number;
  createdAt: string;
};

export function buildExchangeVoucherThermalHtml(input: ThermalExchangeVoucherInput): string {
  const barcode = buildCode128Svg(input.voucherCode, { height: 34, barWidth: 1.3 });
  return `
    <div class="center bold">${esc(input.storeName)}</div>
    <div class="center bold">CUPOM / VALE-TROCA</div>
    <div class="center small">${esc(input.createdAt)}</div>
    <div class="hr"></div>
    <div><strong>Cliente:</strong> ${esc(input.customerName)}</div>
    <div class="small"><strong>Devolvido:</strong> ${esc(input.returnedItems.join(', ') || '—')}</div>
    ${input.newItems.length ? `<div class="small"><strong>Levou:</strong> ${esc(input.newItems.join(', '))}</div>` : ''}
    <div class="hr"></div>
    <div class="center bold">CRÉDITO: ${money(input.creditAmount)}</div>
    <div class="center small">Código: ${esc(input.voucherCode)}</div>
    <div style="margin:6px 0;">${barcode}</div>
    <div class="cut">Apresente este cupom na próxima compra</div>
  `;
}

export type BarcodeLabelItem = {
  storeName: string;
  productName: string;
  variantLabel?: string;
  locationLabel?: string;
  code: string;
  price: number;
  quantity: number;
};

export function openBarcodeLabelsPrintWindow(labels: BarcodeLabelItem[], columns: 1 | 2 | 3 = 2): boolean {
  if (typeof window === 'undefined') return false;
  const win = window.open('', '_blank', 'width=860,height=720');
  if (!win) return false;

  const expanded: BarcodeLabelItem[] = [];
  for (const item of labels) {
    const qty = Math.max(1, Math.min(200, Math.trunc(item.quantity || 1)));
    for (let i = 0; i < qty; i += 1) expanded.push(item);
  }

  const cards = expanded
    .map((item) => {
      const svg = buildCode128Svg(item.code, { height: 30, barWidth: 1.2, showText: true });
      return `<article class="label-card">
        <div class="store">${esc(item.storeName)}</div>
        <div class="name">${esc(item.productName)}${item.variantLabel ? ` · ${esc(item.variantLabel)}` : ''}</div>
        ${item.locationLabel ? `<div class="loc">Loc: ${esc(item.locationLabel)}</div>` : ''}
        <div class="barcode">${svg}</div>
        <div class="price">${money(item.price)}</div>
      </article>`;
    })
    .join('');

  win.document.open();
  win.document.write(`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Etiquetas de Código de Barras</title>
  <style>
    @page { margin: 6mm; }
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 8px; color: #111; }
    .toolbar { margin-bottom: 12px; display: flex; gap: 8px; align-items: center; }
    .grid { display: grid; grid-template-columns: repeat(${columns}, minmax(0, 1fr)); gap: 6px; }
    .label-card { border: 1px dashed #bbb; border-radius: 4px; padding: 6px 8px; text-align: center; break-inside: avoid; }
    .store { font-size: 9px; text-transform: uppercase; letter-spacing: .04em; color: #444; }
    .name { font-size: 11px; font-weight: 700; margin: 2px 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .loc { font-size: 9px; color: #555; margin-bottom: 2px; }
    .barcode { margin: 2px auto; max-width: 180px; }
    .price { font-size: 14px; font-weight: 800; margin-top: 2px; }
    @media print { .toolbar { display: none !important; } .label-card { border-color: transparent; } }
  </style>
</head>
<body>
  <div class="toolbar">
    <button type="button" id="vw-print-btn" style="padding:8px 14px;font-weight:700;cursor:pointer;">Imprimir ${expanded.length} etiqueta(s)</button>
    <span style="font-size:12px;color:#555;">Layout ${columns} coluna(s) · compatível com impressora de etiquetas e folha A4</span>
  </div>
  <div class="grid">${cards}</div>
</body>
</html>`);
  win.document.close();
  const printBtn = win.document.getElementById('vw-print-btn');
  printBtn?.addEventListener('click', () => {
    win.focus();
    win.print();
  });
  return true;
}

export function openTableQrPrintWindow(
  storeName: string,
  tables: Array<{ code: string; qrDataUrl: string }>,
): boolean {
  if (typeof window === 'undefined') return false;
  const win = window.open('', '_blank', 'width=920,height=740');
  if (!win) return false;

  const cards = tables
    .map(
      (t) => `<article class="qr-card">
        <div class="store">${esc(storeName)}</div>
        <div class="table-tag">MESA ${esc(t.code)}</div>
        <img src="${t.qrDataUrl}" alt="QR Mesa ${esc(t.code)}" />
        <div class="hint">Aponte a câmera para pedir</div>
      </article>`,
    )
    .join('');

  win.document.open();
  win.document.write(`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Plaquinhas QR Code das Mesas</title>
  <style>
    @page { margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 12px; color: #111; }
    .toolbar { margin-bottom: 14px; display: flex; gap: 10px; align-items: center; }
    .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
    .qr-card { border: 1px dashed #94a3b8; border-radius: 10px; padding: 12px; text-align: center; break-inside: avoid; }
    .store { font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 4px; }
    .table-tag { font-size: 16px; font-weight: 800; margin-bottom: 6px; }
    .qr-card img { width: 148px; height: 148px; display: block; margin: 0 auto 6px; }
    .hint { font-size: 11px; color: #475569; }
    @media print { .toolbar { display: none !important; } }
  </style>
</head>
<body>
  <div class="toolbar">
    <button type="button" id="vw-print-btn" style="padding:8px 14px;font-weight:700;cursor:pointer;">Imprimir ${tables.length} plaquinha(s)</button>
  </div>
  <div class="grid">${cards}</div>
</body>
</html>`);
  win.document.close();
  const printBtn = win.document.getElementById('vw-print-btn');
  printBtn?.addEventListener('click', () => {
    win.focus();
    win.print();
  });
  return true;
}

export type ThermalDeliveryLabelInput = {
  storeName: string;
  orderNumber: number | string;
  recipientName: string;
  recipientPhone?: string;
  addressText?: string;
  scheduledLabel?: string;
  cardMessage?: string;
  notes?: string;
};

/** Builds a 58mm/80mm thermal delivery/gift label for any segment. */
export function buildDeliveryLabelThermalHtml(input: ThermalDeliveryLabelInput): string {
  return `
    <div class="center bold">${esc(input.storeName)}</div>
    <div class="center small">ETIQUETA DE ENTREGA · PEDIDO #${esc(input.orderNumber)}</div>
    <div class="hr"></div>
    <div><strong>Destinatário:</strong> ${esc(input.recipientName)}</div>
    ${input.recipientPhone ? `<div><strong>Contato:</strong> ${esc(input.recipientPhone)}</div>` : ''}
    ${input.scheduledLabel ? `<div><strong>Quando:</strong> ${esc(input.scheduledLabel)}</div>` : ''}
    ${input.addressText ? `<div class="hr"></div><div><strong>Endereço:</strong><br/>${esc(input.addressText)}</div>` : ''}
    ${input.cardMessage ? `<div class="hr"></div><div><strong>Mensagem / Cartão:</strong><br/>${esc(input.cardMessage)}</div>` : ''}
    ${input.notes ? `<div class="hr"></div><div class="small"><strong>Obs:</strong> ${esc(input.notes)}</div>` : ''}
    <div class="cut">VendeWeb · Conferência de entrega</div>
  `;
}
