import {useId,useState,type ReactNode} from 'react';
import {getCoreRowModel,getPaginationRowModel,getSortedRowModel,useReactTable,type ColumnDef,type SortingState} from '@tanstack/react-table';
import './workspaceTools.css';
export type ListSort<T>={id:string;label:string;kind?:'date'|'number'|'text';value:(item:T)=>string|number};
type Props<T>={items:T[];getId:(item:T)=>string;sorts:ListSort<T>[];renderItem:(item:T)=>ReactNode;label:string;className?:string;defaultSort?:string};
const directionLabel=(kind:ListSort<unknown>['kind'],descending:boolean)=>kind==='date'?(descending?'mais recentes':'mais antigos'):kind==='number'?(descending?'maior primeiro':'menor primeiro'):(descending?'Z a A':'A a Z');
/** Presents already-authorized loaded records; never computes financial totals or permissions. */
export default function WorkspaceList<T>({items,getId,sorts,renderItem,label,className='',defaultSort}:Props<T>){
 const id=useId(),initial=defaultSort||sorts[0]?.id;
 const [sorting,setSorting]=useState<SortingState>(initial?[{id:initial,desc:true}]:[]);
 const columns:ColumnDef<T>[]=sorts.map(sort=>({id:sort.id,accessorFn:sort.value,sortingFn:'basic'}));
 const table=useReactTable({data:items,columns,getRowId:getId,state:{sorting},onSortingChange:setSorting,getCoreRowModel:getCoreRowModel(),getSortedRowModel:getSortedRowModel(),getPaginationRowModel:getPaginationRowModel(),initialState:{pagination:{pageSize:10}}});
 const selected=sorting[0],count=table.getFilteredRowModel().rows.length,page=table.getState().pagination.pageIndex;
 return <section className="vw-record-list" aria-label={label}>
  <div className="vw-record-toolbar"><label htmlFor={id}>Organizar registros<select id={id} value={selected?`${selected.id}:${selected.desc?'desc':'asc'}`:''} onChange={event=>{const [key,direction]=event.target.value.split(':');setSorting([{id:key,desc:direction==='desc'}]);table.setPageIndex(0);}}>{sorts.flatMap(sort=>[<option key={sort.id+':desc'} value={sort.id+':desc'}>{sort.label} · {directionLabel(sort.kind,true)}</option>,<option key={sort.id+':asc'} value={sort.id+':asc'}>{sort.label} · {directionLabel(sort.kind,false)}</option>])}</select></label><label>Por página<select aria-label={`Registros por página em ${label}`} value={table.getState().pagination.pageSize} onChange={event=>table.setPageSize(Number(event.target.value))}>{[10,25,50].map(size=><option key={size}>{size}</option>)}</select></label></div>
  {!count?<p role="status">Nenhum registro corresponde aos filtros.</p>:<div className={'vw-record-items '+className}>{table.getRowModel().rows.map(row=><div key={row.id} className="vw-record-item">{renderItem(row.original)}</div>)}</div>}
  <div className="vw-record-pagination"><p role="status">{count?`${page*table.getState().pagination.pageSize+1}–${Math.min(count,(page+1)*table.getState().pagination.pageSize)}`:'0'} de {count} registros filtrados e carregados</p>{count>table.getState().pagination.pageSize&&<nav aria-label={`Páginas de ${label}`}><button className="vw-control" type="button" disabled={!table.getCanPreviousPage()} onClick={()=>table.previousPage()}>Anterior</button><span>Página {page+1} de {table.getPageCount()}</span><button className="vw-control" type="button" disabled={!table.getCanNextPage()} onClick={()=>table.nextPage()}>Próxima</button></nav>}</div>
 </section>;
}
