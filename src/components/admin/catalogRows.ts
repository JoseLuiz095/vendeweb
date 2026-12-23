type Category={id:string;storeId:string;name:string;active:boolean};
type Existing={storeId:string;name:string};
const key=(s:string)=>s.trim().normalize('NFKC').toLocaleLowerCase('pt-BR').replace(/\s+/g,' ');
function cells(line:string,delimiter:string){
 const out:string[]=[];
 let text='',quoted=false,closed=false;
 for(let i=0;i<line.length;i++){
   const ch=line[i];
   if(quoted){
     if(ch!=='"')text+=ch;
     else if(line[i+1]==='"'){text+='"';i++;}
     else{quoted=false;closed=true;}
   }else if(ch===delimiter){out.push(text.trim());text='';closed=false;}
   else if(ch==='"'&&!text&&!closed)quoted=true;
   else if(closed||ch==='"')return [];
   else text+=ch;
 }
 return quoted?[]:[...out,text.trim()];
}
export function catalogRows(raw:string,store:string,categories:Category[],products:Existing[]){
 if(raw.length>100000)throw Error('Divida a lista em arquivos menores.');
 const lines=raw.replace(/^\uFEFF/,'').trimEnd().split(/\r\n?|\n/);
 const header=lines.shift()||'';
 const delimiter=['\t',';',','].find(d=>['nome|preço|categoria','nome|preco|categoria'].includes(cells(header,d).map(key).join('|')));
 if(!delimiter)throw Error('Use as três colunas nome, preço e categoria, nessa ordem.');
 if(!lines.length||lines.length>200)throw Error('Inclua de 1 a 200 linhas de produtos.');
 const parsed=lines.map(l=>cells(l,delimiter));
 const names=new Set(products.filter(p=>p.storeId===store).map(p=>key(p.name)));
 const frequency=new Map<string,number>();
 for(const [name=''] of parsed)frequency.set(key(name),(frequency.get(key(name))||0)+1);
 return parsed.map((columns,index)=>{
   const [name='',priceText='',category='']=columns;
   const price=Number(priceText.replace(',','.'));
   const matches=categories.filter(c=>c.storeId===store&&key(c.name)===key(category));
   const error=columns.length!==3||!name||name.length>120||/^[=+@-]/.test(name)?'Confira a linha':
    !/^\d{1,7}([.,]\d{1,2})?$/.test(priceText)||price<=0?'Preço inválido':
    names.has(key(name))?'Já cadastrado':frequency.get(key(name))!==1?'Repetido na lista':
    !category||matches.length!==1||!matches[0].active?'Confira a categoria ativa':'';
   return {line:index+2,name,price,category,categoryId:matches[0]?.id||'',error};
 });
}
