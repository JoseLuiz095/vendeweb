export function isExpressPickupMode({
  identifiedByQr,
  fulfillment,
  hasSelectedPoint,
}: {
  identifiedByQr: boolean;
  fulfillment: 'delivery' | 'pickup';
  hasSelectedPoint: boolean;
}): boolean {
  return Boolean(identifiedByQr && fulfillment === 'pickup' && hasSelectedPoint);
}

export function canFastTrackExpressStep({
  expressMode,
  customerName,
  customerPhone,
  scheduleRequired,
  flexibleTimingRequired,
  pointInsufficientCount,
}: {
  expressMode: boolean;
  customerName: string;
  customerPhone: string;
  scheduleRequired: boolean;
  flexibleTimingRequired: boolean;
  pointInsufficientCount: number;
}): boolean {
  if (!expressMode || scheduleRequired || flexibleTimingRequired || pointInsufficientCount > 0) {
    return false;
  }
  const phoneDigits = customerPhone.replace(/\D/g, '');
  return customerName.trim().length >= 2 && phoneDigits.length >= 10 && phoneDigits.length <= 15;
}

export function buildPresencialPitch({
  pointName,
  pixEnabled,
}: {
  pointName?: string;
  pixEnabled?: boolean;
}): {
  badge: string;
  headline: string;
  subline: string;
  steps: [string, string, string];
} {
  const locationLabel = pointName?.trim() ? ` em ${pointName.trim()}` : '';
  return {
    badge: 'COMPRA EXPRESSA NO PONTO',
    headline: `Compra rápida${locationLabel} · ${pixEnabled === false ? 'total somado na hora' : 'Pix com valor exato'}`,
    subline: pixEnabled === false
      ? 'Escolha os itens, confira o total somado automaticamente e finalize em segundos.'
      : 'Sem somar itens nem digitar chave Pix: o sistema soma tudo e gera o Pix pronto para pagar.',
    steps: [
      'Aponte a câmera e toque nos produtos',
      'O sistema soma tudo automaticamente',
      pixEnabled === false ? 'Finalize e siga a orientação da loja' : 'Pague o Pix com valor exato sem digitar chave',
    ],
  };
}
