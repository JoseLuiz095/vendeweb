import { useEffect, useRef, useState } from 'react';
import { inventoryApi, inventoryUnitLabels } from '../../services/inventoryApi';
import type { InventoryItem, InventoryItemType, InventoryUnit } from '../../types';
import { QuickCreateFields } from './QuickCreateFields';

const types:{value:InventoryItemType;label:string}[]=[{value:'ingredient',label:'Ingrediente / material'},{value:'packaging',label:'Embalagem'},{value:'operating',label:'Material operacional'},{value:'other',label:'Outro'}];
const units:InventoryUnit[]=['un','g','kg','ml','l','pack'];
const normalize=(value:string)=>value.trim().normalize('NFKC').toLocaleLowerCase('pt-BR');
export function QuickInventoryCreate({storeId,onCreated,disabled}:{storeId:string;onCreated:(item:InventoryItem)=>void;disabled?:boolean}){
  const [unit,setUnit]=useState<InventoryUnit>('un');
  const [itemType,setItemType]=useState<InventoryItemType>('ingredient');
  const scope=useRef(storeId);scope.current=storeId;
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const create=async(name:string)=>{
    const existing=(await inventoryApi.listItems(storeId,true)).find(item=>normalize(item.name)===normalize(name));
    if(!mounted.current||scope.current!==storeId)throw new Error('A loja selecionada mudou. Abra o cadastro novamente.');
    if(existing&&(!existing.active||existing.unit!==unit))throw new Error('Já existe um insumo com esse nome, arquivado ou com outra unidade. Confira em Estoque.');
    const item=existing||await inventoryApi.saveItem(storeId,{name,itemType,unit,reorderPoint:0});
    if(mounted.current&&scope.current===storeId)onCreated(item);
  };
  return <QuickCreateFields key={storeId} entity="Novo insumo" nameLabel="Nome do novo insumo" disabled={disabled} onCreate={create}>
    <label>Tipo do novo insumo<select value={itemType} onChange={event=>setItemType(event.target.value as InventoryItemType)}>{types.map(type=><option key={type.value} value={type.value}>{type.label}</option>)}</select></label>
    <label>Unidade do novo insumo<select value={unit} onChange={event=>setUnit(event.target.value as InventoryUnit)}>{units.map(value=><option key={value} value={value}>{inventoryUnitLabels[value]}</option>)}</select></label>
    <small>O cadastro começa com saldo zero. Nenhuma compra ou consumo é lançado agora.</small>
  </QuickCreateFields>;
}
