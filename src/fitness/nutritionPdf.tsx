import { Document, Page, StyleSheet, Text, View, pdf } from '@react-pdf/renderer';
import type { NutritionPlan } from '../services/fitnessNutritionApi';

const styles = StyleSheet.create({
  page: { padding: 32, paddingBottom: 48, fontFamily: 'Helvetica', color: '#1f3328', fontSize: 10, lineHeight: 1.45 },
  title: { fontSize: 20, marginBottom: 6, color: '#17482e' },
  meta: { fontSize: 10, color: '#52675a', marginBottom: 10 },
  mealHeading: { fontSize: 14, marginTop: 14, marginBottom: 6, color: '#1b573e' },
  item: { marginBottom: 8, paddingLeft: 6 },
  itemName: { fontSize: 11, marginBottom: 2 },
  line: { marginBottom: 2 },
  footer: { position: 'absolute', bottom: 22, left: 32, right: 32, fontSize: 8, color: '#52675a' },
});

const weightLabels = {
  raw: 'Cru',
  cooked: 'Cozido',
  prepared: 'Preparado',
  not_applicable: 'Não se aplica',
} as const;

export function NutritionPdf({ plan }: { plan: NutritionPlan }) {
  return (
    <Document
      title={plan.title}
      author={plan.professional_name || undefined}
      subject="Plano alimentar VendeWeb"
    >
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>{plan.title}</Text>
        <Text style={styles.meta}>
          {plan.status === 'approved' ? 'Plano aprovado' : 'Rascunho'} · Validade: {plan.valid_until}
          {plan.professional_name ? ` · ${plan.professional_name}` : ''}
          {plan.registration ? ` · CRN ${plan.registration}` : ''}
        </Text>
        {plan.reported_restrictions ? (
          <Text style={styles.line}>Restrições informadas: {plan.reported_restrictions}</Text>
        ) : null}
        {plan.notes ? <Text style={styles.line}>Orientações gerais: {plan.notes}</Text> : null}

        {plan.meals.map((meal, mi) => (
          <View key={mi} style={{ marginTop: 6 }}>
            <Text style={styles.mealHeading} minPresenceAhead={50}>
              {meal.day ? `${meal.day} · ` : ''}
              {meal.name}
              {meal.time ? ` (${meal.time})` : ''}
            </Text>
            {meal.items.map((item, ii) => (
              <View key={ii} style={styles.item}>
                <Text style={styles.itemName}>
                  • {item.name} — {item.household_measure || `${item.amount} ${item.unit === 'unit' ? 'unidade(s)' : item.unit}`}
                </Text>
                <Text style={styles.line}>
                  Quantidade: {item.amount} {item.unit === 'unit' ? 'unidade(s)' : item.unit} ({weightLabels[item.weight_state]})
                  {item.group ? ` · ${item.group}` : ''}
                </Text>
                {item.alternatives ? (
                  <Text style={styles.line}>Trocas permitidas: {item.alternatives}</Text>
                ) : null}
              </View>
            ))}
            {meal.instructions ? <Text style={styles.line}>Preparo: {meal.instructions}</Text> : null}
            {meal.seasonings ? <Text style={styles.line}>Temperos: {meal.seasonings}</Text> : null}
          </View>
        ))}

        <Text
          style={styles.footer}
          fixed
          render={({ pageNumber, totalPages }) =>
            `VendeWeb Nutrição · Cópia do plano alimentar disponível na exportação · ${pageNumber}/${totalPages}`
          }
        />
      </Page>
    </Document>
  );
}

export async function nutritionPdfBlob(plan: NutritionPlan) {
  return pdf(<NutritionPdf plan={plan} />).toBlob();
}
