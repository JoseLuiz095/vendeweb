import assert from 'node:assert/strict';
import { cleanWhatsAppRawText, parseWhatsAppOrder } from '../src/utils/whatsappOrderParser.ts';

const foodCatalog = [
  {
    id: 'p-xtudo',
    name: 'X-Tudo Artesanal',
    price: 32.0,
    active: true,
    internalCode: 'XT01',
    optionGroups: [
      {
        id: 'g-addons',
        storeId: 's1',
        name: 'Adicionais',
        kind: 'addon',
        minChoices: 0,
        maxChoices: 3,
        active: true,
        sortOrder: 1,
        items: [
          { id: 'opt-bacon', groupId: 'g-addons', storeId: 's1', name: 'Bacon extra', priceDelta: 5.0, active: true, sortOrder: 1 },
          { id: 'opt-cheddar', groupId: 'g-addons', storeId: 's1', name: 'Cheddar cremoso', priceDelta: 4.0, active: true, sortOrder: 2 },
        ],
      },
    ],
  },
  { id: 'p-coca-350', name: 'Coca-Cola 350ml', price: 6.5, active: true, optionGroups: [] },
  { id: 'p-coca-2l', name: 'Coca-Cola 2L', price: 14.0, active: true, optionGroups: [] },
  {
    id: 'p-pizza',
    name: 'Pizza Tradicional',
    price: 50.0,
    promotionalPrice: 45.0,
    active: true,
    optionGroups: [
      {
        id: 'g-size',
        storeId: 's1',
        name: 'Tamanho',
        kind: 'variant',
        minChoices: 1,
        maxChoices: 1,
        active: true,
        sortOrder: 1,
        items: [
          { id: 'sz-m', groupId: 'g-size', storeId: 's1', name: 'Média (M)', priceDelta: 0, active: true, sortOrder: 1 },
          { id: 'sz-g', groupId: 'g-size', storeId: 's1', name: 'Grande (G)', priceDelta: 15.0, active: true, sortOrder: 2 },
        ],
      },
    ],
  },
  { id: 'p-brigadeiro', name: 'Brigadeiro Gourmet', price: 4.5, active: true, optionGroups: [] },
];

// 1. Limpeza de print e cabeçalhos do WhatsApp
const ocrScreenshotText = `
19:42 4G 85%
Maria Silva
visto por último hoje às 19:40
Hoje
Oi! Quero pedir 19:42 ✓✓
2 x-tudo sem cebola, sem tomate 19:42 ✓✓
1 coca 2l
Entregar na Rua das Flores, 120, Centro
Dinheiro troco para 100
`;
const cleaned = cleanWhatsAppRawText(ocrScreenshotText);
assert.equal(cleaned.headerCustomerName, 'Maria Silva');
assert.ok(!cleaned.cleanedText.includes('85%'));
assert.ok(!cleaned.cleanedText.includes('visto por último'));
assert.ok(!cleaned.cleanedText.includes('✓✓'));

const order1 = parseWhatsAppOrder(ocrScreenshotText, foodCatalog);
assert.equal(order1.customerName, 'Maria Silva');
assert.equal(order1.fulfillment, 'delivery');
assert.ok(order1.addressText?.includes('Rua das Flores, 120, Centro'));
assert.equal(order1.paymentMethod, 'cash');
assert.equal(order1.needsChange, true);
assert.equal(order1.changeFor, 100);
assert.equal(order1.items.length, 2);
assert.equal(order1.items[0].productId, 'p-xtudo');
assert.equal(order1.items[0].quantity, 2);
assert.ok(order1.items[0].notes?.includes('sem cebola'));
assert.ok(order1.items[0].notes?.includes('sem tomate'));
assert.equal(order1.items[1].productId, 'p-coca-2l');
assert.equal(order1.items[1].quantity, 1);
// Preço oficial: 2 * 32.0 + 1 * 14.0 = 78.0
assert.equal(order1.officialSubtotal, 78.0);

// 2. Números por extenso, opções, adicionais, meio-a-meio e cliente conhecido por telefone
const known = [{ id: 'c1', name: 'Carlos Eduardo', phone: '27999998888' }];
const msg2 = `
[10:15, 09/12/2026] +55 27 99999-8888:
Dois xtudo com bacon extra e meia dúzia de brigadeiro
1 pizza G metade calabresa metade mussarela
Vou buscar no balcão, pago no pix
`;
const order2 = parseWhatsAppOrder(msg2, foodCatalog, known);
assert.equal(order2.customerName, 'Carlos Eduardo');
assert.equal(order2.matchedCustomerId, 'c1');
assert.equal(order2.fulfillment, 'pickup');
assert.equal(order2.paymentMethod, 'pix');

const xtudo2 = order2.items.find((i) => i.productId === 'p-xtudo');
assert.ok(xtudo2);
assert.equal(xtudo2.quantity, 2);
assert.ok(xtudo2.options.some((o) => o.itemId === 'opt-bacon'));
assert.equal(xtudo2.unitPrice, 37.0); // 32 + 5 bacon

const brig2 = order2.items.find((i) => i.productId === 'p-brigadeiro');
assert.ok(brig2);
assert.equal(brig2.quantity, 6);

const pizza2 = order2.items.find((i) => i.productId === 'p-pizza');
assert.ok(pizza2);
assert.equal(pizza2.quantity, 1);
assert.ok(pizza2.options.some((o) => o.itemId === 'sz-g'));
assert.equal(pizza2.unitPrice, 60.0); // promotional 45 + 15 grande
assert.ok(pizza2.notes?.includes('Meio a meio: calabresa / mussarela'));

// 3. Ambiguidade (Coca sem tamanho -> confiança média com alternativas) e item não encontrado
const msg3 = 'Quero 1 coca e 1 pastel de carne';
const order3 = parseWhatsAppOrder(msg3, foodCatalog);
const coca3 = order3.items.find((i) => i.rawFragment.includes('coca'));
assert.ok(coca3);
assert.equal(coca3.confidence, 'medium');
assert.ok(coca3.alternatives.length >= 2);

const pastel3 = order3.items.find((i) => i.rawFragment.includes('pastel'));
assert.ok(pastel3);
assert.equal(pastel3.confidence, 'unmatched');
assert.equal(pastel3.productId, undefined);

// 4. Segurança: preço escrito na mensagem do cliente nunca altera valor do catálogo
const priceAttemptMsg = '2 x-tudo R$ 1,00 cada, pix';
const order4 = parseWhatsAppOrder(priceAttemptMsg, foodCatalog);
assert.equal(order4.items[0].productId, 'p-xtudo');
assert.equal(order4.items[0].quantity, 2);
assert.equal(order4.items[0].unitPrice, 32.0);
assert.equal(order4.officialSubtotal, 64.0);

// 5. Multirramos: Floricultura ("cartão com mensagem" não é pagamento no cartão)
const floristCatalog = [
  { id: 'fl-1', name: 'Buquê de Rosas Vermelhas', price: 140.0, active: true, optionGroups: [] },
  { id: 'fl-2', name: 'Caixa de Bombons', price: 45.0, active: true, optionGroups: [] },
];
const floristMsg = `
Nome: Ana Paula
Whats: (11) 98765-4321
1 buque de rosas cartão com mensagem: Feliz aniversário!
1 caixa de bombons
Entrega Av Paulista 1000
Pagamento via Pix
`;
const order5 = parseWhatsAppOrder(floristMsg, floristCatalog);
assert.equal(order5.customerName, 'Ana Paula');
assert.equal(order5.customerPhone, '(11) 98765-4321');
assert.equal(order5.fulfillment, 'delivery');
assert.equal(order5.paymentMethod, 'pix');
assert.equal(order5.items.length, 2);
assert.equal(order5.items[0].productId, 'fl-1');
assert.ok(order5.items[0].notes?.toLowerCase().includes('feliz aniversário'));
assert.equal(order5.officialSubtotal, 185.0);

// 6. Multirramos: Impressão 3D, Aluguel e Fitness (não quebrar "+" dentro do nome do produto)
const multiCatalog = [
  { id: 'pr-1', name: 'Chaveiro Personalizado 3D', price: 18.0, active: true, optionGroups: [] },
  { id: 'rn-1', name: 'Pula-Pula 3m', price: 220.0, active: true, optionGroups: [] },
  { id: 'fit-1', name: 'Combo Treino + Nutrição', price: 249.0, active: true, optionGroups: [] },
];
const fitnessMsg = 'Oi! Quero fechar o Combo Treino + Nutrição, vou pagar no cartão de crédito';
const order6 = parseWhatsAppOrder(fitnessMsg, multiCatalog);
assert.equal(order6.items.length, 1);
assert.equal(order6.items[0].productId, 'fit-1');
assert.equal(order6.paymentMethod, 'card');
assert.equal(order6.officialSubtotal, 249.0);

const printMsg = 'Cliente: Lucas\n3x chaveiro personalizado 3d cor azul\nretirada';
const order7 = parseWhatsAppOrder(printMsg, multiCatalog);
assert.equal(order7.customerName, 'Lucas');
assert.equal(order7.items[0].productId, 'pr-1');
assert.equal(order7.items[0].quantity, 3);
assert.equal(order7.fulfillment, 'pickup');
assert.equal(order7.officialSubtotal, 54.0);

console.log('OK whatsapp-order-parser: limpeza de print, quantidades, opções, meio-a-meio, entrega/troco, segurança de preço e multirramos validados.');
