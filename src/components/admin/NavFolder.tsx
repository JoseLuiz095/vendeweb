import * as Collapsible from '@radix-ui/react-collapsible';
import {ChevronRight,Folder,FolderOpen} from 'lucide-react';
import {useState,type ReactNode} from 'react';

/** Radix disclosure keeps keyboard and ARIA behavior in the shared primitive. */
export function NavFolder({label,active,collapsed,children}:{label:string;active:boolean;collapsed:boolean;children:ReactNode}){
 const [open,setOpen]=useState(active);
 const Icon=open?FolderOpen:Folder;
 if(collapsed)return <div className="admin-nav__group">{children}</div>;
 return <Collapsible.Root className="admin-nav-folder" open={open} onOpenChange={setOpen}>
  <Collapsible.Trigger className="admin-nav-folder__trigger" title={label}><Icon size={18} aria-hidden="true"/><span>{label}</span><ChevronRight size={16} className="admin-nav-folder__chevron" aria-hidden="true"/></Collapsible.Trigger>
  <Collapsible.Content className="admin-nav-folder__content"><div className="admin-nav__group">{children}</div></Collapsible.Content>
 </Collapsible.Root>;
}
