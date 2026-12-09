import type { ManualOrderItemInput, OptionGroup, PaymentMethod, Product } from '../types';

export type ParserCatalogProduct = Pick<Product, 'id' | 'name' | 'price' | 'active'> & {
  promotionalPrice?: number;
  internalCode?: string;
  description?: string;
  optionGroups?: OptionGroup[];
};

export type KnownCustomerRef = {
  id?: string;
  name: string;
  phone?: string;
};

export type ParsedOrderItemConfidence = 'high' | 'medium' | 'unmatched';

export type ParsedOrderItemAlternative = {
  productId: string;
  productName: string;
  unitPrice: number;
  score: number;
};

export type ParsedOrderItem = {
  id: string;
  rawFragment: string;
  quantity: number;
  productId?: string;
  productName?: string;
  /** Preço oficial do catálogo (produto + opções), nunca extraído da mensagem do cliente. */
  unitPrice: number;
  options: ManualOrderItemInput['options'];
  optionLabels: string[];
  notes?: string;
  confidence: ParsedOrderItemConfidence;
  matchReason: string;
  alternatives: ParsedOrderItemAlternative[];
};

export type ParsedWhatsAppOrder = {
  rawText: string;
  cleanedText: string;
  customerName?: string;
  customerPhone?: string;
  matchedCustomerId?: string;
  fulfillment: 'delivery' | 'pickup';
  fulfillmentExplicit: boolean;
  addressText?: string;
  paymentMethod?: PaymentMethod;
  needsChange: boolean;
  changeFor?: number;
  scheduleHint?: string;
  items: ParsedOrderItem[];
  extraNotes: string[];
  compiledNotes: string;
  officialSubtotal: number;
};

export type WhatsAppCleanResult = {
  cleanedText: string;
  lines: string[];
  headerCustomerName?: string;
  headerCustomerPhone?: string;
};

const PARTY_CONFIG_GROUP = '__foodweb_party_order_config__';

const NUMBER_WORDS: Record<string, number> = {
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  três: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
};

const STOP_WORDS = new Set([
  'a', 'o', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'em', 'na', 'no', 'nas', 'nos',
  'para', 'pra', 'pro', 'por', 'e', 'ou', 'com', 'sem', 'um', 'uma', 'uns', 'umas', 'ao', 'aos',
]);

const SYNONYM_MAP: Record<string, string[]> = {
  refri: ['refrigerante'],
  coca: ['coca', 'cola'],
  xtudo: ['x', 'tudo'],
  xbacon: ['x', 'bacon'],
  xsalada: ['x', 'salada'],
  xegg: ['x', 'egg'],
  xfrango: ['x', 'frango'],
  xburguer: ['x', 'burguer'],
  xburger: ['x', 'burger'],
  hamburguer: ['burger', 'lanche'],
  burger: ['hamburguer', 'burguer'],
  burguer: ['hamburguer', 'burger'],
  buque: ['buque', 'arranjo'],
  pulapula: ['pula', 'pula'],
  nutri: ['nutricao', 'nutricionista'],
  acomp: ['acompanhamento'],
  eval: ['avaliacao'],
  combo: ['kit', 'pacote'],
  kit: ['combo', 'pacote'],
  lata: ['350ml'],
  litrao: ['1l', '1000ml'],
  garrafa: ['2l', '600ml'],
  p: ['pequena', 'pequeno', 'broto'],
  peq: ['pequena', 'pequeno', 'p'],
  m: ['media', 'medio'],
  med: ['media', 'medio', 'm'],
  g: ['grande'],
  grd: ['grande', 'g'],
  gg: ['gigante', 'familia'],
  fam: ['familia', 'gg'],
};

const SIZE_HINTS: Array<{ token: string; aliases: string[] }> = [
  { token: '350ml', aliases: ['350ml', '350', 'lata'] },
  { token: '600ml', aliases: ['600ml', '600'] },
  { token: '1l', aliases: ['1l', '1litro', '1000ml'] },
  { token: '1.5l', aliases: ['1.5l', '1,5l', '1500ml'] },
  { token: '2l', aliases: ['2l', '2litros', '2litro'] },
  { token: '250g', aliases: ['250g'] },
  { token: '500g', aliases: ['500g', 'meio kilo', 'meio quilo'] },
  { token: '1kg', aliases: ['1kg', '1kilo', '1quilo'] },
  { token: 'p', aliases: ['p', 'pequeno', 'pequena', 'broto'] },
  { token: 'm', aliases: ['m', 'medio', 'media'] },
  { token: 'g', aliases: ['g', 'grande'] },
  { token: 'gg', aliases: ['gg', 'gigante', 'familia'] },
];

const NON_QUANTITY_UNIT_RE = /^(?:ml|l|lt|lts|litro|litros|g|gr|grs|kg|mg|cm|mm|m|h|hs|hr|hrs|%|reais)\b/i;

export function roundMoneyValue(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/(\d)\s*(litros?|lt)\b/g, '$1l')
    .replace(/(\d)\s*(ml|kg|g)\b/g, '$1$2')
    .replace(/[-_/|+•·]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s.]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function compactText(value: string): string {
  return normalizeText(value).replace(/[\s.]+/g, '');
}

export function normalizePhoneDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length >= 12 && digits.startsWith('55')) return digits.slice(2);
  return digits;
}

export function formatPhoneDisplay(digits: string): string {
  const clean = normalizePhoneDigits(digits);
  if (clean.length === 11) return `(${clean.slice(0, 2)}) ${clean.slice(2, 7)}-${clean.slice(7)}`;
  if (clean.length === 10) return `(${clean.slice(0, 2)}) ${clean.slice(2, 6)}-${clean.slice(6)}`;
  return digits.trim();
}

function tokenize(value: string, keepShort = false): string[] {
  return normalizeText(value)
    .split(' ')
    .filter((token) => Boolean(token) && (keepShort || token.length > 1 || /^\d+$/.test(token) || ['p', 'm', 'g'].includes(token)))
    .filter((token) => !STOP_WORDS.has(token));
}

function expandTokens(tokens: string[]): string[] {
  const expanded = new Set<string>();
  for (const token of tokens) {
    expanded.add(token);
    const syns = SYNONYM_MAP[token];
    if (syns) {
      for (const s of syns) expanded.add(s);
    }
  }
  return [...expanded];
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const dp = new Array<number>(rows * cols).fill(0);
  for (let i = 0; i < rows; i += 1) dp[i * cols] = i;
  for (let j = 0; j < cols; j += 1) dp[j] = j;
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i * cols + j] = Math.min(
        dp[(i - 1) * cols + j] + 1,
        dp[i * cols + (j - 1)] + 1,
        dp[(i - 1) * cols + (j - 1)] + cost,
      );
    }
  }
  return dp[rows * cols - 1];
}

function tokenSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;
  if (a.length >= 3 && b.length >= 3 && (b.startsWith(a) || a.startsWith(b))) {
    return 0.88;
  }
  const maxLen = Math.max(a.length, b.length);
  if (maxLen <= 2) return a === b ? 1 : 0;
  const dist = levenshtein(a, b);
  const ratio = 1 - dist / maxLen;
  return ratio >= 0.65 ? ratio : 0;
}

function stripEmojis(text: string): string {
  return text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ' ');
}

function isIgnoredSenderLabel(name: string): boolean {
  const norm = normalizeText(name);
  return ['voce', 'eu', 'atendente', 'loja', 'admin', 'sistema', 'whatsapp'].includes(norm);
}

/**
 * Limpa textos copiados do WhatsApp ou lidos via OCR de print,
 * preservando nome/telefone de cabeçalho quando presentes e removendo ruídos de tela.
 */
export function cleanWhatsAppRawText(rawText: string): WhatsAppCleanResult {
  const rawLines = rawText
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => stripEmojis(line).replace(/\u00a0/g, ' ').trim());

  let headerCustomerName: string | undefined;
  let headerCustomerPhone: string | undefined;
  const cleanedLines: string[] = [];

  const isStatusOrUiNoise = (line: string): boolean => {
    const plain = line.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const norm = normalizeText(line);
    if (!norm && !plain) return true;
    if (/^(?:hoje|ontem|online|digitando|gravando audio|mensagem|digite uma mensagem|encaminhada|mensagem encaminhada|dados da conversa)$/.test(norm)) return true;
    if (/^(?:visto por ultimo|visto ultimo|ultima vez|as mensagens e as ligacoes|criptografia de ponta a ponta)/.test(norm)) return true;
    if (/^(?:(?:\d{1,2}[:.]\d{2}(?:\s*(?:am|pm))?|\d{1,3}%|4g|5g|3g|lte|volte|wi-?fi|ill|vivo|claro|tim|oi)(?:\s+|$))+$/i.test(plain)) {
      return true;
    }
    if (/^[\W_]+$/.test(line)) return true;
    return false;
  };

  for (let index = 0; index < rawLines.length; index += 1) {
    let line = rawLines[index];
    if (!line) continue;

    // 1. WhatsApp copy/export headers: [19:42, 09/12/2026] Maria Silva: mensagem
    const bracketHeader = /^\[(\d{1,2}[:.]\d{2}(?:\s*(?:am|pm))?(?:,\s*|\s+)\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?:,\s*|\s+)\d{1,2}[:.]\d{2})\]\s*([^:]{2,55}):\s*(.*)$/i.exec(line);
    if (bracketHeader) {
      const sender = bracketHeader[2].trim();
      const body = bracketHeader[3].trim();
      const phoneInSender = /(\+?\d[\d\s().-]{8,}\d)/.exec(sender);
      if (phoneInSender && normalizePhoneDigits(phoneInSender[1]).length >= 10) {
        if (!headerCustomerPhone) headerCustomerPhone = formatPhoneDisplay(phoneInSender[1]);
      } else if (!isIgnoredSenderLabel(sender) && !headerCustomerName) {
        headerCustomerName = sender;
      }
      if (body && !isStatusOrUiNoise(body)) cleanedLines.push(body);
      continue;
    }

    // 2. WhatsApp export without brackets: 09/12/2026 19:42 - Maria Silva: mensagem
    const dashHeader = /^\d{1,2}\/\d{1,2}(?:\/\d{2,4})?[,\s]+\d{1,2}[:.]\d{2}(?:\s*(?:am|pm))?\s*[-–]\s*([^:]{2,55}):\s*(.*)$/i.exec(line);
    if (dashHeader) {
      const sender = dashHeader[1].trim();
      const body = dashHeader[2].trim();
      const phoneInSender = /(\+?\d[\d\s().-]{8,}\d)/.exec(sender);
      if (phoneInSender && normalizePhoneDigits(phoneInSender[1]).length >= 10) {
        if (!headerCustomerPhone) headerCustomerPhone = formatPhoneDisplay(phoneInSender[1]);
      } else if (!isIgnoredSenderLabel(sender) && !headerCustomerName) {
        headerCustomerName = sender;
      }
      if (body && !isStatusOrUiNoise(body)) cleanedLines.push(body);
      continue;
    }

    // 3. Screenshot top bar contact name followed by "online" / "visto por último" / "digitando"
    const nextNorm = index + 1 < rawLines.length ? normalizeText(rawLines[index + 1]) : '';
    if (
      index <= 4 &&
      !headerCustomerName &&
      /^(?:online|visto por ultimo|digitando|gravando audio)/.test(nextNorm)
    ) {
      const phoneInTop = /(\+?\d[\d\s().-]{8,}\d)/.exec(line);
      if (phoneInTop && normalizePhoneDigits(phoneInTop[1]).length >= 10) {
        headerCustomerPhone = formatPhoneDisplay(phoneInTop[1]);
      } else if (line.length >= 2 && line.length <= 45 && !/\d{3,}/.test(line) && !isIgnoredSenderLabel(line)) {
        headerCustomerName = line.replace(/^[<←\s]+/, '').trim();
      }
      continue;
    }

    // Strip trailing bubble timestamps and OCR checkmarks (e.g. "2 x-tudo 19:42 ✓✓" or "19:42 vv")
    line = line
      .replace(/\s+\d{1,2}[:.]\d{2}(?:\s*(?:am|pm))?(?:\s*[✓✔√vVwW]{1,3})?\s*$/i, '')
      .replace(/\s*[✓✔]{1,2}\s*$/g, '')
      .trim();

    if (!line || isStatusOrUiNoise(line)) continue;

    // Standalone phone in top lines of screenshot header
    if (index <= 4 && !headerCustomerPhone && /^\+?(?:55\s*)?(?:\(?\d{2}\)?\s*)?(?:9\d{4}|\d{4})[-.\s]?\d{4}$/.test(line)) {
      const digits = normalizePhoneDigits(line);
      if (digits.length >= 10 && digits.length <= 11) {
        headerCustomerPhone = formatPhoneDisplay(digits);
        continue;
      }
    }

    cleanedLines.push(line);
  }

  return {
    cleanedText: cleanedLines.join('\n'),
    lines: cleanedLines,
    headerCustomerName,
    headerCustomerPhone,
  };
}

function extractPhoneFromText(text: string): string | undefined {
  const labeledMatch = /(?:whats(?:app)?|tel(?:efone)?|fone|cel(?:ular)?|contato)\s*:?\s*((?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?(?:9?\d{4}[-.\s]?\d{4}))/i.exec(text);
  if (labeledMatch) {
    const digits = normalizePhoneDigits(labeledMatch[1]);
    if (digits.length >= 8 && digits.length <= 11) return formatPhoneDisplay(digits);
  }

  const matches = text.match(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)(?:9\d{4}|\d{4})[-.\s]?\d{4}\b/g) || [];
  for (const candidate of matches) {
    const digits = normalizePhoneDigits(candidate);
    if (digits.length === 10 || digits.length === 11) return formatPhoneDisplay(digits);
  }
  return undefined;
}

function extractExplicitCustomerName(text: string): string | undefined {
  const lineLabel = /^(?:nome(?:\s+completo)?|cliente|para|a\/c|destinat[aá]rio|quem\s+recebe|aluno|aluna)\s*[:\-]\s*(.+)$/im.exec(text);
  if (lineLabel) {
    const candidate = lineLabel[1].split(/[,;\n]/)[0].trim();
    if (candidate.length >= 2 && candidate.length <= 60 && !/^\d+$/.test(candidate)) {
      return candidate;
    }
  }

  const introMatch = /(?:meu nome [eé]|aqui [eé](?:\s+[ao])?|sou\s+[ao])\s+([A-ZÀ-Ýa-zà-ÿ][A-ZÀ-Ýa-zà-ÿ]+(?:\s+[A-ZÀ-Ýa-zà-ÿ]+){0,3})/i.exec(text);
  if (introMatch) {
    const candidate = introMatch[1]
      .replace(/\s+(?:e|quero|queria|gostaria|preciso|para|vou)\b.*$/i, '')
      .trim();
    if (candidate.length >= 2 && candidate.length <= 45) return candidate;
  }

  return undefined;
}

function isPaymentClause(text: string): boolean {
  const norm = normalizeText(text);
  if (!norm) return false;
  if (/cart[ao]+\s+(?:com\s+)?(?:mensagem|escrito|dedicatoria|feliz|presente)/.test(norm)) return false;
  const hasPayWord = /\b(pix|dinheiro|especie|troco|cartao|credito|debito|maquininha|maquineta|pagamento|pagar|forma de pagamento|a combinar)\b/.test(norm);
  if (!hasPayWord) return false;
  // Ensure it's not primarily a product description (e.g. "Cartão presente")
  return norm.split(' ').length <= 10;
}

function isAddressClause(text: string): boolean {
  const norm = normalizeText(text);
  if (!norm) return false;
  if (/^(?:endereco|end|entregar em|entrega em|local de entrega|meu endereco)\b/.test(norm)) return true;
  if (/\b(?:rua|r\.|av|avenida|travessa|alameda|estrada|rodovia|praca|loteamento|condominio|bairro|cep|apto|apartamento|bloco|ponto de referencia|referencia)\b/.test(norm)) {
    return true;
  }
  if (/\bcasa\s+\d+\b/.test(norm) || /\b(?:nº|n°|numero|num)\s*\d+\b/.test(norm) || /\b\d{5}\s*[-]?\s*\d{3}\b/.test(norm)) {
    return true;
  }
  return false;
}

function isFulfillmentOnlyClause(text: string): boolean {
  const norm = normalizeText(text);
  if (!norm) return false;
  return /^(?:para\s+)?(?:entrega|delivery|entregar aqui|entregar|retirada|retirar|vou buscar|passo pegar|vou pegar|balcao|retirar na loja|retirar no local|vou ai buscar)(?:\s+(?:aqui|em casa|na loja|no balcao|por favor|pfv))?$/.test(norm);
}

function isCustomerMetaLine(text: string): boolean {
  const norm = normalizeText(text);
  if (!norm) return false;
  if (/^(?:nome(?:\s+completo)?|cliente|whats(?:app)?|tel(?:efone)?|fone|cel(?:ular)?|contato|aluno|aluna)\s*:?/.test(norm)) return true;
  if (/^\+?(?:55\s*)?(?:\(?\d{2}\)?\s*)?(?:9?\d{4}[-.\s]?\d{4})$/.test(text.trim())) return true;
  return false;
}

function isGreetingOrFiller(text: string): boolean {
  const norm = normalizeText(text);
  if (!norm) return true;
  return /^(?:oi+|ola+|bom dia|boa tarde|boa noite|tudo bem|td bem|por favor|pfv|obrigado|obrigada|obg|valeu|ok+|blz|beleza|show|certo|ta bom|combinado|aguardo|desde ja|gostaria de pedir|quero pedir|quero fazer um pedido|segue o pedido|meu pedido|boa|ei)$/.test(norm);
}

function isScheduleOnlyClause(text: string): boolean {
  const norm = normalizeText(text);
  return /^(?:para\s+)?(?:hoje|amanha|agora|o mais rapido possivel|as\s+\d{1,2}(?:h|:\d{2})?|para\s+\d{1,2}(?:h|:\d{2})|dia\s+\d{1,2}\/\d{1,2})(?:\s+as\s+\d{1,2}(?:h|:\d{2})?)?$/.test(norm);
}

function stripLeadingConversationalIntro(line: string): string {
  let cleaned = line.trim();
  const patterns = [
    /^(?:oi+|ol[aá]|bom dia|boa tarde|boa noite|tudo bem\??|td bem\??)[,!.\s]+/i,
    /^(?:gostaria de pedir|queria pedir|quero pedir|pode mandar|manda(?:\s+pra\s+mim)?|me v[eê]|faz pra mim|faz para mim|segue(?: o)?(?: meu)? pedido|meu pedido(?:\s+[eé])?|vou querer|me manda|quero|queria|preciso de)\b[:\-,\s]*/i,
  ];
  let changed = true;
  while (changed) {
    changed = false;
    for (const pattern of patterns) {
      const next = cleaned.replace(pattern, '').trim();
      if (next !== cleaned) {
        cleaned = next;
        changed = true;
      }
    }
  }
  return cleaned.replace(/[,!.\s]*(?:por favor|pfv|obrigad[oa]|valeu|obg)\s*$/i, '').trim();
}

function looksLikeModifierClause(text: string): boolean {
  const norm = normalizeText(text);
  if (/^meia\s+duzia\b/.test(norm)) return false;
  return /^(?:sem|s\/|tirar|tira|retirar|nao colocar|add|adicionar|adicional|extra|borda|bem passad|mal passad|ao ponto|gelad|quente|frio|para presente|embrulhar|mensagem|cartao com|metade|meia|1\/2|com\s+(?!entrega|retirada))/.test(norm);
}

function startsWithQuantity(text: string): boolean {
  const trimmed = text.trim();
  if (/^(?:1\/2|meia\s+d[uú]zia)\b/i.test(trimmed)) return true;
  const wordMatch = /^(um|uma|dois|duas|tres|três|quatro|cinco|seis|sete|oito|nove|dez)\b\s+/i.exec(trimmed);
  if (wordMatch) return true;
  const numMatch = /^(\d{1,2})(?:\s*(x\b|unid|und|un\b|pc|peca)|(\s+))(.*)$/i.exec(trimmed);
  if (!numMatch) return false;
  if (numMatch[2]) return true;
  const rest = (numMatch[4] || '').trim();
  return Boolean(rest) && !NON_QUANTITY_UNIT_RE.test(rest);
}

function matchCatalogQuickScore(fragment: string, products: ParserCatalogProduct[]): number {
  const { core } = extractQuantityAndCore(fragment);
  const direct = products.reduce((max, p) => (p.active ? Math.max(max, scoreProductCandidate(core, p)) : max), 0);
  if (direct >= 0.85) return direct;
  const { productSearchText } = extractModifiersAndCleanProductText(core);
  let best = direct;
  for (const product of products) {
    if (!product.active) continue;
    best = Math.max(best, scoreProductCandidate(productSearchText, product));
  }
  return best;
}

function matchDirectProductScore(fragment: string, products: ParserCatalogProduct[]): number {
  const { core } = extractQuantityAndCore(fragment);
  let best = 0;
  for (const product of products) {
    if (!product.active) continue;
    best = Math.max(best, scoreProductCandidate(core, product));
  }
  return best;
}

function splitOrderClauses(line: string, products: ParserCatalogProduct[]): string[] {
  const preCleaned = stripLeadingConversationalIntro(line);
  if (!preCleaned) return [];
  if (isAddressClause(preCleaned) || isCustomerMetaLine(preCleaned)) return [preCleaned];

  const semicolonParts = preCleaned.split(/\s*;\s*/).map((part) => part.trim()).filter(Boolean);
  const result: string[] = [];

  for (const part of semicolonParts) {
    // Check if the entire part already matches a single catalog product directly (e.g. "Combo Treino + Nutrição")
    if (matchDirectProductScore(part, products) >= 0.85) {
      result.push(part);
      continue;
    }

    // Split on comma or " + " or " e " intelligently
    const tokens = part.split(/(\s*,\s*|\s+\+\s+|\s+e\s+)/i);
    if (tokens.length === 1) {
      result.push(part);
      continue;
    }

    let current = tokens[0].trim();
    for (let i = 1; i < tokens.length; i += 2) {
      const sep = tokens[i];
      const next = (tokens[i + 1] || '').trim();
      if (!next) continue;

      const isMetaRight = isAddressClause(next) || isPaymentClause(next) || isFulfillmentOnlyClause(next) || isScheduleOnlyClause(next) || isGreetingOrFiller(next);
      const isModifierRight = looksLikeModifierClause(next);
      const rightStartsQty = startsWithQuantity(next);
      const combinedMatchesSingleProduct = matchDirectProductScore(`${current}${sep}${next}`, products) >= 0.85;
      const bothMatchProducts = !isModifierRight && matchCatalogQuickScore(current, products) >= 0.5 && matchCatalogQuickScore(next, products) >= 0.5;

      const shouldSplit =
        !combinedMatchesSingleProduct &&
        (isMetaRight || (!isModifierRight && (rightStartsQty || bothMatchProducts)));

      if (shouldSplit) {
        if (current) result.push(current);
        current = next;
      } else {
        current = `${current}${sep}${next}`.trim();
      }
    }
    if (current) result.push(current);
  }

  return result.filter(Boolean);
}

function stripPricesFromItemFragment(text: string): string {
  return text
    .replace(/\(\s*(?:r\$\s*)?\d{1,4}(?:[.,]\d{2})?\s*\)/gi, ' ')
    .replace(/\b(?:r\$\s*\d+(?:[.,]\d{1,2})?|\d+,\d{2}(?:\s*(?:reais|cada|un))?)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractQuantityAndCore(rawFragment: string): { quantity: number; core: string; baseHint?: string; halfNote?: string } {
  let working = stripPricesFromItemFragment(rawFragment);
  let quantity = 1;
  let halfNote: string | undefined;

  // 1. Half-and-half check: "1 pizza G metade calabresa metade mussarela" or "1/2 calabresa 1/2 mussarela"
  const halfMatch = /^(?:(\d{1,2})\s*x?\s+)?(.*?)\b(?:1\/2|metade|meia)\s+(.+?)\s+(?:(?:e\s+)?(?:1\/2|metade|meia))\s+(.+)$/i.exec(working);
  if (halfMatch) {
    if (halfMatch[1]) {
      quantity = Math.max(1, Math.min(99, parseInt(halfMatch[1], 10) || 1));
    }
    const base = (halfMatch[2] || '').trim();
    const firstHalf = halfMatch[3].trim();
    const secondHalf = halfMatch[4].trim();
    halfNote = `Meio a meio: ${firstHalf} / ${secondHalf}`;
    working = [base, firstHalf, secondHalf].filter(Boolean).join(' ');
    return { quantity, core: working, baseHint: base || undefined, halfNote };
  }

  // 2. Single half portion: "meia calabresa" or "1/2 porcao batata"
  const singleHalf = /^(?:1\/2|meia)\s+(?!duzia|dúzia)(.+)$/i.exec(working);
  if (singleHalf) {
    halfNote = 'Meia porção';
    return { quantity: 1, core: singleHalf[1].trim(), halfNote };
  }

  // 3. Number words at start: "dois x-tudo", "uma coca 2l", "meia duzia de brigadeiros"
  const meiaDuzia = /^meia\s+d[uú]zia(?:\s+de)?\s+(.+)$/i.exec(working);
  if (meiaDuzia) {
    return { quantity: 6, core: meiaDuzia[1].trim() };
  }

  const wordMatch = /^(um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez)\b(?:\s+(?:unidades?|unid|und|un|pe[cç]as?|p[cç]s?|x))?(?:\s+de\b)?\s+(.+)$/i.exec(working);
  if (wordMatch) {
    const wordKey = normalizeText(wordMatch[1]);
    quantity = NUMBER_WORDS[wordKey] || 1;
    working = wordMatch[2].trim();
    return { quantity, core: working };
  }

  // 4. Leading numeric quantity: "2 x-tudo", "2x x-tudo", "2 un de buquê"
  const leadingQty = /^(\d{1,2})\s*(?:(x\b|unid(?:ades?)?\b|und?\b|p[cç]s?\b|pe[cç]as?\b|kits?\b|cxs?\b|caixas?\b)|(?=\s))(?:\s+de\b)?\s*(.+)$/i.exec(working);
  if (leadingQty) {
    const num = parseInt(leadingQty[1], 10);
    const hasUnitMarker = Boolean(leadingQty[2]);
    const rest = (leadingQty[3] || '').trim();
    if (num >= 1 && num <= 99 && rest && (hasUnitMarker || !NON_QUANTITY_UNIT_RE.test(rest))) {
      quantity = num;
      working = rest;
      return { quantity, core: working };
    }
  }

  // 5. Trailing quantity: "x-tudo (2)", "x-tudo x2", "x-tudo 2x"
  const trailingQty = /^(.+?)\s*(?:\((\d{1,2})\)|[x×]\s*(\d{1,2})|(\d{1,2})\s*[x×])$/i.exec(working);
  if (trailingQty) {
    const num = parseInt(trailingQty[2] || trailingQty[3] || trailingQty[4], 10);
    if (num >= 1 && num <= 99) {
      quantity = num;
      working = trailingQty[1].trim();
    }
  }

  return { quantity, core: working, halfNote };
}

function extractModifiersAndCleanProductText(core: string): { productSearchText: string; modifiers: string[] } {
  const modifiers: string[] = [];
  let remaining = core.trim();

  // Extract parenthetical observations like "(bem passado)" or "(sem cebola)"
  remaining = remaining.replace(/\(([^)]+)\)/g, (_full, inner: string) => {
    const trimmed = inner.trim();
    if (trimmed && !/^\d{1,2}$/.test(trimmed)) modifiers.push(trimmed);
    return ' ';
  });

  // Extract explicit modification clauses in order
  const modifierRegex = /\b(sem\s+[^,+;]+|s\/\s*[^,+;]+|tirar\s+[^,+;]+|tira\s+[^,+;]+|retirar\s+[^,+;]+|nao\s+colocar\s+[^,+;]+|não\s+colocar\s+[^,+;]+|add\s+[^,+;]+|adicionar\s+[^,+;]+|adicional(?:\s+de)?\s+[^,+;]+|extra(?:\s+de)?\s+[^,+;]+|com\s+(?:extra|bastante|pouco|borda|cheddar|catupiry|bacon|ovo|milho|batata|queijo|presunto|calabresa|azeitona|oregano|orégano|cartao|cartão|embalagem|laco|laço)[^,;]*|bem passad[oa]|mal passad[oa]|ao ponto|para presente|embrulhar(?:\s+para\s+presente)?|mensagem\s*:\s*[^;\n]+|cor\s+[a-zà-ÿ]+)\b/gi;

  remaining = remaining.replace(modifierRegex, (match) => {
    modifiers.push(match.trim());
    return ' ';
  });

  // Also capture "+ bacon", "+ cheddar"
  remaining = remaining.replace(/\s+\+\s*([^,+;]+)/g, (_full, addon: string) => {
    const trimmed = addon.trim();
    if (trimmed) modifiers.push(`+ ${trimmed}`);
    return ' ';
  });

  const productSearchText = remaining
    .replace(/\s*[,+]\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    productSearchText: productSearchText || core,
    modifiers,
  };
}

function detectSizeTokens(text: string): string[] {
  const norm = normalizeText(text);
  const tokens = new Set(norm.split(' ').filter(Boolean));
  const found: string[] = [];
  for (const hint of SIZE_HINTS) {
    if (hint.aliases.some((alias) => tokens.has(alias) || norm.includes(` ${alias} `) || norm.endsWith(` ${alias}`))) {
      found.push(hint.token);
    }
  }
  return found;
}

function scoreProductCandidate(queryText: string, product: ParserCatalogProduct): number {
  const qNorm = normalizeText(queryText);
  const pNorm = normalizeText(product.name);
  if (!qNorm || !pNorm) return 0;

  // 1. Internal code exact match
  if (product.internalCode && normalizeText(product.internalCode) === qNorm) {
    return 1.0;
  }

  // 2. Exact normalized or compact match
  const qComp = compactText(queryText);
  const pComp = compactText(product.name);
  if (qNorm === pNorm) return 1.0;
  if (qComp === pComp) return 0.96;

  // 3. Substring containment when reasonably specific
  let containmentBonus = 0;
  if (qComp.length >= 4 && (pComp.includes(qComp) || qComp.includes(pComp))) {
    containmentBonus = 0.14;
  }

  // 4. Token-level similarity with synonym expansion
  const qRawTokens = tokenize(queryText);
  const pRawTokens = tokenize(product.name);
  const optionTokens = (product.optionGroups || [])
    .filter((group) => group.active && group.name !== PARTY_CONFIG_GROUP)
    .flatMap((group) => group.items.filter((item) => item.active).flatMap((item) => tokenize(item.name)));
  const qExpanded = expandTokens(qRawTokens);
  const pExpanded = expandTokens(pRawTokens);
  const pWithOptionsExpanded = expandTokens([...pRawTokens, ...optionTokens]);

  if (!qRawTokens.length || !pRawTokens.length) return containmentBonus;

  let queryCoverage = 0;
  for (const qt of qRawTokens) {
    const qtWithSyns = expandTokens([qt]);
    let best = 0;
    for (const qCandidate of qtWithSyns) {
      for (const pt of pWithOptionsExpanded) {
        best = Math.max(best, tokenSimilarity(qCandidate, pt));
      }
    }
    queryCoverage += best;
  }
  queryCoverage /= qRawTokens.length;

  let productCoverage = 0;
  for (const pt of pRawTokens) {
    const ptWithSyns = expandTokens([pt]);
    let best = 0;
    for (const pCandidate of ptWithSyns) {
      for (const qt of qExpanded) {
        best = Math.max(best, tokenSimilarity(pCandidate, qt));
      }
    }
    productCoverage += best;
  }
  productCoverage /= pRawTokens.length;

  // 5. Size alignment bonus/penalty (crucial for distinguishing "Coca 350ml" vs "Coca 2L" or "Pizza M" vs "Pizza G")
  const qSizes = detectSizeTokens(queryText);
  const pSizes = detectSizeTokens(product.name);
  let sizeDelta = 0;
  if (qSizes.length && pSizes.length) {
    const matchesSize = qSizes.some((size) => pSizes.includes(size));
    sizeDelta = matchesSize ? 0.16 : -0.18;
  } else if (qSizes.length && !pSizes.length && product.optionGroups?.length) {
    // Product may hold sizes inside optionGroups
    const hasOptionSize = product.optionGroups.some((g) =>
      g.active && g.items.some((opt) => opt.active && qSizes.some((size) => detectSizeTokens(opt.name).includes(size))),
    );
    if (hasOptionSize) sizeDelta = 0.08;
  }

  const baseScore = queryCoverage * 0.62 + productCoverage * 0.38 + containmentBonus + sizeDelta;
  return Math.max(0, Math.min(0.99, baseScore));
}

function matchProductOptions(
  product: ParserCatalogProduct,
  fullItemText: string,
  modifiers: string[],
): {
  options: ManualOrderItemInput['options'];
  optionLabels: string[];
  unmatchedModifiers: string[];
  optionsDelta: number;
  assumedRequiredGroup: boolean;
} {
  const activeGroups = (product.optionGroups || []).filter(
    (group) => group.active && group.name !== PARTY_CONFIG_GROUP,
  );
  if (!activeGroups.length) {
    return {
      options: [],
      optionLabels: [],
      unmatchedModifiers: modifiers,
      optionsDelta: 0,
      assumedRequiredGroup: false,
    };
  }

  const options: ManualOrderItemInput['options'] = [];
  const optionLabels: string[] = [];
  const consumedModifiers = new Set<number>();
  let optionsDelta = 0;
  let assumedRequiredGroup = false;

  const fullNorm = normalizeText(fullItemText);
  const fullSizes = detectSizeTokens(fullItemText);

  for (const group of activeGroups) {
    const activeItems = group.items.filter((item) => item.active);
    if (!activeItems.length) continue;

    const matchedInGroup: Array<{ item: (typeof activeItems)[number]; score: number }> = [];

    for (const item of activeItems) {
      const itemNorm = normalizeText(item.name);
      const itemTokens = expandTokens(tokenize(item.name));
      const itemSizes = detectSizeTokens(item.name);

      let score = 0;
      if (fullNorm.includes(itemNorm)) {
        score = 1.0;
      } else if (itemSizes.length && fullSizes.some((size) => itemSizes.includes(size))) {
        score = 0.92;
      } else {
        // Check modifiers & full text tokens
        const searchSources = [fullItemText, ...modifiers];
        for (let mIdx = 0; mIdx < searchSources.length; mIdx += 1) {
          const srcTokens = expandTokens(tokenize(searchSources[mIdx]));
          if (!itemTokens.length || !srcTokens.length) continue;
          let hits = 0;
          for (const it of itemTokens) {
            let best = 0;
            for (const st of srcTokens) best = Math.max(best, tokenSimilarity(it, st));
            hits += best;
          }
          const cand = hits / itemTokens.length;
          if (cand >= 0.72) {
            score = Math.max(score, cand);
            if (mIdx > 0) consumedModifiers.add(mIdx - 1);
          }
        }
      }

      if (score >= 0.72) {
        matchedInGroup.push({ item, score });
      }
    }

    matchedInGroup.sort((a, b) => b.score - a.score);
    const maxChoices = Math.max(1, group.maxChoices || 1);
    const chosen = matchedInGroup.slice(0, maxChoices).map((entry) => entry.item);

    // Ensure required choices are satisfied so createManualOrder never fails validation
    if (group.minChoices > 0 && chosen.length < group.minChoices) {
      const chosenIds = new Set(chosen.map((c) => c.id));
      for (const fallback of activeItems) {
        if (chosen.length >= group.minChoices) break;
        if (!chosenIds.has(fallback.id)) {
          chosen.push(fallback);
          chosenIds.add(fallback.id);
        }
      }
      if (activeItems.length > group.minChoices) {
        assumedRequiredGroup = true;
      }
    }

    for (const choice of chosen) {
      options.push({ groupId: group.id, itemId: choice.id, quantity: 1 });
      optionLabels.push(choice.name);
      optionsDelta += Number(choice.priceDelta || 0);
    }
  }

  const unmatchedModifiers = modifiers.filter((_, index) => !consumedModifiers.has(index));
  return { options, optionLabels, unmatchedModifiers, optionsDelta, assumedRequiredGroup };
}

function buildItemNotes(unmatchedModifiers: string[], halfNote?: string): string | undefined {
  const parts = [halfNote, ...unmatchedModifiers].filter((part): part is string => Boolean(part && part.trim()));
  if (!parts.length) return undefined;
  return [...new Set(parts)].join(', ');
}

function generateId(index: number): string {
  return `wa-item-${index + 1}`;
}

export function parseWhatsAppOrder(
  rawText: string,
  products: ParserCatalogProduct[],
  knownCustomers: KnownCustomerRef[] = [],
): ParsedWhatsAppOrder {
  const activeProducts = products.filter((product) => product.active);
  const cleaned = cleanWhatsAppRawText(rawText);

  let customerPhone = cleaned.headerCustomerPhone || extractPhoneFromText(cleaned.cleanedText);
  let customerName = extractExplicitCustomerName(cleaned.cleanedText) || cleaned.headerCustomerName;
  let matchedCustomerId: string | undefined;

  if (customerPhone) {
    const targetDigits = normalizePhoneDigits(customerPhone);
    const match = knownCustomers.find((customer) => {
      const digits = normalizePhoneDigits(customer.phone || '');
      return digits.length >= 8 && (digits === targetDigits || digits.endsWith(targetDigits.slice(-8)) || targetDigits.endsWith(digits.slice(-8)));
    });
    if (match) {
      matchedCustomerId = match.id;
      if (!customerName || isIgnoredSenderLabel(customerName)) {
        customerName = match.name;
      }
    }
  } else if (customerName) {
    const targetNorm = normalizeText(customerName);
    const match = knownCustomers.find((customer) => normalizeText(customer.name) === targetNorm);
    if (match) {
      matchedCustomerId = match.id;
      if (match.phone) customerPhone = formatPhoneDisplay(match.phone);
    }
  }

  let fulfillment: 'delivery' | 'pickup' = 'pickup';
  let fulfillmentExplicit = false;
  let paymentMethod: PaymentMethod | undefined;
  let needsChange = false;
  let changeFor: number | undefined;
  let scheduleHint: string | undefined;
  const addressParts: string[] = [];
  const itemFragments: string[] = [];
  const extraNotes: string[] = [];

  for (const line of cleaned.lines) {
    if (isCustomerMetaLine(line)) continue;

    // Extract clauses from the line
    const clauses = splitOrderClauses(line, activeProducts);
    for (const clause of clauses) {
      if (!clause || isGreetingOrFiller(clause) || isCustomerMetaLine(clause)) continue;

      const norm = normalizeText(clause);

      // Schedule hint detection
      const schedMatch = /\b(para\s+(?:hoje|amanha|amanhã)|(?:hoje|amanha|amanhã)\s+(?:as|às)\s+\d{1,2}(?:h|:\d{2})?|(?:as|às)\s+\d{1,2}(?:h|:\d{2})|dia\s+\d{1,2}\/\d{1,2}|o mais rapido possivel|o mais rápido possível)\b/i.exec(clause);
      if (schedMatch && !scheduleHint) {
        scheduleHint = schedMatch[1].trim();
      }
      if (isScheduleOnlyClause(clause)) continue;

      // Payment / change extraction
      const trocoMatch = /troco\s*(?:para|pra|p\/|de)?\s*(?:r\$\s*)?(\d+(?:[.,]\d{1,2})?)/i.exec(clause);
      if (trocoMatch) {
        const parsedTroco = parseFloat(trocoMatch[1].replace(',', '.'));
        if (Number.isFinite(parsedTroco) && parsedTroco > 0) {
          paymentMethod = 'cash';
          needsChange = true;
          changeFor = parsedTroco;
        }
      }
      if (/(?:sem troco|n[aã]o precisa(?: de)? troco|valor exato)/i.test(clause)) {
        needsChange = false;
        changeFor = undefined;
      }

      if (isPaymentClause(clause)) {
        if (/\bpix\b/.test(norm)) paymentMethod = 'pix';
        else if (/\b(?:dinheiro|especie|troco|nota)\b/.test(norm)) paymentMethod = 'cash';
        else if (/\b(?:cartao|credito|debito|maquininha|maquineta)\b/.test(norm)) paymentMethod = 'card';
        else if (/\b(?:combinar|pagar na loja|pagar depois)\b/.test(norm)) paymentMethod = 'confirm';
        continue;
      }

      // Fulfillment + Address
      if (isAddressClause(clause)) {
        const cleanAddr = clause
          .replace(/^(?:endere[çc]o(?:\s+de\s+entrega)?|end\.?|entregar\s+em|entrega(?:\s+no|\s+na)?|local\s+de\s+entrega|meu\s+endere[çc]o)\s*[:\-]?\s*/i, '')
          .trim();
        if (cleanAddr) addressParts.push(cleanAddr);
        fulfillment = 'delivery';
        fulfillmentExplicit = true;
        continue;
      }

      if (isFulfillmentOnlyClause(clause)) {
        if (/\b(?:entrega|delivery|entregar)\b/.test(norm)) {
          fulfillment = 'delivery';
          fulfillmentExplicit = true;
        } else if (/\b(?:retirada|retirar|buscar|pegar|balcao|retiro)\b/.test(norm)) {
          fulfillment = 'pickup';
          fulfillmentExplicit = true;
        }
        continue;
      }

      // Check inline delivery/pickup keywords inside mixed clauses (e.g. "retirada no balcão", "para entrega")
      let cleanedItemClause = clause;
      if (/\b(?:para entrega|delivery)\b/i.test(cleanedItemClause)) {
        fulfillment = 'delivery';
        fulfillmentExplicit = true;
        cleanedItemClause = cleanedItemClause.replace(/\b(?:para\s+)?(?:entrega|delivery)\b/gi, '').trim();
      } else if (/\b(?:para retirar|para retirada|vou buscar|no balcao|no balcão)\b/i.test(cleanedItemClause)) {
        fulfillment = 'pickup';
        fulfillmentExplicit = true;
        cleanedItemClause = cleanedItemClause.replace(/\b(?:para\s+)?(?:retirar|retirada|vou buscar|no balc[aã]o)\b/gi, '').trim();
      }

      if (cleanedItemClause && !isGreetingOrFiller(cleanedItemClause)) {
        itemFragments.push(cleanedItemClause);
      }
    }
  }

  // Fallback whole-text payment scan if missed in clause separation
  if (!paymentMethod) {
    const allNorm = normalizeText(cleaned.cleanedText);
    if (/\bpix\b/.test(allNorm)) paymentMethod = 'pix';
    else if (/\b(?:dinheiro|especie|troco para|troco pra)\b/.test(allNorm)) paymentMethod = 'cash';
    else if (/(?:cartao de credito|cartao de debito|no cartao|maquininha|maquineta)/.test(allNorm)) paymentMethod = 'card';
  }

  // Match each item fragment against the store catalog
  const parsedItems: ParsedOrderItem[] = [];
  for (let idx = 0; idx < itemFragments.length; idx += 1) {
    const rawFragment = itemFragments[idx];
    const { quantity, core, baseHint, halfNote } = extractQuantityAndCore(rawFragment);
    const directBest = activeProducts.reduce((max, p) => Math.max(max, scoreProductCandidate(core, p)), 0);
    const extracted =
      directBest >= 0.85
        ? { productSearchText: core, modifiers: [] as string[] }
        : extractModifiersAndCleanProductText(core);
    const { productSearchText, modifiers } = extracted;

    const scored = activeProducts
      .map((product) => ({
        product,
        score: Math.max(
          scoreProductCandidate(productSearchText, product),
          baseHint ? scoreProductCandidate(baseHint, product) : 0,
        ),
      }))
      .filter((entry) => entry.score >= 0.45)
      .sort((a, b) => b.score - a.score);

    const best = scored[0];
    const second = scored[1];
    const alternatives: ParsedOrderItemAlternative[] = scored.slice(0, 4).map((entry) => ({
      productId: entry.product.id,
      productName: entry.product.name,
      unitPrice: roundMoneyValue(entry.product.promotionalPrice ?? entry.product.price),
      score: Math.round(entry.score * 100) / 100,
    }));

    if (!best || best.score < 0.5) {
      // Unmatched fragment (could be a free-text note or unrecognized item)
      parsedItems.push({
        id: generateId(idx),
        rawFragment,
        quantity,
        unitPrice: 0,
        options: [],
        optionLabels: [],
        notes: buildItemNotes(modifiers, halfNote),
        confidence: 'unmatched',
        matchReason: 'Não encontrado no catálogo',
        alternatives,
      });
      continue;
    }

    const matchedOptions = matchProductOptions(best.product, `${core} ${modifiers.join(' ')}`, modifiers);
    const basePrice = best.product.promotionalPrice ?? best.product.price;
    const unitPrice = roundMoneyValue(basePrice + matchedOptions.optionsDelta);
    const itemNotes = buildItemNotes(matchedOptions.unmatchedModifiers, halfNote);

    const isAmbiguous =
      Boolean(second && best.score - second.score < 0.14 && second.score >= 0.52) ||
      best.score < 0.72 ||
      matchedOptions.assumedRequiredGroup;

    let matchReason = 'Produto identificado no catálogo';
    if (matchedOptions.assumedRequiredGroup) {
      matchReason = 'Opções obrigatórias preenchidas — confira';
    } else if (second && best.score - second.score < 0.14 && second.score >= 0.52) {
      matchReason = 'Mais de um produto parecido encontrado';
    } else if (best.score < 0.72) {
      matchReason = 'Nome parecido — confirme se é este';
    }

    parsedItems.push({
      id: generateId(idx),
      rawFragment,
      quantity,
      productId: best.product.id,
      productName: best.product.name,
      unitPrice,
      options: matchedOptions.options,
      optionLabels: matchedOptions.optionLabels,
      notes: itemNotes,
      confidence: isAmbiguous ? 'medium' : 'high',
      matchReason,
      alternatives,
    });
  }

  // Merge duplicate matched items only when they share the exact same productId, options, and notes
  const mergedItems: ParsedOrderItem[] = [];
  for (const item of parsedItems) {
    if (!item.productId) {
      mergedItems.push(item);
      continue;
    }
    const optKey = JSON.stringify(item.options);
    const existing = mergedItems.find(
      (candidate) =>
        candidate.productId === item.productId &&
        JSON.stringify(candidate.options) === optKey &&
        (candidate.notes || '') === (item.notes || ''),
    );
    if (existing) {
      existing.quantity = Math.min(99, existing.quantity + item.quantity);
    } else {
      mergedItems.push(item);
    }
  }

  const addressText = addressParts.length ? [...new Set(addressParts)].join(' · ') : undefined;
  const compiledNotes = buildCompiledOrderNotes({
    addressText,
    needsChange,
    changeFor,
    scheduleHint,
    items: mergedItems,
    extraNotes,
  });

  const officialSubtotal = roundMoneyValue(
    mergedItems.reduce((sum, item) => sum + (item.productId ? item.unitPrice * item.quantity : 0), 0),
  );

  return {
    rawText,
    cleanedText: cleaned.cleanedText,
    customerName: customerName?.trim() || undefined,
    customerPhone: customerPhone?.trim() || undefined,
    matchedCustomerId,
    fulfillment,
    fulfillmentExplicit,
    addressText,
    paymentMethod,
    needsChange,
    changeFor,
    scheduleHint,
    items: mergedItems,
    extraNotes,
    compiledNotes,
    officialSubtotal,
  };
}

export function buildCompiledOrderNotes(input: {
  addressText?: string;
  needsChange?: boolean;
  changeFor?: number;
  scheduleHint?: string;
  items: Array<Pick<ParsedOrderItem, 'productId' | 'productName' | 'quantity' | 'notes' | 'rawFragment'>>;
  extraNotes?: string[];
}): string {
  const lines: string[] = [];
  if (input.addressText) lines.push(`Endereço: ${input.addressText}`);
  if (input.needsChange && input.changeFor) {
    lines.push(`Troco para R$ ${input.changeFor.toFixed(2).replace('.', ',')}`);
  }
  if (input.scheduleHint) lines.push(`Horário pedido: ${input.scheduleHint}`);

  for (const item of input.items) {
    if (item.productId && item.notes) {
      lines.push(`${item.quantity}x ${item.productName}: ${item.notes}`);
    } else if (!item.productId && item.rawFragment) {
      lines.push(`Observação/item: ${item.rawFragment}`);
    }
  }

  if (input.extraNotes?.length) {
    for (const note of input.extraNotes) {
      if (note.trim()) lines.push(note.trim());
    }
  }

  return lines.join('\n').slice(0, 500);
}
