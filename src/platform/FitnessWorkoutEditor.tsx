import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useForm } from 'react-hook-form';
import { ArrowDown, ArrowUp, GripVertical, Plus, Trash2 } from 'lucide-react';
import type { FitnessExercise, FitnessWorkout } from '../services/fitnessApi';
import { normalizeText } from '../utils/text';
import { fitnessExerciseIllustrations, fitnessIllustrationGroups, type FitnessExerciseIllustration } from './fitnessExerciseIllustrationLibrary';
import { FitnessExerciseFields } from './FitnessExerciseFields';
import './fitnessEditorTools.css';

const days = 'ABCDEFG'.split('');
type Props = { workout: FitnessWorkout; busy: boolean; onCancel: () => void; onSave: (workout: FitnessWorkout) => void };
type WorkoutMetadata = Pick<FitnessWorkout, 'title' | 'level' | 'description'>;

function SortableExercise({ row, index, count, busy, move, remove, children }: {
  row: FitnessExercise; index: number; count: number; busy: boolean;
  move: (id: string, direction: -1 | 1) => void; remove: () => void; children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: row.id, disabled: busy });
  return <li ref={setNodeRef} id={`fitness-exercise-${row.id}`} tabIndex={-1}
    className={isDragging ? 'fitness-sortable-exercise is-dragging' : 'fitness-sortable-exercise'}
    style={{ transform: CSS.Transform.toString(transform), transition }}>
    <div className="fitness-builder-row-heading">
      <div className="fitness-sortable-title"><button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners}
        className="fitness-drag-handle" aria-label={`Reordenar ${row.name}`} aria-roledescription="alça de ordenação" disabled={busy}>
        <GripVertical size={20} aria-hidden="true"/>
      </button><strong>{index + 1}. {row.name || 'Novo exercício'}</strong></div>
      <div><button type="button" disabled={busy || index === 0} aria-label={`Subir ${row.name}`} onClick={() => move(row.id, -1)}><ArrowUp size={18} aria-hidden="true"/></button>
        <button type="button" disabled={busy || index === count - 1} aria-label={`Descer ${row.name}`} onClick={() => move(row.id, 1)}><ArrowDown size={18} aria-hidden="true"/></button>
        <button type="button" disabled={busy} aria-label={`Remover ${row.name}`} onClick={remove}><Trash2 size={18} aria-hidden="true"/></button></div>
    </div>{children}
  </li>;
}

export function FitnessWorkoutEditor({ workout, busy, onCancel, onSave }: Props) {
  const [draft, setDraft] = useState(() => ({ ...workout, exercises: workout.exercises.map(row => ({ ...row })) }));
  const [day, setDay] = useState(() => workout.exercises[0]?.day || 'A');
  const [query, setQuery] = useState('');
  const [includeUnreviewed,setIncludeUnreviewed]=useState(false);
  const [group, setGroup] = useState('');
  const [page, setPage] = useState(0);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [error, setError] = useState('');
  const [invalidId, setInvalidId] = useState('');
  const [activeId, setActiveId] = useState('');
  const { register, handleSubmit, formState: { errors } } = useForm<WorkoutMetadata>({
    defaultValues: { title: workout.title, level: workout.level, description: workout.description }, mode: 'onBlur',
  });
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(workout);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const matches = useMemo(() => fitnessExerciseIllustrations.filter(item => (includeUnreviewed||!item.label.endsWith('(ES)')) && (!group || item.group === group) && normalizeText(`${item.label} ${item.group}`).includes(normalizeText(query.trim()))), [group, query, includeUnreviewed]);
  const visible = draft.exercises.filter(row => (row.day || 'A') === day);
  const update = (id: string, patch: Partial<FitnessExercise>) => { if (!busy) setDraft(current => ({ ...current, exercises: current.exercises.map(row => row.id === id ? { ...row, ...patch } : row) })); };
  const add = (item: FitnessExerciseIllustration) => {
    if (busy || draft.exercises.length >= 30) return;
    setDraft(current => ({ ...current, exercises: [...current.exercises, { id: crypto.randomUUID(), position: current.exercises.length + 1, name: item.label, media_key: `repdb:${item.id}`, day, sets: 1, repetitions: '', rest_seconds: 0, load_or_effort: '', instructions: '', alternative: '' }] }));
  };
  const reorder = (id: string, targetId: string) => setDraft(current => {
    if (busy || id === targetId) return current;
    const positions = current.exercises.map((row, index) => (row.day || 'A') === day ? index : -1).filter(index => index !== -1);
    const rows = positions.map(index => current.exercises[index]);
    const from = rows.findIndex(row => row.id === id), to = rows.findIndex(row => row.id === targetId);
    if (from < 0 || to < 0) return current;
    const ordered = arrayMove(rows, from, to);
    const exercises = [...current.exercises];
    positions.forEach((position, index) => { exercises[position] = { ...ordered[index], position: position + 1 }; });
    return { ...current, exercises };
  });
  const move = (id: string, direction: -1 | 1) => {
    const target = visible[visible.findIndex(row => row.id === id) + direction];
    if (target) reorder(id, target.id);
  };
  const endDrag = ({ active, over }: DragEndEvent) => {
    setActiveId('');
    if (over) reorder(String(active.id), String(over.id));
  };
  const exerciseName = (id: string | number) => visible.find(row => row.id === id)?.name || 'Exercício';
  const save = (metadata: WorkoutMetadata) => {
    if (busy || activeId) return;
    if (!draft.exercises.length) { setError('Adicione ao menos um exercício.'); return; }
    const invalid = draft.exercises.find(row => row.name.trim().length < 2 || !Number.isInteger(row.sets) || row.sets < 1 || row.sets > 20 || !row.repetitions.trim() || row.repetitions.trim().length > 40 || !Number.isInteger(row.rest_seconds) || row.rest_seconds < 0 || row.rest_seconds > 1800 || row.load_or_effort.trim().length < 3 || row.instructions.trim().length < 5 || row.alternative.trim().length < 2);
    if (invalid) { setDay(invalid.day || 'A'); setInvalidId(invalid.id); setError(`Revise ${invalid.name || 'o exercício'} no treino ${invalid.day || 'A'}: confira séries (1 a 20), repetições, descanso (0 a 1800 s), carga ou esforço, instruções e alternativa.`); requestAnimationFrame(() => document.getElementById(`fitness-exercise-${invalid.id}`)?.focus()); return; }
    setError(''); onSave({ ...draft, ...metadata });
  };
  const cancel = () => { if (JSON.stringify(draft) === JSON.stringify(workout) || window.confirm('Descartar alterações não salvas nesta ficha?')) onCancel(); };
  return <form className="fitness-builder" onSubmit={handleSubmit(save, () => setError('Confira os campos destacados antes de salvar a ficha.'))} noValidate aria-busy={busy}>
    <fieldset className="fitness-builder-fields" disabled={busy}>
    <div className="fitness-builder-top"><div><h3>{workout.id ? 'Editar ficha' : 'Criar ficha de treino'}</h3><p>Organize os exercícios por treino e salve para revisão profissional. Campos com * são obrigatórios, inclusive em Orientações.</p></div><span className="business-badge">Rascunho</span></div>
    <div className="fitness-builder-meta"><label>Nome da ficha *<input id="fitness-workout-title" required maxLength={120} value={draft.title}
      {...register('title', { validate: value => value.trim().length >= 3 || 'Informe um nome com pelo menos 3 caracteres.', maxLength: { value: 120, message: 'Use até 120 caracteres.' }, onChange: e => setDraft(current => ({ ...current, title: e.target.value })) })}
      aria-invalid={Boolean(errors.title)} aria-describedby={errors.title ? 'fitness-workout-title-error' : undefined} placeholder="Ex.: Treino iniciante" />
      {errors.title && <span id="fitness-workout-title-error" className="fitness-field-error">{errors.title.message}</span>}</label>
      <label>Nível<select value={draft.level} {...register('level', { onChange: e => setDraft(current => ({ ...current, level: e.target.value })) })}><option value="basic">Básico</option><option value="medium">Médio</option><option value="advanced">Avançado</option></select></label></div>
    <details className="fitness-builder-description"><summary>Descrição da ficha (opcional)</summary><label>Descrição<textarea maxLength={1000} value={draft.description}
      {...register('description', { maxLength: { value: 1000, message: 'Use até 1000 caracteres.' }, onChange: e => setDraft(current => ({ ...current, description: e.target.value })) })}
      aria-invalid={Boolean(errors.description)} aria-describedby={errors.description ? 'fitness-workout-description-error' : undefined}/>
      {errors.description && <span id="fitness-workout-description-error" className="fitness-field-error">{errors.description.message}</span>}</label></details>
    <nav className="fitness-builder-days" aria-label="Selecionar treino">{days.map(item => <button type="button" key={item} disabled={Boolean(activeId)} aria-pressed={day === item} onClick={() => setDay(item)}>Treino {item}{draft.exercises.some(row => (row.day || 'A') === item) ? ` (${draft.exercises.filter(row => (row.day || 'A') === item).length})` : ''}</button>)}</nav>
    <div className="fitness-builder-layout">
      <section className="fitness-builder-list" aria-label={`Exercícios do treino ${day}`}><div className="fitness-builder-list-title"><h4>Treino {day} · {visible.length} exercício{visible.length === 1 ? '' : 's'}</h4><button type="button" className="secondary-button fitness-builder-library-toggle" aria-expanded={libraryOpen} aria-controls="fitness-builder-library" onClick={() => setLibraryOpen(!libraryOpen)}>{libraryOpen ? 'Fechar biblioteca' : 'Adicionar exercício'}</button></div>
        {visible.length === 0 ? <p className="business-muted">Escolha exercícios na biblioteca para montar este treino.</p> : <DndContext key={day} sensors={sensors} collisionDetection={closestCenter}
          onDragStart={({ active }) => setActiveId(String(active.id))} onDragEnd={endDrag} onDragCancel={() => setActiveId('')}
          accessibility={{
            screenReaderInstructions: { draggable: 'Para mudar a ordem, pressione Espaço ou Enter na alça. Use as setas para mover, Espaço ou Enter para confirmar e Escape para cancelar.' },
            announcements: {
              onDragStart: ({ active }) => `${exerciseName(active.id)} selecionado para reordenar no treino ${day}.`,
              onDragOver: ({ active, over }) => over ? `${exerciseName(active.id)} na posição ${visible.findIndex(row => row.id === over.id) + 1} de ${visible.length}.` : 'Fora da lista. A ordem será mantida.',
              onDragEnd: ({ active, over }) => over ? `${exerciseName(active.id)} colocado na posição ${visible.findIndex(row => row.id === over.id) + 1} do treino ${day}.` : 'Reordenação cancelada. Ordem mantida.',
              onDragCancel: () => 'Reordenação cancelada. Ordem mantida.',
            },
          }}>
          <p className="fitness-sortable-help">Arraste pela alça ou use os botões para mudar a ordem neste treino.</p>
          <SortableContext items={visible.map(row => row.id)} strategy={verticalListSortingStrategy}>
          <ol className="fitness-builder-rows">{visible.map((row, index) => <SortableExercise key={row.id} row={row} index={index} count={visible.length} busy={busy} move={move}
            remove={() => setDraft(current => ({ ...current, exercises: current.exercises.filter(item => item.id !== row.id) }))}>
          <div className="fitness-builder-quick"><label>Séries *<input placeholder="Ex.: 3" aria-label={`Séries de ${row.name}`} type="number" min={1} max={20} value={row.sets || ''} onChange={e => update(row.id, { sets: Number(e.target.value) })}/></label><label>Repetições *<input aria-label={`Repetições de ${row.name}`} maxLength={40} value={row.repetitions} onChange={e => update(row.id, { repetitions: e.target.value })} placeholder="Ex.: 8 a 10"/></label><label>Descanso em segundos *<input placeholder="Ex.: 60" aria-label={`Descanso de ${row.name}`} type="number" min={0} max={1800} value={row.rest_seconds} onChange={e => update(row.id, { rest_seconds: Number(e.target.value) })}/></label></div>
          <details open={invalidId === row.id ? true : undefined} onToggle={event => { if (!event.currentTarget.open && invalidId === row.id) setInvalidId(''); }}><summary>Orientações e detalhes · carga, instruções e alternativa obrigatórias</summary><div className="fitness-builder-detail"><label>Carga ou esforço *<input aria-label="Carga ou esforço" maxLength={160} value={row.load_or_effort} onChange={e => update(row.id, { load_or_effort: e.target.value })} placeholder="Ex.: leve, com técnica controlada"/></label><label>Instruções *<textarea aria-label="Instruções" placeholder="Ex.: mantenha a postura e controle o movimento" maxLength={1000} value={row.instructions} onChange={e => update(row.id, { instructions: e.target.value })}/></label><label>Alternativa *<input aria-label="Alternativa" placeholder="Ex.: exercício equivalente orientado" maxLength={160} value={row.alternative} onChange={e => update(row.id, { alternative: e.target.value })}/></label><details><summary>Músculos, mídia e outros detalhes</summary><FitnessExerciseFields exercise={row} onChange={patch => update(row.id, patch)}/></details></div></details>
        </SortableExercise>)}</ol></SortableContext>
          <DragOverlay dropAnimation={null}>{activeId ? <div className="fitness-sortable-overlay"><GripVertical size={20} aria-hidden="true"/>{exerciseName(activeId)}</div> : null}</DragOverlay>
        </DndContext>}
      </section>
      <aside id="fitness-builder-library" className={`fitness-builder-library${libraryOpen ? ' is-open' : ''}`} aria-label="Biblioteca de exercícios"><h4>Biblioteca de exercícios</h4><p>Busque pelo nome ou grupo muscular e adicione ao treino {day}.</p><label>Buscar exercício<input type="search" value={query} onChange={e => { setQuery(e.target.value); setPage(0); }} placeholder="Ex.: supino, peito"/></label><label>Grupo muscular<select value={group} onChange={e => { setGroup(e.target.value); setPage(0); }}><option value="">Todos os grupos</option>{fitnessIllustrationGroups.map(item => <option key={item}>{item}</option>)}</select></label><label className="fitness-check"><input type="checkbox" checked={includeUnreviewed} onChange={e=>{setIncludeUnreviewed(e.target.checked);setPage(0)}}/><span>Incluir nomes em espanhol ainda em revisão</span></label><p role="status">{matches.length} exercício{matches.length === 1 ? '' : 's'} encontrado{matches.length === 1 ? '' : 's'}</p>
        <div className="fitness-builder-results">{matches.slice(page * 12, page * 12 + 12).map(item => <div className="fitness-builder-result" key={item.id}><img src={`/assets/fitness-exercises/${item.id}-${item.pose === 'single' ? 'main' : 'start'}.webp`} alt="" loading="lazy"/><span><strong>{item.label}</strong><small>{item.group}</small></span><button type="button" disabled={draft.exercises.length >= 30} aria-label={`Adicionar ${item.label}`} onClick={() => add(item)}><Plus size={20} aria-hidden="true"/></button></div>)}</div>
        {matches.length > 12 && <div className="fitness-builder-pages"><button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</button><span>Página {page + 1} de {Math.ceil(matches.length / 12)}</span><button type="button" disabled={(page + 1) * 12 >= matches.length} onClick={() => setPage(page + 1)}>Próxima</button></div>}
        <p className="business-muted">Confira a técnica e a demonstração antes de atribuir. Limite de 30 exercícios por ficha.</p>
      </aside>
    </div>{error && <p role="alert" className="business-message business-message--error">{error}</p>}<div className="fitness-builder-actions"><button type="submit" className="primary-button" disabled={busy || Boolean(activeId)}>Salvar rascunho</button><button type="button" className="secondary-button" disabled={busy} onClick={cancel}>Cancelar</button></div>
    </fieldset>
  </form>;
}
