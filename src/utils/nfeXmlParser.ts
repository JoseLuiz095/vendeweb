export type NfeParsedItem = {
  nItem: number;
  cProd: string;
  cEAN: string;
  xProd: string;
  ncm: string;
  uCom: string;
  qCom: number;
  vUnCom: number;
  vProd: number;
  vDesc: number;
  vFrete: number;
  vOutro: number;
  vIPI: number;
  vICMSST: number;
  /** Custo total efetivo da linha já considerando rateio de frete, desconto, IPI, ST e outros. */
  effectiveTotalCost: number;
  /** Custo unitário efetivo na unidade comercial da nota (antes da conversão de caixa). */
  effectiveUnitCost: number;
};

export type NfeParsedDocument = {
  chaveAcesso: string;
  numero: string;
  serie: string;
  dataEmissao: string;
  fornecedorNome: string;
  fornecedorCnpj: string;
  totals: {
    vProd: number;
    vFrete: number;
    vDesc: number;
    vIPI: number;
    vST: number;
    vOutro: number;
    vNF: number;
  };
  items: NfeParsedItem[];
};

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const round4 = (value: number) => Math.round((value + Number.EPSILON) * 10000) / 10000;

const decodeXmlEntities = (raw: string): string =>
  raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");

const stripCdata = (raw: string): string =>
  raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');

/**
 * Extrai o conteúdo interno da primeira tag correspondente (ignorando prefixos de namespace).
 * Implementação determinística sem avaliação de entidades externas (segura contra XXE e compatível com Node/Browser).
 */
function extractTag(xml: string, tagName: string): string {
  const regex = new RegExp(`<(?:[\\w.-]+:)?${tagName}\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?${tagName}>`, 'i');
  const match = regex.exec(xml);
  return match ? stripCdata(match[1]).trim() : '';
}

function extractAllTags(xml: string, tagName: string): Array<{ attrs: string; body: string }> {
  const regex = new RegExp(`<(?:[\\w.-]+:)?${tagName}\\b([^>]*)>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?${tagName}>`, 'gi');
  const results: Array<{ attrs: string; body: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    results.push({ attrs: match[1] || '', body: match[2] || '' });
  }
  return results;
}

function textValue(xml: string, tagName: string): string {
  const raw = extractTag(xml, tagName);
  return raw ? decodeXmlEntities(raw.replace(/<[^>]+>/g, '').trim()) : '';
}

function numValue(xml: string, tagName: string): number {
  const raw = textValue(xml, tagName).replace(',', '.');
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

function sanitizeEan(raw: string): string {
  const clean = raw.trim().toUpperCase();
  if (!clean || clean === 'SEM GTIN' || !/^\d{8,14}$/.test(clean)) return '';
  return clean;
}

export function parseNfeXml(xmlString: string): NfeParsedDocument {
  if (!xmlString || typeof xmlString !== 'string') {
    throw new Error('Arquivo XML vazio ou inválido.');
  }
  const cleanXml = xmlString.replace(/^\uFEFF/, '').trim();
  if (!/<(?:[\w.-]+:)?NFe\b/i.test(cleanXml) && !/<(?:[\w.-]+:)?infNFe\b/i.test(cleanXml)) {
    throw new Error('O arquivo não parece ser um XML de NF-e válido (tag <NFe> / <infNFe> não encontrada).');
  }

  const infNFeMatch = /<(?:[\w.-]+:)?infNFe\b([^>]*)>([\s\S]*?)<\/(?:[\w.-]+:)?infNFe>/i.exec(cleanXml);
  const infAttrs = infNFeMatch?.[1] || '';
  const infBody = infNFeMatch?.[2] || cleanXml;

  const idAttrMatch = /Id=["'](?:NFe)?(\d{44})["']/i.exec(infAttrs);
  const protChave = textValue(cleanXml, 'chNFe').replace(/\D/g, '');
  const chaveAcesso = (idAttrMatch?.[1] || protChave || '').slice(0, 44);

  const ide = extractTag(infBody, 'ide');
  const emit = extractTag(infBody, 'emit');
  const totalBlock = extractTag(infBody, 'ICMSTot') || extractTag(infBody, 'total');

  const numero = textValue(ide, 'nNF') || textValue(infBody, 'nNF');
  const serie = textValue(ide, 'serie') || '1';
  const dataEmissao = textValue(ide, 'dhEmi') || textValue(ide, 'dEmi');
  const fornecedorNome = textValue(emit, 'xNome') || textValue(emit, 'xFant') || 'Fornecedor não identificado';
  const fornecedorCnpj = (textValue(emit, 'CNPJ') || textValue(emit, 'CPF')).replace(/\D/g, '');

  const totals = {
    vProd: round2(numValue(totalBlock, 'vProd')),
    vFrete: round2(numValue(totalBlock, 'vFrete')),
    vDesc: round2(numValue(totalBlock, 'vDesc')),
    vIPI: round2(numValue(totalBlock, 'vIPI')),
    vST: round2(numValue(totalBlock, 'vST')),
    vOutro: round2(numValue(totalBlock, 'vOutro')),
    vNF: round2(numValue(totalBlock, 'vNF')),
  };

  const detList = extractAllTags(infBody, 'det');
  if (!detList.length) {
    throw new Error('Nenhum item (<det>) encontrado no XML da NF-e.');
  }

  const rawItems = detList.map((det, index) => {
    const nItemMatch = /nItem=["'](\d+)["']/i.exec(det.attrs);
    const nItem = nItemMatch ? Number(nItemMatch[1]) : index + 1;
    const prod = extractTag(det.body, 'prod');
    const imposto = extractTag(det.body, 'imposto');

    const cProd = textValue(prod, 'cProd') || `ITEM-${nItem}`;
    const cEAN = sanitizeEan(textValue(prod, 'cEAN')) || sanitizeEan(textValue(prod, 'cEANTrib'));
    const xProd = textValue(prod, 'xProd') || `Produto ${nItem}`;
    const ncm = textValue(prod, 'NCM');
    const uCom = textValue(prod, 'uCom') || 'UN';
    const qCom = Math.max(0.0001, numValue(prod, 'qCom') || 1);
    const vUnCom = numValue(prod, 'vUnCom');
    const vProd = numValue(prod, 'vProd') || round2(qCom * vUnCom);
    const vDesc = numValue(prod, 'vDesc');
    const vFrete = numValue(prod, 'vFrete');
    const vOutro = numValue(prod, 'vOutro');
    const vIPI = numValue(imposto, 'vIPI');
    const vICMSST = numValue(imposto, 'vICMSST');

    return { nItem, cProd, cEAN, xProd, ncm, uCom, qCom, vUnCom, vProd, vDesc, vFrete, vOutro, vIPI, vICMSST };
  });

  const sumVProd = rawItems.reduce((sum, item) => sum + item.vProd, 0) || 1;
  const hasItemFrete = rawItems.some((item) => item.vFrete > 0);
  const hasItemDesc = rawItems.some((item) => item.vDesc > 0);
  const hasItemOutro = rawItems.some((item) => item.vOutro > 0);
  const hasItemIPI = rawItems.some((item) => item.vIPI > 0);
  const hasItemST = rawItems.some((item) => item.vICMSST > 0);

  const items: NfeParsedItem[] = rawItems.map((item) => {
    const ratio = item.vProd / sumVProd;
    const vFrete = hasItemFrete ? item.vFrete : round2(totals.vFrete * ratio);
    const vDesc = hasItemDesc ? item.vDesc : round2(totals.vDesc * ratio);
    const vOutro = hasItemOutro ? item.vOutro : round2(totals.vOutro * ratio);
    const vIPI = hasItemIPI ? item.vIPI : round2(totals.vIPI * ratio);
    const vICMSST = hasItemST ? item.vICMSST : round2(totals.vST * ratio);

    const effectiveTotalCost = round2(Math.max(0, item.vProd - vDesc + vFrete + vOutro + vIPI + vICMSST));
    const effectiveUnitCost = round4(effectiveTotalCost / item.qCom);

    return {
      ...item,
      vFrete,
      vDesc,
      vOutro,
      vIPI,
      vICMSST,
      effectiveTotalCost,
      effectiveUnitCost,
    };
  });

  return {
    chaveAcesso,
    numero,
    serie,
    dataEmissao,
    fornecedorNome,
    fornecedorCnpj,
    totals,
    items,
  };
}

export function calculateConvertedUnitCost(effectiveTotalCost: number, xmlQuantity: number, unitsPerBox: number): {
  finalUnits: number;
  unitCost: number;
} {
  const factor = Math.max(1, Number(unitsPerBox) || 1);
  const finalUnits = Math.max(0.0001, xmlQuantity * factor);
  return {
    finalUnits: round4(finalUnits),
    unitCost: round4(effectiveTotalCost / finalUnits),
  };
}
