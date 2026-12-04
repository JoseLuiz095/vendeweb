import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useForm } from 'react-hook-form';
import { ArrowDown, ArrowUp, Check, Copy, GripVertical, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { FitnessExercise, FitnessWorkout } from '../services/fitnessApi';
import { fitnessExerciseIllustrations, fitnessIllustrationGroups, type FitnessExerciseIllustration } from './fitnessExerciseIllustrationLibrary';
import { FitnessExerciseFields } from './FitnessExerciseFields';
import WorkspaceTour from '../workbench/WorkspaceTour';
import {
  FITNESS_EXERCISE_PRESETS,
  FITNESS_WORKOUT_TEMPLATES,
  applyPresetToEmptyFields,
  buildWorkoutFromTemplate,
  isExerciseComplete,
  matchFitnessExercises,
  type FitnessExercisePreset,
  type FitnessTemplateId,
} from '../fitness/workoutQuickPresets';
import './fitnessEditorTools.css';

const days = 'ABCDEFG'.split('');
const QUICK_REPS = ['8 a 10', '10 a 12', '12 a 15', '15'] as const;
const QUICK_REST = [45, 60, 90, 120] as const;

type Props = { workout: FitnessWorkout; busy: boolean; onCancel: () => void; onSave: (workout: FitnessWorkout) => void };
type WorkoutMetadata = Pick<FitnessWorkout, 'title' | 'level' | 'description'>;

function SortableExercise({ row, index, count, busy, canDuplicate, complete, move, duplicate, remove, children }: {
  row: FitnessExercise; index: number; count: number; busy: boolean; canDuplicate: boolean; complete: boolean;
  move: (id: string, direction: -1 | 1) => void; duplicate: () => void; remove: () => void; children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: row.id, disabled: busy });
  return <li ref={setNodeRef} id={`fitness-exercise-${row.id}`} tabIndex={-1}
    className={isDragging ? 'fitness-sortable-exercise is-dragging' : 'fitness-sortable-exercise'}
    style={{ transform: CSS.Transform.toString(transform), transition }}>
    <div className="fitness-builder-row-heading">
      <div className="fitness-sortable-title"><button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners}
        className="fitness-drag-handle" aria-label={`Reordenar ${row.name}`} aria-roledescription="alça de ordenação" disabled={busy}>
        <GripVertical size={20} aria-hidden="true"/>
      </button><strong>{index + 1}. {row.name || 'Novo exercício'}</strong>
        <span className={`fitness-row-status ${complete ? 'is-ready' : 'is-missing'}`}>{complete ? 'Pronto' : 'Falta detalhe'}</span>
      </div>
      <div><button type="button" disabled={busy || !canDuplicate} aria-label={`Duplicar ${row.name}`} title="Duplicar exercício" onClick={duplicate}><Copy size={17} aria-hidden="true"/></button>
        <button type="button" disabled={busy || index === 0} aria-label={`Subir ${row.name}`} onClick={() => move(row.id, -1)}><ArrowUp size={18} aria-hidden="true"/></button>
        <button type="button" disabled={busy || index === count - 1} aria-label={`Descer ${row.name}`} onClick={() => move(row.id, 1)}><ArrowDown size={18} aria-hidden="true"/></button>
        <button type="button" disabled={busy} aria-label={`Remover ${row.name}`} onClick={remove}><Trash2 size={18} aria-hidden="true"/></button></div>
    </div>{children}
  </li>;
}

export function FitnessWorkoutEditor({ workout, busy, onCancel, onSave }: Props) {
  const [draft, setDraft] = useState(() => ({ ...workout, exercises: workout.exercises.map(row => ({ ...row })) }));
  const [day, setDay] = useState(() => workout.exercises[0]?.day || 'A');
  const [query, setQuery] = useState('');
  const [includeUnreviewed, setIncludeUnreviewed] = useState(false);
  const [group, setGroup] = useState('');
  const [page, setPage] = useState(0);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [copyTargetDay, setCopyTargetDay] = useState('B');
  const [addedNotice, setAddedNotice] = useState('');
  const [error, setError] = useState('');
  const [invalidId, setInvalidId] = useState('');
  const [activeId, setActiveId] = useState('');
  const noticeTimer = useRef<number | null>(null);

  const { register, handleSubmit, setValue, formState: { errors } } = useForm<WorkoutMetadata>({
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
  useEffect(() => () => { if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current); }, []);

  useEffect(() => {
    if (copyTargetDay === day) {
      const next = days.find(d => d !== day) || 'B';
      setCopyTargetDay(next);
    }
  }, [day, copyTargetDay]);

  const showAddedNotice = (message: string) => {
    setAddedNotice(message);
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setAddedNotice(''), 2600);
  };

  const matches = useMemo(() => matchFitnessExercises(fitnessExerciseIllustrations, query, group, includeUnreviewed), [group, query, includeUnreviewed]);
  const visible = draft.exercises.filter(row => (row.day || 'A') === day);
  const hasIncompleteInDay = visible.some(row => !isExerciseComplete(row));

  const update = (id: string, patch: Partial<FitnessExercise>) => {
    if (!busy) setDraft(current => ({ ...current, exercises: current.exercises.map(row => row.id === id ? { ...row, ...patch } : row) }));
  };

  const add = (item: FitnessExerciseIllustration) => {
    if (busy || draft.exercises.length >= 30) return;
    setDraft(current => ({ ...current, exercises: [...current.exercises, { id: crypto.randomUUID(), position: current.exercises.length + 1, name: item.label, media_key: `repdb:${item.id}`, day, sets: 1, repetitions: '', rest_seconds: 0, load_or_effort: '', instructions: '', alternative: '' }] }));
    showAddedNotice(`${item.label} adicionado ao treino ${day}.`);
  };

  const addCustomExercise = () => {
    const clean = customName.trim();
    if (busy || draft.exercises.length >= 30 || clean.length < 2) return;
    const preset = FITNESS_EXERCISE_PRESETS[0];
    setDraft(current => ({
      ...current,
      exercises: [
        ...current.exercises,
        {
          id: crypto.randomUUID(),
          position: current.exercises.length + 1,
          name: clean,
          media_key: '',
          day,
          sets: preset.sets,
          repetitions: preset.repetitions,
          rest_seconds: preset.rest_seconds,
          load_or_effort: preset.load_or_effort,
          instructions: preset.instructions,
          alternative: preset.alternative,
        },
      ],
    }));
    setCustomName('');
    showAddedNotice(`${clean} adicionado ao treino ${day}.`);
  };

  const duplicateExercise = (row: FitnessExercise) => {
    if (busy || draft.exercises.length >= 30) return;
    setDraft(current => {
      const idx = current.exercises.findIndex(item => item.id === row.id);
      if (idx < 0) return current;
      const clone: FitnessExercise = { ...row, id: crypto.randomUUID() };
      const next = [...current.exercises];
      next.splice(idx + 1, 0, clone);
      return { ...current, exercises: next.map((item, pos) => ({ ...item, position: pos + 1 })) };
    });
    showAddedNotice(`${row.name} duplicado no treino ${day}.`);
  };

  const applyPresetToDay = (preset: FitnessExercisePreset) => {
    if (busy) return;
    setDraft(current => ({
      ...current,
      exercises: current.exercises.map(row => (row.day || 'A') === day ? applyPresetToEmptyFields(row, preset) : row),
    }));
    setError('');
    showAddedNotice(`Padrão ${preset.shortLabel} aplicado aos campos vazios do treino ${day}.`);
  };

  const copyDayTo = () => {
    if (busy || !visible.length || copyTargetDay === day) return;
    if (draft.exercises.length + visible.length > 30) {
      setError(`Copiar ${visible.length} exercícios ultrapassa o limite de 30 exercícios por ficha.`);
      return;
    }
    setError('');
    setDraft(current => {
      const clones = visible.map(row => ({ ...row, id: crypto.randomUUID(), day: copyTargetDay }));
      const combined = [...current.exercises, ...clones].map((row, pos) => ({ ...row, position: pos + 1 }));
      return { ...current, exercises: combined };
    });
    setDay(copyTargetDay);
    showAddedNotice(`${visible.length} exercício(s) copiado(s) para o treino ${copyTargetDay}.`);
  };

  const applyTemplate = (templateId: FitnessTemplateId) => {
    if (busy) return;
    const built = buildWorkoutFromTemplate(templateId, () => crypto.randomUUID());
    if (!built) return;
    setValue('title', built.title, { shouldValidate: true });
    setValue('level', built.level);
    setValue('description', built.description);
    setDraft(current => ({ ...current, title: built.title, level: built.level, description: built.description, exercises: built.exercises }));
    setDay(built.exercises[0]?.day || 'A');
    setError('');
    showAddedNotice(`Modelo "${built.title}" carregado em rascunho para sua revisão.`);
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
    const invalid = draft.exercises.find(row => !isExerciseComplete(row));
    if (invalid) { setDay(invalid.day || 'A'); setInvalidId(invalid.id); setError(`Revise ${invalid.name || 'o exercício'} no treino ${invalid.day || 'A'}: confira séries (1 a 20), repetições, descanso (0 a 1800 s), carga ou esforço, instruções e alternativa.`); requestAnimationFrame(() => document.getElementById(`fitness-exercise-${invalid.id}`)?.focus()); return; }
    setError(''); onSave({ ...draft, ...metadata });
  };
  const cancel = () => { if (JSON.stringify(draft) === JSON.stringify(workout) || window.confirm('Descartar alterações não salvas nesta ficha?')) onCancel(); };
  return <form className="fitness-builder" data-guided-workspace onSubmit={handleSubmit(save, () => setError('Confira os campos destacados antes de salvar a ficha.'))} noValidate aria-busy={busy}>
    <fieldset className="fitness-builder-fields" disabled={busy}>
    <div className="fitness-builder-top">
      <div><h3>{workout.id ? 'Editar ficha' : 'Criar ficha de treino'}</h3><p>Monte por treino (A–G) e salve como rascunho antes de aprovar. Campos com * são obrigatórios.</p></div>
      <div className="fitness-builder-top-actions">
        <WorkspaceTour scope="fitness-workout-editor" steps={[
          { target: '.fitness-builder-meta', title: '1. Nome e nível da ficha', description: 'Comece dando um nome claro ou escolha um modelo pronto logo abaixo para ganhar tempo.' },
          { target: '.fitness-builder-days', title: '2. Divisão por treinos (A–G)', description: 'Alterne entre os dias da ficha ou use Copiar treino para replicar uma estrutura rapidamente.' },
          { target: '#fitness-builder-library', title: '3. Biblioteca rápida', description: 'Busque com poucas letras (ex.: supino halter) ou filtre pelo grupo muscular e toque no +.' },
          { target: '.fitness-builder-actions', title: '4. Salve e aprove depois', description: 'Use Preencher campos vazios para completar séries e instruções em 1 toque antes de salvar o rascunho.' },
        ]}/>
        <span className="business-badge">Rascunho</span>
      </div>
    </div>
    {!workout.id && draft.exercises.length === 0 && <section className="fitness-quick-templates" aria-label="Modelos rápidos de treino">
      <div className="fitness-quick-templates__head"><Sparkles size={16} aria-hidden="true"/><strong>Começar com modelo pronto (editável em rascunho)</strong></div>
      <div className="fitness-quick-templates__grid">{FITNESS_WORKOUT_TEMPLATES.map(tpl => <button type="button" key={tpl.id} className="fitness-template-card" onClick={() => applyTemplate(tpl.id)}>
        <strong>{tpl.label}</strong>
        <small>{tpl.summary}</small>
      </button>)}</div>
    </section>}
    <div className="fitness-builder-meta"><label>Nome da ficha *<input id="fitness-workout-title" required maxLength={120} value={draft.title}
      {...register('title', { validate: value => value.trim().length >= 3 || 'Informe um nome com pelo menos 3 caracteres.', maxLength: { value: 120, message: 'Use até 120 caracteres.' }, onChange: e => setDraft(current => ({ ...current, title: e.target.value })) })}
      aria-invalid={Boolean(errors.title)} aria-describedby={errors.title ? 'fitness-workout-title-error' : undefined} placeholder="Ex.: Treino iniciante" />
      {errors.title && <span id="fitness-workout-title-error" className="fitness-field-error">{errors.title.message}</span>}</label>
      <label>Nível<select value={draft.level} {...register('level', { onChange: e => setDraft(current => ({ ...current, level: e.target.value as FitnessWorkout['level'] })) })}><option value="basic">Básico</option><option value="medium">Médio</option><option value="advanced">Avançado</option></select></label></div>
    <details className="fitness-builder-description"><summary>Descrição da ficha (opcional)</summary><label>Descrição<textarea maxLength={1000} value={draft.description}
      {...register('description', { maxLength: { value: 1000, message: 'Use até 1000 caracteres.' }, onChange: e => setDraft(current => ({ ...current, description: e.target.value })) })}
      aria-invalid={Boolean(errors.description)} aria-describedby={errors.description ? 'fitness-workout-description-error' : undefined}/>
      {errors.description && <span id="fitness-workout-description-error" className="fitness-field-error">{errors.description.message}</span>}</label></details>
    <nav className="fitness-builder-days" aria-label="Selecionar treino">{days.map(item => <button type="button" key={item} disabled={Boolean(activeId)} aria-pressed={day === item} onClick={() => setDay(item)}>Treino {item}{draft.exercises.some(row => (row.day || 'A') === item) ? ` (${draft.exercises.filter(row => (row.day || 'A') === item).length})` : ''}</button>)}</nav>
    <div className="fitness-builder-layout">
      <section className="fitness-builder-list" aria-label={`Exercícios do treino ${day}`}><div className="fitness-builder-list-title"><h4>Treino {day} · {visible.length} exercício{visible.length === 1 ? '' : 's'}</h4><button type="button" className="secondary-button fitness-builder-library-toggle" aria-expanded={libraryOpen} aria-controls="fitness-builder-library" onClick={() => setLibraryOpen(!libraryOpen)}>{libraryOpen ? 'Fechar biblioteca' : 'Adicionar exercício'}</button></div>
        {visible.length === 0 ? <p className="business-muted">Escolha exercícios na biblioteca ou carregue um modelo acima para montar este treino.</p> : <DndContext key={day} sensors={sensors} collisionDetection={closestCenter}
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
          <p className="fitness-sortable-help">Arraste pela alça ou use os botões para reordenar neste treino.</p>
          <SortableContext items={visible.map(row => row.id)} strategy={verticalListSortingStrategy}>
          <ol className="fitness-builder-rows">{visible.map((row, index) => {
            const complete = isExerciseComplete(row);
            const quickChips = <div className="fitness-chip-row" aria-label={`Atalhos rápidos de ${row.name}`}>
              {QUICK_REPS.map(rep => <button type="button" key={rep} className={`fitness-chip ${row.repetitions === rep ? 'is-selected' : ''}`} onClick={() => update(row.id, { repetitions: rep, sets: row.sets <= 1 && !row.repetitions ? 3 : row.sets })}>{rep} reps</button>)}
              {QUICK_REST.map(sec => <button type="button" key={sec} className={`fitness-chip ${row.rest_seconds === sec ? 'is-selected' : ''}`} onClick={() => update(row.id, { rest_seconds: sec })}>{sec}s</button>)}
            </div>;
            return <SortableExercise key={row.id} row={row} index={index} count={visible.length} busy={busy} canDuplicate={draft.exercises.length < 30} complete={complete} move={move}
              duplicate={() => duplicateExercise(row)}
              remove={() => setDraft(current => ({ ...current, exercises: current.exercises.filter(item => item.id !== row.id) }))}>
            <div className="fitness-builder-quick"><label>Séries *<input placeholder="Ex.: 3" aria-label={`Séries de ${row.name}`} type="number" min={1} max={20} value={row.sets || ''} onChange={e => update(row.id, { sets: Number(e.target.value) })}/></label><label>Repetições *<input aria-label={`Repetições de ${row.name}`} maxLength={40} value={row.repetitions} onChange={e => update(row.id, { repetitions: e.target.value })} placeholder="Ex.: 8 a 10"/></label><label>Descanso em segundos *<input placeholder="Ex.: 60" aria-label={`Descanso de ${row.name}`} type="number" min={0} max={1800} value={row.rest_seconds} onChange={e => update(row.id, { rest_seconds: Number(e.target.value) })}/></label></div>
            {!complete && quickChips}
            <details open={invalidId === row.id ? true : undefined} onToggle={event => { if (!event.currentTarget.open && invalidId === row.id) setInvalidId(''); }}><summary>Orientações e detalhes · carga, instruções e alternativa obrigatórias</summary><div className="fitness-builder-detail">
              {complete ? quickChips : <button type="button" className="secondary-button" onClick={() => update(row.id, applyPresetToEmptyFields(row, FITNESS_EXERCISE_PRESETS[0]))}>Aplicar orientação padrão nos vazios</button>}
              <label>Carga ou esforço *<input aria-label="Carga ou esforço" maxLength={160} value={row.load_or_effort} onChange={e => update(row.id, { load_or_effort: e.target.value })} placeholder="Ex.: leve, com técnica controlada"/></label><label>Instruções *<textarea aria-label="Instruções" placeholder="Ex.: mantenha a postura e controle o movimento" maxLength={1000} value={row.instructions} onChange={e => update(row.id, { instructions: e.target.value })}/></label><label>Alternativa *<input aria-label="Alternativa" placeholder="Ex.: exercício equivalente orientado" maxLength={160} value={row.alternative} onChange={e => update(row.id, { alternative: e.target.value })}/></label><details><summary>Músculos, mídia e outros detalhes</summary><FitnessExerciseFields exercise={row} onChange={patch => update(row.id, patch)}/></details></div></details>
          </SortableExercise>;
          })}</ol></SortableContext>
          <DragOverlay dropAnimation={null}>{activeId ? <div className="fitness-sortable-overlay"><GripVertical size={20} aria-hidden="true"/>{exerciseName(activeId)}</div> : null}</DragOverlay>
        </DndContext>}
        {visible.length > 0 && <div className="fitness-day-tools">
          {hasIncompleteInDay && <div className="fitness-day-presets"><span className="fitness-day-tools__label">Preencher vazios em {day}:</span>
            <div className="fitness-chip-row">{FITNESS_EXERCISE_PRESETS.map(preset => <button key={preset.id} type="button" className="fitness-chip" onClick={() => applyPresetToDay(preset)}>{preset.label}</button>)}</div>
          </div>}
          <div className="fitness-day-copy">
            <label><span>Copiar dia para</span><select aria-label="Copiar dia para" value={copyTargetDay} onChange={e => setCopyTargetDay(e.target.value)}>{days.filter(d => d !== day).map(d => <option key={d} value={d}>Treino {d}</option>)}</select></label>
            <button type="button" className="secondary-button" disabled={busy || draft.exercises.length + visible.length > 30} onClick={copyDayTo}>Copiar dia para {copyTargetDay}</button>
          </div>
        </div>}
      </section>
      <aside id="fitness-builder-library" className={`fitness-builder-library${libraryOpen ? ' is-open' : ''}`} aria-label="Biblioteca de exercícios"><h4>Biblioteca de exercícios</h4><p>Busque com poucas letras (ex.: supino halter) ou filtre por grupo muscular para adicionar ao treino {day}.</p><label>Buscar exercício<input type="search" value={query} onChange={e => { setQuery(e.target.value); setPage(0); }} placeholder="Ex.: supino halter, leg press"/></label>
        <div className="fitness-group-pills" role="group" aria-label="Filtrar grupo muscular">
          <button type="button" className={`fitness-chip ${group === '' ? 'is-selected' : ''}`} onClick={() => { setGroup(''); setPage(0); }}>Todos</button>
          {fitnessIllustrationGroups.map(item => <button type="button" key={item} className={`fitness-chip ${group === item ? 'is-selected' : ''}`} onClick={() => { setGroup(group === item ? '' : item); setPage(0); }}>{item}</button>)}
        </div>
        <label>Grupo muscular<select value={group} onChange={e => { setGroup(e.target.value); setPage(0); }}><option value="">Todos os grupos</option>{fitnessIllustrationGroups.map(item => <option key={item}>{item}</option>)}</select></label><label className="fitness-check"><input type="checkbox" checked={includeUnreviewed} onChange={e => { setIncludeUnreviewed(e.target.checked); setPage(0); }}/><span>Incluir nomes em espanhol ainda em revisão</span></label><p role="status">{matches.length} exercício{matches.length === 1 ? '' : 's'} encontrado{matches.length === 1 ? '' : 's'}</p>
        <div className="fitness-builder-results">{matches.slice(page * 12, page * 12 + 12).map(item => <div className="fitness-builder-result" key={item.id}><img src={`/assets/fitness-exercises/${item.id}-${item.pose === 'single' ? 'main' : 'start'}.webp`} alt="" loading="lazy"/><span><strong>{item.label}</strong><small>{item.group}</small></span><button type="button" disabled={draft.exercises.length >= 30} aria-label={`Adicionar ${item.label}`} onClick={() => add(item)}><Plus size={20} aria-hidden="true"/></button></div>)}</div>
        {matches.length > 12 && <div className="fitness-builder-pages"><button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</button><span>Página {page + 1} de {Math.ceil(matches.length / 12)}</span><button type="button" disabled={(page + 1) * 12 >= matches.length} onClick={() => setPage(page + 1)}>Próxima</button></div>}
        <div className="fitness-custom-exercise">
          <label>Exercício não listado? Digite o nome<input type="text" maxLength={120} value={customName} onChange={e => setCustomName(e.target.value)} placeholder="Ex.: Agachamento sissy"/></label>
          <button type="button" className="secondary-button" disabled={busy || draft.exercises.length >= 30 || customName.trim().length < 2} onClick={addCustomExercise}>Criar exercício personalizado</button>
        </div>
        <p className="business-muted">Confira a técnica e a demonstração antes de atribuir. Limite de 30 exercícios por ficha ({draft.exercises.length}/30 usados).</p>
      </aside>
    </div>{addedNotice && <p className="fitness-added-feedback" role="status"><Check size={16} aria-hidden="true"/>{addedNotice}</p>}{error && <p role="alert" className="business-message business-message--error">{error}</p>}<div className="fitness-builder-actions"><button type="submit" className="primary-button" disabled={busy || Boolean(activeId)}>Salvar rascunho</button><button type="button" className="secondary-button" disabled={busy} onClick={cancel}>Cancelar</button></div>
    </fieldset>
  </form>;
}
