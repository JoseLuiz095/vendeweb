import { Document, Image, Page, StyleSheet, Text, View, pdf } from '@react-pdf/renderer';
import QRCode from 'qrcode';
import { buildPixPayloadWithAmount } from './pix';

export type CommercialPdfItem = {
  name: string;
  details?: string;
  quantity: number;
  unitPrice: number;
  total: number;
};

export type CommercialDocumentPdfInput = {
  kind: 'PROPOSTA COMERCIAL' | 'ORDEM DE SERVIÇO' | 'NOTA DE VENDA' | 'ROMANEIO DE CORTE';
  documentNumber: string;
  issuedAt: string;
  validUntil?: string;
  storeName: string;
  storePhone?: string;
  storeCity?: string;
  primaryColor?: string;
  customerName: string;
  customerPhone?: string;
  customerAddress?: string;
  items: CommercialPdfItem[];
  subtotal: number;
  discount?: number;
  total: number;
  paymentTerms?: string;
  warrantyText?: string;
  notes?: string;
  pixConfig?: {
    enabled: boolean;
    receiptMode: 'copy_paste' | 'key';
    copyPaste?: string;
    key?: string;
    receiver?: string;
    city?: string;
  };
};

const money = (v: number) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const styles = StyleSheet.create({
  page: { padding: 30, paddingBottom: 44, fontFamily: 'Helvetica', fontSize: 10, color: '#1f2937', lineHeight: 1.4 },
  header: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 2, paddingBottom: 10, marginBottom: 14 },
  storeTitle: { fontSize: 16, fontFamily: 'Helvetica-Bold' },
  docKind: { fontSize: 12, fontFamily: 'Helvetica-Bold', textAlign: 'right' },
  muted: { fontSize: 9, color: '#4b5563' },
  box: { backgroundColor: '#f9fafb', borderRadius: 4, padding: 10, marginBottom: 12, borderWidth: 1, borderColor: '#e5e7eb' },
  sectionTitle: { fontSize: 10, fontFamily: 'Helvetica-Bold', marginBottom: 4, textTransform: 'uppercase' },
  tableHeader: { flexDirection: 'row', backgroundColor: '#f3f4f6', padding: 6, fontFamily: 'Helvetica-Bold', borderBottomWidth: 1, borderColor: '#d1d5db' },
  tableRow: { flexDirection: 'row', padding: 6, borderBottomWidth: 1, borderColor: '#e5e7eb' },
  colName: { flex: 4 },
  colQty: { flex: 1, textAlign: 'right' },
  colUnit: { flex: 1.5, textAlign: 'right' },
  colTotal: { flex: 1.5, textAlign: 'right' },
  totalsBox: { alignItems: 'flex-end', marginTop: 10, marginBottom: 12 },
  totalLine: { fontSize: 13, fontFamily: 'Helvetica-Bold', marginTop: 4 },
  pixBox: { flexDirection: 'row', gap: 12, alignItems: 'center', borderWidth: 1, borderColor: '#d1d5db', borderRadius: 6, padding: 10, marginTop: 8 },
  qr: { width: 88, height: 88 },
  footer: { position: 'absolute', bottom: 18, left: 30, right: 30, fontSize: 8, color: '#6b7280', textAlign: 'center' },
});

function CommercialDocumentPdf({ data, qrDataUrl, pixPayload }: { data: CommercialDocumentPdfInput; qrDataUrl: string; pixPayload: string }) {
  const accent = data.primaryColor || '#17633D';
  return (
    <Document title={`${data.kind} #${data.documentNumber}`} author={data.storeName}>
      <Page size="A4" style={styles.page}>
        <View style={[styles.header, { borderBottomColor: accent }]}>
          <View>
            <Text style={[styles.storeTitle, { color: accent }]}>{data.storeName}</Text>
            {data.storeCity ? <Text style={styles.muted}>{data.storeCity}</Text> : null}
            {data.storePhone ? <Text style={styles.muted}>WhatsApp: {data.storePhone}</Text> : null}
          </View>
          <View>
            <Text style={[styles.docKind, { color: accent }]}>{data.kind}</Text>
            <Text style={styles.muted}>Nº {data.documentNumber}</Text>
            <Text style={styles.muted}>Emissão: {data.issuedAt}</Text>
            {data.validUntil ? <Text style={styles.muted}>Validade: {data.validUntil}</Text> : null}
          </View>
        </View>

        <View style={styles.box}>
          <Text style={styles.sectionTitle}>Dados do cliente</Text>
          <Text>{data.customerName}</Text>
          {data.customerPhone ? <Text style={styles.muted}>Telefone: {data.customerPhone}</Text> : null}
          {data.customerAddress ? <Text style={styles.muted}>Endereço: {data.customerAddress}</Text> : null}
        </View>

        <View style={styles.tableHeader}>
          <Text style={styles.colName}>Item / Descrição</Text>
          <Text style={styles.colQty}>Qtd</Text>
          <Text style={styles.colUnit}>Unitário</Text>
          <Text style={styles.colTotal}>Total</Text>
        </View>
        {data.items.map((item, idx) => (
          <View key={idx} style={styles.tableRow}>
            <View style={styles.colName}>
              <Text>{item.name}</Text>
              {item.details ? <Text style={styles.muted}>{item.details}</Text> : null}
            </View>
            <Text style={styles.colQty}>{item.quantity}</Text>
            <Text style={styles.colUnit}>{money(item.unitPrice)}</Text>
            <Text style={styles.colTotal}>{money(item.total)}</Text>
          </View>
        ))}

        <View style={styles.totalsBox}>
          <Text>Subtotal: {money(data.subtotal)}</Text>
          {data.discount ? <Text>Desconto: -{money(data.discount)}</Text> : null}
          <Text style={[styles.totalLine, { color: accent }]}>Total: {money(data.total)}</Text>
        </View>

        {(data.paymentTerms || data.warrantyText || data.notes) ? (
          <View style={styles.box}>
            {data.paymentTerms ? <Text>Condições: {data.paymentTerms}</Text> : null}
            {data.warrantyText ? <Text>Garantia: {data.warrantyText}</Text> : null}
            {data.notes ? <Text style={styles.muted}>Obs: {data.notes}</Text> : null}
          </View>
        ) : null}

        {qrDataUrl ? (
          <View style={styles.pixBox}>
            <Image src={qrDataUrl} style={styles.qr} />
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionTitle}>Pagamento via PIX</Text>
              <Text style={styles.muted}>Escaneie o QR Code ao lado ou utilize o código Copia e Cola abaixo:</Text>
              <Text style={{ fontSize: 7, marginTop: 4 }}>{pixPayload}</Text>
            </View>
          </View>
        ) : null}

        <Text style={styles.footer} fixed>
          {data.storeName} · Documento gerado pelo VendeWeb (sem valor fiscal)
        </Text>
      </Page>
    </Document>
  );
}

export async function generateCommercialPdfBlob(data: CommercialDocumentPdfInput): Promise<Blob> {
  let pixPayload = '';
  let qrDataUrl = '';
  if (data.pixConfig?.enabled && data.total > 0) {
    try {
      pixPayload = buildPixPayloadWithAmount({
        receiptMode: data.pixConfig.receiptMode,
        copyPaste: data.pixConfig.copyPaste,
        key: data.pixConfig.key,
        receiver: data.pixConfig.receiver || data.storeName,
        city: data.pixConfig.city || data.storeCity || 'Brasil',
        amount: data.total,
        txid: `DOC${data.documentNumber}`.replace(/[^A-Za-z0-9]/g, '').slice(0, 20),
      });
      qrDataUrl = await QRCode.toDataURL(pixPayload, { errorCorrectionLevel: 'M', margin: 1, width: 220 });
    } catch {
      pixPayload = '';
      qrDataUrl = '';
    }
  }
  return pdf(<CommercialDocumentPdf data={data} qrDataUrl={qrDataUrl} pixPayload={pixPayload} />).toBlob();
}

export function downloadPdfBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
