import {Heart} from 'lucide-react';
import {useSavedProducts} from './catalogPreferences';
export default function SavedProductButton({store,id,name}:{store:string;id:string;name:string}){
 const {ids,toggle}=useSavedProducts(store),saved=ids.includes(id);
 return <button type="button" className="catalog-save" aria-label={(saved?'Remover dos salvos: ':'Salvar produto: ')+name} aria-pressed={saved} onClick={()=>toggle(id)}><Heart size={21} aria-hidden="true" fill={saved?'currentColor':'none'}/></button>;
}
