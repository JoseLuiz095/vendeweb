import type { ExternalModel } from './externalModels';

export type LicenseRiskLevel =
  | 'allowed_public_domain'
  | 'allowed_with_attribution'
  | 'requires_commercial_membership'
  | 'non_commercial_prohibited'
  | 'unknown';

export type LicenseAssessment = {
  level: LicenseRiskLevel;
  badge: string;
  tone: 'green' | 'amber' | 'red' | 'muted';
  headline: string;
  explanation: string;
  suggestedPermission: 'confirmed' | 'unknown' | 'prohibited';
  requiresAttribution: boolean;
  requiresPaidMembershipProof: boolean;
  blocksModification: boolean;
};

export function assessModelLicense(licenseName: string): LicenseAssessment {
  const raw = (licenseName || '').trim();
  const normalized = raw.toLowerCase().replace(/[\s_-]+/g, ' ').trim();

  if (!normalized) {
    return {
      level: 'unknown',
      badge: 'Licença não informada',
      tone: 'muted',
      headline: 'Confira a licença na página do modelo antes de vender',
      explanation:
        'Sem o nome da licença, não é seguro publicar. Abra o modelo no MakerWorld, confirme se permite venda física e preencha os dados abaixo.',
      suggestedPermission: 'unknown',
      requiresAttribution: false,
      requiresPaidMembershipProof: false,
      blocksModification: false,
    };
  }

  if (/\b(cc0|cc 0|public domain|dom[ií]nio p[uú]blico)\b/i.test(normalized)) {
    return {
      level: 'allowed_public_domain',
      badge: 'Domínio Público (CC0)',
      tone: 'green',
      headline: 'Venda física permitida sem restrição comercial',
      explanation:
        'O criador liberou o modelo em domínio público (CC0). Você ainda deve usar fotos reais tiradas por você e revisar o preço antes de publicar.',
      suggestedPermission: 'confirmed',
      requiresAttribution: false,
      requiresPaidMembershipProof: false,
      blocksModification: false,
    };
  }

  if (
    /\b(by nc(?: sa| nd)?|nc sa|nc nd|nc|non ?commercial|n[aã]o comercial|personal use only|uso pessoal)\b/i.test(
      normalized,
    )
  ) {
    return {
      level: 'non_commercial_prohibited',
      badge: 'Uso Não Comercial (Proibido vender)',
      tone: 'red',
      headline: 'Risco jurídico: esta licença proíbe venda das peças impressas',
      explanation:
        'Licenças Não Comerciais (NC) proíbem vender impressões mesmo alterando nome, cor, escala ou tirando fotos próprias. Só venda se obtiver autorização direta por escrito do criador.',
      suggestedPermission: 'prohibited',
      requiresAttribution: true,
      requiresPaidMembershipProof: false,
      blocksModification: /\bnd\b|no ?derivatives/i.test(normalized),
    };
  }

  if (
    /\b(standard digital(?: file)? license|sdfl(?: c)?|makerworld exclusive|exclusive model)\b/i.test(
      normalized,
    )
  ) {
    return {
      level: 'requires_commercial_membership',
      badge: 'Exige Assinatura Comercial',
      tone: 'amber',
      headline: 'Atenção: exige licença comercial ativa do criador',
      explanation:
        'A Standard Digital File License permite apenas uso pessoal por padrão. Para vender legalmente, assine o Commercial License Membership do criador (MakerWorld, Patreon ou Thangs), informe o link da assinatura e defina uma data de revisão.',
      suggestedPermission: 'unknown',
      requiresAttribution: true,
      requiresPaidMembershipProof: true,
      blocksModification: true,
    };
  }

  if (/\b(by nd|cc by nd|no ?derivatives|sem deriva[cç][oõ]es)\b/i.test(normalized)) {
    return {
      level: 'allowed_with_attribution',
      badge: 'CC BY-ND · Venda com crédito (sem alterar)',
      tone: 'green',
      headline: 'Venda física permitida sem modificar a geometria do modelo',
      explanation:
        'A licença permite vender cópias impressas sem alterações no arquivo original, desde que dê crédito ao autor e use fotos reais da sua oficina.',
      suggestedPermission: 'confirmed',
      requiresAttribution: true,
      requiresPaidMembershipProof: false,
      blocksModification: true,
    };
  }

  if (/\b(by sa|cc by sa|share ?alike)\b/i.test(normalized)) {
    return {
      level: 'allowed_with_attribution',
      badge: 'CC BY-SA · Venda com crédito',
      tone: 'green',
      headline: 'Venda física permitida com crédito obrigatório ao autor',
      explanation:
        'Você pode vender as peças impressas dando crédito ao criador. Se criar um remix digital do arquivo, precisará compartilhá-lo sob a mesma licença (ShareAlike).',
      suggestedPermission: 'confirmed',
      requiresAttribution: true,
      requiresPaidMembershipProof: false,
      blocksModification: false,
    };
  }

  if (/\b(cc by|creative commons attribution|by 4\.?0|by 3\.?0)\b/i.test(normalized)) {
    return {
      level: 'allowed_with_attribution',
      badge: 'CC BY · Venda com crédito',
      tone: 'green',
      headline: 'Venda física permitida com atribuição ao criador',
      explanation:
        'Você pode imprimir e vender livremente dando crédito ao autor na descrição e utilizando apenas fotos reais produzidas por você.',
      suggestedPermission: 'confirmed',
      requiresAttribution: true,
      requiresPaidMembershipProof: false,
      blocksModification: false,
    };
  }

  if (
    /\b(commercial license membership|commercial membership|assinatura comercial|autoriza[cç][aã]o comercial|patreon|thangs)\b/i.test(
      normalized,
    )
  ) {
    return {
      level: 'requires_commercial_membership',
      badge: 'Assinatura / Autorização Comercial',
      tone: 'amber',
      headline: 'Confirme a vigência e informe o comprovante da autorização',
      explanation:
        'Licenças comerciais por assinatura exigem comprovante ativo (link do perfil comercial ou contrato) e acompanhamento da data de validade.',
      suggestedPermission: 'unknown',
      requiresAttribution: true,
      requiresPaidMembershipProof: true,
      blocksModification: false,
    };
  }

  return {
    level: 'unknown',
    badge: 'Licença personalizada / revisar',
    tone: 'muted',
    headline: 'Leia os termos exatos antes de liberar a venda',
    explanation:
      'Não foi possível classificar automaticamente esta licença. Confira se o autor autoriza venda física, guarde o link da autorização e mantenha o crédito na descrição.',
    suggestedPermission: 'unknown',
    requiresAttribution: true,
    requiresPaidMembershipProof: false,
    blocksModification: false,
  };
}

export function buildAttributionText(input: {
  author?: string;
  licenseName?: string;
  sourceUrl?: string;
}): string {
  const author = (input.author || '').trim();
  const license = (input.licenseName || '').trim();
  const source = (input.sourceUrl || '').trim();
  if (!author && !license && !source) return '';
  const parts: string[] = [];
  if (author) parts.push(`Modelo 3D criado por ${author}`);
  else parts.push('Modelo 3D de terceiro');
  if (license) parts.push(`sob licença ${license}`);
  let sentence = parts.join(' ') + '.';
  if (source) sentence += ` Origem: ${source}.`;
  return sentence;
}

export type ComplianceCheckItem = {
  id: 'source' | 'license' | 'attribution' | 'own_images' | 'price';
  label: string;
  ok: boolean;
  detail: string;
};

export function evaluateExternalCompliance(
  model: Pick<
    ExternalModel,
    | 'source_url'
    | 'author'
    | 'license_name'
    | 'permission'
    | 'evidence_url'
    | 'attribution'
    | 'own_images'
    | 'price_reviewed'
    | 'next_review_on'
  >,
  hasUploadedImage: boolean,
): {
  readyToPublish: boolean;
  expiredReview: boolean;
  items: ComplianceCheckItem[];
  completedCount: number;
} {
  const assessment = assessModelLicense(model.license_name);
  const validSource = /^https:\/\/makerworld\.com\/(?:[a-z]{2}\/)?models\/\d+(?:[-/]|$)/i.test(
    (model.source_url || '').trim(),
  );
  const validEvidence = /^https:\/\/[^ /]+\//.test((model.evidence_url || '').trim());
  const licenseConfirmed =
    model.permission === 'confirmed' &&
    Boolean((model.author || '').trim()) &&
    Boolean((model.license_name || '').trim()) &&
    validEvidence;
  const hasAttribution = Boolean((model.attribution || '').trim());
  const attributionOk = !assessment.requiresAttribution || hasAttribution;
  const ownImagesOk = Boolean(model.own_images) && hasUploadedImage;
  const priceOk = Boolean(model.price_reviewed);
  const today = new Date().toLocaleDateString('en-CA');
  const expiredReview = Boolean(model.next_review_on && model.next_review_on <= today);

  const items: ComplianceCheckItem[] = [
    {
      id: 'source',
      label: 'Link oficial do modelo rastreado',
      ok: validSource,
      detail: validSource
        ? 'Origem MakerWorld vinculada.'
        : 'Informe o link HTTPS oficial do modelo no MakerWorld.',
    },
    {
      id: 'license',
      label: 'Permissão comercial e comprovante confirmados',
      ok: licenseConfirmed,
      detail:
        model.permission === 'prohibited'
          ? 'Marcado como proibido para uso comercial.'
          : licenseConfirmed
            ? `Licença confirmada (${model.license_name.trim()}).`
            : 'Confirme criador, licença comercial válida e link da autorização/assinatura.',
    },
    {
      id: 'attribution',
      label: 'Crédito ao criador na descrição',
      ok: attributionOk,
      detail: hasAttribution
        ? 'Crédito preenchido para o cliente e registro da loja.'
        : assessment.requiresAttribution
          ? 'Preencha o crédito ao autor exigido pela licença.'
          : 'Opcional nesta licença (CC0), mas recomendado.',
    },
    {
      id: 'own_images',
      label: 'Foto própria real (sem imagens copiadas)',
      ok: ownImagesOk,
      detail: ownImagesOk
        ? 'Foto própria enviada e declarada.'
        : !hasUploadedImage
          ? 'Envie ao menos 1 foto tirada da peça real impressa na sua oficina.'
          : 'Confirme a declaração de uso exclusivo de fotos próprias.',
    },
    {
      id: 'price',
      label: 'Preço unitário revisado',
      ok: priceOk,
      detail: priceOk
        ? 'Preço por unidade conferido.'
        : 'Defina e marque que revisou o preço de venda.',
    },
  ];

  const completedCount = items.filter((item) => item.ok).length;
  const readyToPublish = validSource && licenseConfirmed && attributionOk && ownImagesOk && priceOk;
  return { readyToPublish, expiredReview, items, completedCount };
}

export const MAKERWORLD_DISCOVERY_CATEGORIES = [
  { id: 'organizers', label: 'Organizadores e Gridfinity', query: 'organizer gridfinity' },
  { id: 'decor', label: 'Vasos e Decoração', query: 'planter vase decor' },
  { id: 'tech', label: 'Suportes e Acessórios Tech', query: 'phone stand headphone holder' },
  { id: 'keychains', label: 'Chaveiros e Brindes', query: 'keychain' },
  { id: 'lamps', label: 'Luminárias e Lithophanes', query: 'lamp shade' },
  { id: 'gaming', label: 'Setup e Acessórios Gamer', query: 'controller stand' },
  { id: 'home', label: 'Casa e Cozinha', query: 'kitchen holder clip' },
  { id: 'articulated', label: 'Articulados e Colecionáveis', query: 'articulated flexi' },
] as const;

export function buildMakerWorldSearchUrl(keyword: string): string {
  const clean = keyword.trim();
  if (!clean) return 'https://makerworld.com/pt/3d-models';
  return `https://makerworld.com/pt/search/models?keyword=${encodeURIComponent(clean)}`;
}

export function buildCommercialRepositoriesUrls(keyword: string): {
  makerworld: string;
  printablesCommercial: string;
  thingiverse: string;
} {
  const clean = keyword.trim();
  return {
    makerworld: buildMakerWorldSearchUrl(clean),
    printablesCommercial: clean
      ? `https://www.printables.com/model?q=${encodeURIComponent(clean)}&licenses=commercial`
      : 'https://www.printables.com/model?licenses=commercial',
    thingiverse: clean
      ? `https://www.thingiverse.com/search?q=${encodeURIComponent(clean)}&type=things&sort=relevant`
      : 'https://www.thingiverse.com/',
  };
}
