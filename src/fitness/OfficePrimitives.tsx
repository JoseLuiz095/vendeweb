import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { officePaths,type OfficeArea } from './officeModel';
export const money=(value:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(value);
export const day=(value:string)=>new Date(value).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
export function OfficeHeading({title,description,children}:{title:string;description:string;children?:ReactNode}){return <header className="fo-heading"><div><span className="eyebrow">FITNESS E NUTRIÇÃO</span><h1>{title}</h1><p>{description}</p></div>{children}</header>;}
export function OfficeLink({area,children,primary=false,search=''}:{area:OfficeArea;children:ReactNode;primary?:boolean;search?:string}){return <Link className={primary?'primary-button':'secondary-button'} to={officePaths[area]+search}>{children}<ArrowRight size={16} aria-hidden="true"/></Link>;}
export function OfficeEmpty({title,children}:{title:string;children?:ReactNode}){return <div className="fo-empty"><strong>{title}</strong>{children&&<p>{children}</p>}</div>;}
export function OfficeError({message,retry}:{message:string;retry?:()=>void}){return <div className="business-message business-message--error" role="alert"><p>{message}</p>{retry&&<button type="button" onClick={retry}>Tentar novamente</button>}</div>;}
