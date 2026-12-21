import { useEffect, useState } from 'react';
import type { FitnessWorkout } from '../services/fitnessApi';
import { fitnessFollowupApi } from '../services/fitnessFollowupApi';
import { ScheduleAssessmentReview } from './FitnessReviewQueue';
import { buildStudentPortalInviteLink, buildWhatsAppShareUrl } from './workoutQuickPresets';

type Props = {
  store: string;
  workout?: FitnessWorkout;
  authorized: boolean;
  linked?: boolean | null;
  studentUser?: string;
  assigned: boolean;
  superseded: boolean;
  assignmentKnown: boolean;
  phone?: string;
  refresh: number;
  onRefresh: () => void;
};

export function FitnessFirstWorkout({ store, workout, authorized, linked, studentUser, assigned, superseded, assignmentKnown, phone, refresh, onRefresh }: Props) {
  const [session, setSession] = useState<{ scope: string; status: string } | null>(null);
  const [copy, setCopy] = useState<{ url: string; status: string } | null>(null);
  const workoutId = workout?.id;
  const available = assigned && authorized;
  const scope = [store, studentUser, workoutId, refresh].join(':');

  useEffect(() => {
    if (!available || !studentUser || !workoutId) return;
    let active = true;
    void fitnessFollowupApi.history(store, studentUser).then(rows => {
      const completed = rows.some(row => row.workout_id === workoutId && row.status === 'completed' && row.completed_at);
      if (active) setSession({ scope, status: completed
        ? 'Primeira sessão confirmada.'
        : rows.length >= 100 ? 'Nenhuma conclusão desta ficha no histórico recente.' : 'Primeira sessão ainda sem registro de conclusão.' });
    }).catch(() => {
      if (active) setSession({ scope, status: 'Histórico de sessões indisponível.' });
    });
    return () => { active = false; };
  }, [available, scope, store, studentUser, workoutId]);

  const url = buildStudentPortalInviteLink(window.location.origin, store, !authorized && linked ? 'authorizations' : 'treinos');
  const share = available
    ? `Seu treino está disponível no portal do aluno: ${url}`
    : `Entre no portal do aluno e autorize seu professor para receber seu treino: ${url}`;
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopy({ url, status: 'Convite copiado. Compartilhe o link com o aluno.' });
    } catch {
      setCopy({ url, status: 'Cópia indisponível. Abra o portal e copie o endereço.' });
    }
  };

  return <section className="fitness-delivery-context fo-stack" aria-label="Primeiro treino">
    <h3>Primeiro treino</h3>
    <p>{linked || authorized ? 'Conta vinculada.' : linked === false ? 'Vínculo da conta pendente.' : 'Vínculo da conta a confirmar.'} {authorized ? 'Autorização de treino ativa.' : 'A atribuição requer autorização de treino.'}</p>
    <p>{superseded ? 'Ficha substituída por uma revisão.' : available ? 'Treino disponível no portal.'
      : workout?.status === 'approved' ? assignmentKnown && !assigned ? 'Ficha aprovada. Atribuição pendente.' : 'Confira a disponibilidade da ficha.'
      : workout ? 'Ficha em rascunho. Revise e aprove para atribuir.' : 'Escolha um modelo ou crie a ficha do aluno.'}</p>
    {available && <p role="status">{studentUser ? session?.scope === scope ? session.status : 'Consultando a primeira sessão.' : 'Histórico autorizado a confirmar.'}</p>}
    {available && studentUser && workoutId && <ScheduleAssessmentReview store={store} student={studentUser} purpose="training" context={workoutId} assignment/>}
    {(!authorized || available) && <>
      <p role="status">{copy?.url === url ? copy.status : 'Convite preparado para compartilhar.'}</p>
      <div className="fitness-appointment-actions">
        <button type="button" className="secondary-button" onClick={() => void copyLink()}>Copiar convite</button>
        <a className="secondary-button" href={buildWhatsAppShareUrl(phone, share)} target="_blank" rel="noreferrer">Abrir WhatsApp</a>
        <a className="secondary-button" href={url} target="_blank" rel="noreferrer">Abrir portal do aluno</a>
      </div>
    </>}
    <button type="button" className="secondary-button" onClick={onRefresh}>Atualizar situação do treino</button>
  </section>;
}
