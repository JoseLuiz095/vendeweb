import {useRef,useState} from 'react';
import type {Category,Product} from '../../types';
import {catalogRows} from './catalogRows';
import { SmoothCollapse } from '../ui/MotionPrimitives';

export default function CatalogSheet({store,categories,products,apply,disabled}:{
 store:string;categories:Category[];products:Product[];disabled:boolean;
 apply:(row:Pick<Product,'name'|'categoryId'|'price'>)=>void;
}){
 const [raw,setRaw]=useState('');
 const [message,setMessage]=useState('');
 const token=useRef(0);
 let rows:ReturnType<typeof catalogRows>=[];
 let issue=message;
 try{if(raw)rows=catalogRows(raw,store,categories,products);}
 catch(error){issue=error instanceof Error?error.message:'Confira a planilha.';}
 return <SmoothCollapse className="admin-card" variant="bare" keepMounted title="Preencher com uma linha de planilha">
  <p>Cole uma tabela do Excel ou abra um CSV em UTF-8 com até 200 produtos. Use o cabeçalho nome;preço;categoria e uma categoria ativa. Preços sem símbolo de moeda.</p>
  <label>Arquivo CSV<input type="file" accept=".csv,.tsv,text/csv" onChange={async e=>{
    const file=e.currentTarget.files?.[0];if(!file)return;
    const request=++token.current;setRaw('');setMessage('Lendo arquivo…');
    try{
      if(file.size>100000)throw Error();
      const contents=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
      if(request===token.current){setRaw(contents);setMessage(contents?'':'Arquivo vazio.');}
    }catch{if(request===token.current)setMessage('Confira a codificação UTF-8 e o limite de 100 KB.');}
  }}/></label>
  <label>Dados da planilha<textarea rows={3} value={raw} maxLength={100000} onChange={e=>{token.current++;setMessage('');setRaw(e.target.value)}}/></label>
  <p role="status">{issue || (disabled?'Para preservar alterações, use um cadastro novo e vazio.':rows.length?rows.filter(r=>!r.error).length+' linhas disponíveis. Escolha uma para revisar e salvar como produto inativo.':'O arquivo fica neste dispositivo.')}</p>
  <div style={{maxHeight:280,overflow:'auto',overflowWrap:'anywhere'}}>{rows.map(r=><p key={r.line}>
    {r.line} · {r.name} · {r.category} · {r.error||r.price.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}
    {!r.error&&<button className="secondary-button" disabled={disabled} type="button" onClick={()=>apply({name:r.name,price:r.price,categoryId:r.categoryId})}>Usar linha {r.line}</button>}
  </p>)}</div>
 </SmoothCollapse>;
}
