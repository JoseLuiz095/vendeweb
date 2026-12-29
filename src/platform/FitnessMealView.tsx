import { useState } from 'react';
import type { Meal } from '../services/fitnessNutritionApi';
import '../fitness/fitness-didactic-mobile.css';
import { SmoothCollapse } from '../components/ui/MotionPrimitives';

export const weightStates = { raw:'Cru', cooked:'Cozido', prepared:'Preparado', not_applicable:'Não se aplica' };
const foodIcon = (name:string) => {
  const value=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const matches: Array<[RegExp,string]> = [[/arroz/,'🍚'],[/feijao/,'🫘'],[/frango/,'🍗'],[/ovo/,'🥚'],[/banana/,'🍌'],[/maca/,'🍎'],[/brocolis/,'🥦'],[/cenoura/,'🥕'],[/tomate/,'🍅'],[/batata/,'🥔'],[/peixe/,'🐟'],[/leite/,'🥛'],[/pao/,'🍞'],[/salada/,'🥗']];
  return matches.find(([pattern])=>pattern.test(value))?.[1] || '🍽️';
};
const foodIllustration = (name:string,state:string) => {
  const value=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  if(state==='raw')return '';
  if(['arroz branco','arroz branco cozido','arroz cozido'].includes(value))return 'rice';
  if(['feijao','feijao cozido'].includes(value))return 'beans';
  if(['frango grelhado','peito de frango grelhado'].includes(value))return 'chicken';
  if(['salada de alface e tomate','salada de alface com tomate'].includes(value))return 'salad';
  return '';
};
export function FitnessMealView({meal, compact=false, mealDone=false, onToggleDone}:{meal:Meal; compact?:boolean; mealDone?:boolean; onToggleDone?:()=>void}) {
  const [openAlts, setOpenAlts] = useState<Record<number, boolean>>({});
  if (compact) return <article className="fitness-meal-view fitness-meal-big-card">
    <div><h4>{meal.day ? `${meal.day} · ` : ''}{meal.name} {meal.time}</h4><p>Veja as medidas simples abaixo ou toque em “Ver trocas permitidas”.</p></div>
    <div className="fitness-food-list">{meal.items.map((item,index)=>{ const illustration=foodIllustration(item.name,item.weight_state); const altOpen = Boolean(openAlts[index]); return <div key={index} className="fitness-meal-item-card">
      <div className="fitness-meal-item-card__head">
        {illustration?<span aria-hidden="true" className={`fitness-food-image fitness-food-image--${illustration}`}/>:<span aria-hidden="true" className="fitness-food-icon">{foodIcon(item.name)}</span>}
        <div>
          <strong>{item.name}</strong>
          <p className="fitness-meal-measure">{item.household_measure || `${item.amount} ${item.unit==='unit'?'unidade(s)':item.unit}`}</p>
          <small>{item.amount} {item.unit==='unit'?'unidade(s)':item.unit} · {weightStates[item.weight_state]}{item.group ? ` · ${item.group}` : ''}</small>
        </div>
      </div>
      {item.alternatives && <>
        <button type="button" className="fitness-meal-alt-btn" aria-expanded={altOpen} onClick={()=>setOpenAlts(prev=>({...prev,[index]:!prev[index]}))}>
          {altOpen ? 'Ocultar trocas' : '🔄 Ver trocas permitidas'}
        </button>
        {altOpen && <div className="fitness-meal-alt-box"><strong>Pode trocar por:</strong> {item.alternatives}</div>}
      </>}
    </div>;})}</div>
    {(meal.instructions||meal.seasonings)&&<SmoothCollapse variant="bare" title="Preparo e temperos">{meal.instructions&&<p>{meal.instructions}</p>}{meal.seasonings&&<p>{meal.seasonings}</p>}</SmoothCollapse>}
    {onToggleDone && <button type="button" className={`${mealDone ? 'secondary-button' : 'primary-button'} fitness-meal-done-btn`} aria-pressed={mealDone} onClick={onToggleDone}>{mealDone ? '✓ Refeição concluída hoje' : '✓ Fiz esta refeição'}</button>}
  </article>;
  const compatible=meal.items.length>0&&meal.items.every(item=>item.unit==='g'&&item.weight_state===meal.items[0].weight_state&&item.weight_state!=='not_applicable');
  return <article className="fitness-meal-view">
    <h4>{meal.day} · {meal.name} {meal.time}</h4>
    <div className="fitness-meal-layout">
      <svg viewBox="0 0 220 220" role="img" aria-label="Prato esquemático: áreas de identificação sem proporção de peso">
        <circle cx="110" cy="110" r="102" fill="none" stroke="currentColor" strokeWidth="3"/>
        {meal.items.map((item,index)=>{
          const count=meal.items.length, a=index*2*Math.PI/count-Math.PI/2,b=(index+1)*2*Math.PI/count-Math.PI/2,mid=(a+b)/2;
          const x=110+90*Math.cos(a),y=110+90*Math.sin(a),ex=110+90*Math.cos(b),ey=110+90*Math.sin(b);
          return <g key={index}>{count===1?<circle cx="110" cy="110" r="90" fill="currentColor" fillOpacity=".08"/>:<path d={`M110 110L${x} ${y}A90 90 0 ${b-a>Math.PI?1:0} 1 ${ex} ${ey}Z`} fill="currentColor" fillOpacity={index%2 ? '.14':'.06'} stroke="currentColor"/>}<text x={110+55*Math.cos(mid)} y={115+55*Math.sin(mid)} textAnchor="middle" fill="currentColor">{index+1}</text></g>;
        })}
      </svg>
      <ol>{meal.items.map((item,index)=>{const illustration=foodIllustration(item.name,item.weight_state);return <li key={index}>{illustration?<span aria-hidden="true" className={`fitness-food-image fitness-food-image--${illustration}`}/>:<span aria-hidden="true" className="fitness-food-icon">{foodIcon(item.name)}</span>} <strong>{item.name}</strong> — {item.amount} {item.unit==='unit'?'unidade(s)':item.unit} · {weightStates[item.weight_state]}<br/>{item.group} · {item.household_measure}{item.alternatives&&<SmoothCollapse variant="bare" title="Substituições aprovadas"><p>{item.alternatives}</p></SmoothCollapse>}</li>})}</ol>
    </div>
    {compatible?<p>Soma das massas informadas: {meal.items.reduce((sum,item)=>sum+item.amount,0).toLocaleString('pt-BR')} g ({weightStates[meal.items[0].weight_state].toLowerCase()}). O peso total não substitui a orientação profissional.</p>:<p>Sem soma de massas: unidades ou estados não são compatíveis.</p>}
    <p className="business-muted">Imagens ilustrativas; as áreas do prato não representam gramas nem proporções recomendadas.</p>
    {(meal.instructions||meal.seasonings)&&<SmoothCollapse variant="bare" title="Preparo e temperos">{meal.instructions&&<p><strong>Preparo:</strong> {meal.instructions}</p>}{meal.seasonings&&<p><strong>Temperos prescritos:</strong> {meal.seasonings}</p>}</SmoothCollapse>}
  </article>;
}

