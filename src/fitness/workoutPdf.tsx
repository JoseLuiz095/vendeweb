import { Document, Page, Text, View, StyleSheet, pdf } from '@react-pdf/renderer';
import type { FitnessWorkout } from '../services/fitnessApi';

const styles = StyleSheet.create({
  page: { padding: 32, paddingBottom: 48, fontFamily: 'Helvetica', color: '#253144', fontSize: 10, lineHeight: 1.45 },
  title: { fontSize: 21, marginBottom: 6 },
  status: { fontSize: 10, color: '#526078', marginBottom: 12 },
  heading: { fontSize: 15, marginTop: 18, marginBottom: 8 },
  exercise: { marginBottom: 12 },
  name: { fontSize: 12, marginBottom: 3 },
  line: { marginBottom: 3 },
  footer: { position: 'absolute', bottom: 22, left: 32, right: 32, fontSize: 8, color: '#526078' },
});
const levels = { basic: 'Básico', medium: 'Médio', advanced: 'Avançado' };

export function WorkoutPdf({ workout }: { workout: FitnessWorkout }) {
  // Keep exactly the prescribed order; legacy exercises without a day belong to A.
  const days = [...new Set(workout.exercises.map(exercise => exercise.day || 'A'))];
  return <Document title={workout.title} author={workout.professional?.name || undefined} subject="Ficha de treino VendeWeb">
    <Page size="A4" style={styles.page}>
      <Text style={styles.title}>{workout.title}</Text>
      <Text style={styles.status}>{levels[workout.level]} · {workout.status === 'approved' ? 'Ficha aprovada' : 'RASCUNHO · aguardando revisão profissional'}</Text>
      {workout.professional && <Text style={styles.line}>Profissional responsável: {workout.professional.name}{workout.professional.registration ? ` · ${workout.professional.council} ${workout.professional.registration}` : ''}</Text>}
      {workout.description && <Text style={styles.line}>{workout.description}</Text>}
      {days.map(day => <View key={day}>
        <Text style={styles.heading} minPresenceAhead={70}>Treino {day}</Text>
        {workout.exercises.filter(exercise => (exercise.day || 'A') === day).map((exercise, index) => <View key={exercise.id} style={styles.exercise}>
          <Text style={styles.name} minPresenceAhead={35}>{index + 1}. {exercise.name}</Text>
          <Text style={styles.line}>{exercise.sets} séries · {exercise.repetitions} repetições · {exercise.rest_seconds}s de descanso</Text>
          {exercise.load_or_effort && <Text style={styles.line}>Carga ou esforço: {exercise.load_or_effort}</Text>}
          {exercise.instructions && <Text style={styles.line}>Execução: {exercise.instructions}</Text>}
          {exercise.alternative && <Text style={styles.line}>Alternativa: {exercise.alternative}</Text>}
          {exercise.equipment && <Text style={styles.line}>Equipamento: {exercise.equipment}</Text>}
          {exercise.objective && <Text style={styles.line}>Objetivo: {exercise.objective}</Text>}
          {exercise.primary_muscles?.length ? <Text style={styles.line}>Músculos principais: {exercise.primary_muscles.join(', ')}</Text> : null}
          {exercise.secondary_muscles?.length ? <Text style={styles.line}>Músculos secundários: {exercise.secondary_muscles.join(', ')}</Text> : null}
          {exercise.tempo && <Text style={styles.line}>Ritmo: {exercise.tempo}</Text>}
          {exercise.range_of_motion && <Text style={styles.line}>Amplitude: {exercise.range_of_motion}</Text>}
          {exercise.common_mistakes && <Text style={styles.line}>Cuidados com a execução: {exercise.common_mistakes}</Text>}
          {exercise.precautions && <Text style={styles.line}>Precauções: {exercise.precautions}</Text>}
          {exercise.professional_notes && <Text style={styles.line}>Observações profissionais: {exercise.professional_notes}</Text>}
        </View>)}
      </View>)}
      <Text style={styles.footer} fixed render={({ pageNumber, totalPages }) => `VendeWeb · ${workout.status === 'draft' ? 'RASCUNHO · ' : ''}Cópia da ficha disponível no momento da exportação · ${pageNumber}/${totalPages}`}/>
    </Page>
  </Document>;
}

export async function workoutPdfBlob(workout: FitnessWorkout) {
  return pdf(<WorkoutPdf workout={workout}/>).toBlob();
}
