import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNfeXml, calculateConvertedUnitCost } from '../src/utils/nfeXmlParser.ts';
import { calculateGlassQuote, calculateEsquadriaQuote, pack1DBars } from '../src/utils/cutPlanCalculator.ts';
import { buildCode128Svg, encodeCode128B } from '../src/utils/barcodeSvg.ts';
import { parseSpreadsheetText, parseMoneyBr } from '../src/utils/spreadsheetImport.ts';
import {
  DEFAULT_AUTOMATION_RULES,
  applyAutomationOverrides,
  automationRulesToOverrides,
  evaluateStoreAutomations,
} from '../src/utils/automationRules.ts';

test('parseNfeXml extrai cabeçalho, itens e rateia frete/desconto/IPI', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <nfeProc><NFe><infNFe Id="NFe32261212345678000199550010000012341000012345">
    <ide><nNF>1234</nNF><serie>1</serie><dhEmi>2026-12-15T10:00:00-03:00</dhEmi></ide>
    <emit><CNPJ>12345678000199</CNPJ><xNome>Distribuidora Teste LTDA</xNome></emit>
    <det nItem="1">
      <prod><cProd>P001</cProd><cEAN>7891234567890</cEAN><xProd>Vela NGK</xProd><NCM>85111000</NCM><uCom>CX</uCom><qCom>2</qCom><vUnCom>100.00</vUnCom><vProd>200.00</vProd></prod>
      <imposto></imposto>
    </det>
    <total><ICMSTot><vProd>200.00</vProd><vFrete>20.00</vFrete><vDesc>10.00</vDesc><vIPI>0.00</vIPI><vST>0.00</vST><vOutro>0.00</vOutro><vNF>210.00</vNF></ICMSTot></total>
  </infNFe></NFe></nfeProc>`;

  const doc = parseNfeXml(xml);
  assert.equal(doc.numero, '1234');
  assert.equal(doc.fornecedorCnpj, '12345678000199');
  assert.equal(doc.items.length, 1);
  assert.equal(doc.items[0].cEAN, '7891234567890');
  assert.equal(doc.items[0].effectiveTotalCost, 210);

  const conv = calculateConvertedUnitCost(doc.items[0].effectiveTotalCost, doc.items[0].qCom, 10);
  assert.equal(conv.finalUnits, 20);
  assert.equal(conv.unitCost, 10.5);
});

test('calculateGlassQuote aplica área mínima e beneficiamentos', () => {
  const res = calculateGlassQuote({
    widthMm: 300,
    heightMm: 400,
    quantity: 2,
    pricePerM2: 200,
    minAreaM2: 0.25,
    lapidacaoPerMeter: 10,
    holesCount: 2,
    holeUnitPrice: 15,
  });
  assert.equal(res.realAreaM2, 0.12);
  assert.equal(res.billedAreaM2, 0.25);
  assert.equal(res.glassSubtotal, 100);
  assert.equal(res.perimeterMeters, 1.4);
  assert.equal(res.beneficiamentoSubtotal, 88);
  assert.equal(res.grandTotal, 188);
});

test('pack1DBars e calculateEsquadriaQuote otimizam barras de 6000mm', () => {
  const bars = pack1DBars([3000, 3000, 1500], 6000, 3);
  assert.equal(bars.length, 2);
  const quote = calculateEsquadriaQuote({
    typology: 'sliding_window_2',
    widthMm: 1500,
    heightMm: 1200,
    quantity: 1,
    profilePricePerMeter: 40,
    glassPricePerM2: 200,
    accessoriesPerUnit: 80,
    laborPerUnit: 150,
    marginPercent: 20,
  });
  assert.ok(quote.finalPrice > quote.baseCost);
  assert.ok(quote.shoppingList.length >= 2);
});

test('buildCode128Svg gera SVG válido e encodeCode128B codifica texto', () => {
  const pattern = encodeCode128B('VT-ABC123');
  assert.ok(pattern.length > 20);
  const svg = buildCode128Svg('VT-ABC123');
  assert.ok(svg.startsWith('<svg'));
  assert.ok(svg.includes('VT-ABC123'));
});

test('parseSpreadsheetText lê CSV com ponto e vírgula e parseMoneyBr converte moeda', () => {
  const parsed = parseSpreadsheetText('Nome;Telefone;Valor\nMaria;27999990000;R$ 150,50');
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].raw.Nome, 'Maria');
  assert.equal(parseMoneyBr(parsed.rows[0].raw.Valor), 150.5);
});

test('thermalPrintHtml não usa inline script nem onclick (conformidade CSP)', async () => {
  const { readFileSync } = await import('node:fs');
  const content = readFileSync('src/utils/thermalPrintHtml.ts', 'utf8');
  assert.equal(content.includes('onclick='), false);
  assert.equal(content.includes('<script'), false);
  assert.ok(content.includes('openTableQrPrintWindow'));
});

test('automationRules preserva 10 regras e avalia crediário, O.S., orçamento e aniversariantes', () => {
  assert.equal(DEFAULT_AUTOMATION_RULES.length, 10);
  const customized = DEFAULT_AUTOMATION_RULES.map((r) =>
    r.id === 'quote_open' ? { ...r, threshold: 5, template: 'Oi {cliente}, {orcamento} ({valor})' } : r,
  );
  const overrides = automationRulesToOverrides(customized);
  const restored = applyAutomationOverrides(overrides);
  const quoteRule = restored.find((r) => r.id === 'quote_open');
  assert.equal(quoteRule?.threshold, 5);
  assert.equal(quoteRule?.template, 'Oi {cliente}, {orcamento} ({valor})');

  const nowMs = new Date('2026-12-16T12:00:00').getTime();
  const alerts = evaluateStoreAutomations({
    rules: restored,
    orders: [],
    products: [],
    nowMs,
    suite: {
      creditAccounts: [
        {
          id: 'c1',
          contractNumber: 'CR-0001',
          customerName: 'Ana',
          customerPhone: '27999991111',
          totalAmount: 200,
          downPayment: 0,
          createdAt: '2026-11-01T10:00:00Z',
          installments: [{ number: 1, dueDate: '2026-12-10', amount: 100, status: 'pending' }],
        },
      ],
      serviceOrders: [
        {
          id: 'os1',
          number: 'OS-0001',
          status: 'ready',
          customerName: 'Bruno',
          customerPhone: '27999992222',
          equipment: 'iPhone 13',
          defect: 'Tela',
          items: [],
          laborCost: 300,
          discount: 0,
          total: 300,
          warrantyDays: 90,
          createdAt: '2026-12-10T10:00:00Z',
          updatedAt: '2026-12-12T10:00:00Z',
        },
      ],
      quotes: [
        {
          id: 'q1',
          number: 'ORC-0001',
          segmentKind: 'vidracaria',
          customerName: 'Carla',
          customerPhone: '27999993333',
          items: [],
          discount: 0,
          total: 850,
          status: 'open',
          createdAt: '2026-12-01T10:00:00Z',
        },
      ],
      customers: [
        { id: 'u1', name: 'Davi', phone: '27999994444', birthDate: '1990-12-17' },
        { id: 'u2', name: 'Eva', phone: '27999995555', birthDate: '18/12/1995' },
      ],
    },
  });

  const byRule = new Map(alerts.map((a) => [a.ruleId, a]));
  assert.equal(byRule.get('credit_overdue')?.actionTo, '/admin/gestao-comercial?aba=crediario');
  assert.match(byRule.get('credit_overdue')?.message || '', /CR-0001/);
  assert.equal(byRule.get('service_order_ready')?.actionTo, '/admin/gestao-comercial?aba=os');
  assert.match(byRule.get('service_order_ready')?.message || '', /OS-0001/);
  assert.equal(byRule.get('quote_open')?.actionTo, '/admin/gestao-comercial?aba=orcamentos');
  assert.equal(byRule.get('quote_open')?.message, 'Oi Carla, ORC-0001 (R$\u00a0850,00)');
  assert.equal(alerts.filter((a) => a.ruleId === 'birthday_upcoming').length, 2);
});
