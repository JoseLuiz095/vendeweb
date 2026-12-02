import * as Collapsible from '@radix-ui/react-collapsible';
import {ChevronRight,Folder,FolderOpen} from 'lucide-react';
import {useEffect,useState,type ReactNode} from 'react';
import {navigationFolderKey,readNavigationFolder,writeNavigationFolder} from '../../utils/navigationPreference';

function browserStorage(){try{return typeof window==='undefined'?null:window.localStorage;}catch{return null;}}

/** Radix disclosure keeps keyboard and ARIA behavior in the shared primitive. */
export function NavFolder({label,active,collapsed,children,scope='default'}:{label:string;active:boolean;collapsed:boolean;children:ReactNode;scope?:string}){
 const key=navigationFolderKey(scope,label);
 const [open,setOpen]=useState(()=>active||readNavigationFolder(browserStorage(),key,false));
 useEffect(()=>{setOpen(active||readNavigationFolder(browserStorage(),key,false));},[key,active]);
 const changeOpen=(next:boolean)=>{setOpen(next);writeNavigationFolder(browserStorage(),key,next);};
 const Icon=open?FolderOpen:Folder;
 if(collapsed)return <div className="admin-nav__group">{children}</div>;
 return <Collapsible.Root className="admin-nav-folder" open={open} onOpenChange={changeOpen}>
  <Collapsible.Trigger className="admin-nav-folder__trigger" title={label}><Icon size={18} aria-hidden="true"/><span>{label}</span><ChevronRight size={16} className="admin-nav-folder__chevron" aria-hidden="true"/></Collapsible.Trigger>
  <Collapsible.Content className="admin-nav-folder__content"><div className="admin-nav__group">{children}</div></Collapsible.Content>
 </Collapsible.Root>;
}

