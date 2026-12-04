import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Check, Dumbbell, Link2, Plus, Search, ShoppingBag, Users } from 'lucide-react';
import type { BusinessRecord } from '../platform/api';
import type { FitnessWorkout } from '../services/fitnessApi';
import WorkbenchDialog from '../workbench/WorkbenchDialog';
import { officePaths } from './officeModel';
import { buildStudentPortalInviteLink, normalizeSearchText } from './workoutQuickPresets';

type Props = {
  store: string;
  clients: BusinessRecord[];
  workouts: FitnessWorkout[];
  clientsEnabled: boolean;
  training: boolean;
  appointments: boolean;
  commercial: boolean;
};

type QuickAction = {
  id: string;
  label: string;
  detail: string;
  to: string;
  icon: 'plus' | 'dumbbell' | 'shopping' | 'calendar';
};

export function FitnessQuickCommand({
  store,
  clients,
  workouts,
  clientsEnabled,
  training,
  appointments,
  commercial,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(current => !current);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const close = () => {
    setOpen(false);
    setQuery('');
    setCopied(false);
  };

  const normalizedQuery = normalizeSearchText(query);

  const actions = useMemo<QuickAction[]>(() => {
    const list: QuickAction[] = [];
    if (clientsEnabled) {
      list.push({ id: 'new-student', label: 'Cadastrar novo aluno', detail: 'Abrir formulário rápido de aluno', to: `${officePaths.people}?action=new`, icon: 'plus' });
    }
    if (training) {
      list.push({ id: 'new-workout', label: 'Criar nova ficha de treino', detail: 'Abrir editor com modelos prontos', to: `${officePaths.training}?action=new`, icon: 'dumbbell' });
    }
    if (commercial) {
      list.push({ id: 'new-sale', label: 'Registrar venda', detail: 'Venda presencial ou de outro canal', to: `${officePaths.contracts}?sale=new`, icon: 'shopping' });
    }
    if (appointments) {
      list.push({ id: 'open-agenda', label: 'Abrir agenda', detail: 'Ver próximos horários e disponibilidade', to: officePaths.agenda, icon: 'calendar' });
    }
    return list.filter(item => !normalizedQuery || normalizeSearchText(`${item.label} ${item.detail}`).includes(normalizedQuery));
  }, [clientsEnabled, training, commercial, appointments, normalizedQuery]);

  const matchingClients = useMemo(() => {
    if (!clientsEnabled) return [];
    const active = clients.filter(c => c.active !== false);
    if (!normalizedQuery) return active.slice(0, 6);
    return active.filter(c => normalizeSearchText(`${String(c.name || '')} ${String(c.phone || '')} ${String(c.email || '')}`).includes(normalizedQuery)).slice(0, 8);
  }, [clients, clientsEnabled, normalizedQuery]);

  const matchingWorkouts = useMemo(() => {
    if (!training) return [];
    if (!normalizedQuery) return workouts.slice(0, 5);
    return workouts.filter(w => normalizeSearchText(`${w.title} ${w.description}`).includes(normalizedQuery)).slice(0, 6);
  }, [workouts, training, normalizedQuery]);

  const copyPortalLink = async () => {
    const url = buildStudentPortalInviteLink(window.location.origin, store);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const renderActionIcon = (kind: QuickAction['icon']) => {
    if (kind === 'plus') return <Plus size={16} aria-hidden="true"/>;
    if (kind === 'dumbbell') return <Dumbbell size={16} aria-hidden="true"/>;
    if (kind === 'shopping') return <ShoppingBag size={16} aria-hidden="true"/>;
    return <CalendarDays size={16} aria-hidden="true"/>;
  };

  return <>
    <button type="button" className="fo-quick-trigger" onClick={() => setOpen(true)} aria-haspopup="dialog">
      <Search size={15} aria-hidden="true"/>
      <span>Busca rápida</span>
      <kbd aria-hidden="true">Ctrl K</kbd>
    </button>
    {open && <WorkbenchDialog title="Ação e busca rápida" close={close} className="fo-quick-dialog">
      <div className="fo-quick-command">
        <label className="fo-quick-search">
          <span>Buscar aluno, ficha ou atalho</span>
          <input autoFocus type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Ex.: nome do aluno, treino ABC, cadastrar…"/>
        </label>

        <div className="fo-quick-portal-copy">
          <button type="button" className="secondary-button" onClick={() => void copyPortalLink()}>
            {copied ? <Check size={16} aria-hidden="true"/> : <Link2 size={16} aria-hidden="true"/>}
            <span>{copied ? 'Link do portal copiado' : 'Copiar link do portal do aluno'}</span>
          </button>
        </div>

        {actions.length > 0 && <section className="fo-quick-group" aria-label="Atalhos rápidos">
          <h3>Atalhos do dia</h3>
          <ul className="fo-quick-list">
            {actions.map(action => <li key={action.id}>
              <Link className="fo-quick-item" to={action.to} onClick={close}>
                {renderActionIcon(action.icon)}
                <span><strong>{action.label}</strong><small>{action.detail}</small></span>
              </Link>
            </li>)}
          </ul>
        </section>}

        {matchingClients.length > 0 && <section className="fo-quick-group" aria-label="Alunos">
          <h3>Alunos</h3>
          <ul className="fo-quick-list">
            {matchingClients.map(client => <li key={client.id} className="fo-quick-row">
              <Link className="fo-quick-item" to={`${officePaths.people}?person=${encodeURIComponent(client.id)}`} onClick={close}>
                <Users size={16} aria-hidden="true"/>
                <span><strong>{String(client.name || 'Aluno')}</strong>{Boolean(client.phone || client.email) && <small>{[client.phone, client.email].filter(Boolean).map(String).join(' · ')}</small>}</span>
              </Link>
              {training && <Link className="fo-quick-subaction" to={`${officePaths.training}?person=${encodeURIComponent(client.id)}`} onClick={close}>Treino</Link>}
            </li>)}
          </ul>
        </section>}

        {matchingWorkouts.length > 0 && <section className="fo-quick-group" aria-label="Fichas de treino">
          <h3>Fichas de treino</h3>
          <ul className="fo-quick-list">
            {matchingWorkouts.map(workout => <li key={workout.id}>
              <Link className="fo-quick-item" to={officePaths.training} onClick={close}>
                <Dumbbell size={16} aria-hidden="true"/>
                <span><strong>{workout.title}</strong><small>{workout.status === 'approved' ? 'Aprovada' : 'Rascunho'} · {workout.exercises.length} exercício(s)</small></span>
              </Link>
            </li>)}
          </ul>
        </section>}

        {!actions.length && !matchingClients.length && !matchingWorkouts.length && <p className="fo-muted" role="status">Nenhum resultado para “{query}”.</p>}
      </div>
    </WorkbenchDialog>}
  </>;
}
