import { useRef } from 'react';
import { useStore } from '../../contexts/StoreContext';
import { createId } from '../../utils/id';
import { slugify } from '../../utils/format';
import { QuickCreateFields } from './QuickCreateFields';

type Props={value:string;onChange:(id:string)=>void;required?:boolean;label?:string;disabled?:boolean};
export function QuickCategorySelect({value,onChange,required,label='Categoria',disabled}:Props){
  const {settings,categories,saveCategory}=useStore();
  const scope=useRef(settings.id);scope.current=settings.id;
  const current=categories.filter(category=>category.storeId===settings.id);
  const options=current.filter(category=>category.active||category.id===value);
  const create=async(name:string)=>{
    const slug=slugify(name);
    if(!slug)throw new Error('Informe um nome de categoria válido.');
    const existing=current.find(category=>category.slug===slug||slugify(category.name)===slug);
    if(existing){
      if(!existing.active)throw new Error('Já existe uma categoria com esse nome, mas ela está oculta. Reative-a em Categorias.');
      onChange(existing.id);return;
    }
    const id=createId();
    await saveCategory({id,storeId:settings.id,name,slug,description:'',active:true,sortOrder:Math.max(0,...current.map(category=>category.sortOrder))+10},{preserveDraft:true});
    if(scope.current===settings.id)onChange(id);
  };
  return <div className="vw-related-select">
    <label>{label}<select value={value} required={required} disabled={disabled} onChange={event=>onChange(event.target.value)}><option value="">Selecione</option>{options.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
    <QuickCreateFields key={settings.id} entity="Nova categoria" nameLabel="Nome da nova categoria" disabled={disabled} onCreate={create}/>
  </div>;
}
