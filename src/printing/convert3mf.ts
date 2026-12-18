import { projectAppearanceEntry, readProjectAppearance, readZipEntries, type ProjectAppearance } from '../modules/printImport';
import { createStlMetricsAccumulator, MAX_STL_TRIANGLES, type StlMeshMetrics } from './stlInspection';

type Matrix = number[];
type ObjectInfo = { xml: string; path: string };
const identity = ():Matrix => [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
function multiply(a:Matrix,b:Matrix):Matrix {
  const c=Array<number>(16).fill(0);
  for(let r=0;r<4;r++) for(let k=0;k<4;k++) for(let j=0;j<4;j++) c[r*4+j]+=a[r*4+k]*b[k*4+j];
  return c;
}
function attributes(s:string):Record<string,string> {
  return Object.fromEntries([...s.matchAll(/([\w:.-]+)\s*=\s*["']([^"']*)["']/g)].map(m=>[m[1],m[2]]));
}
function transform(s?:string):Matrix {
  if(!s)return identity();
  const n=s.trim().split(/\s+/).map(Number);
  if(n.length!==12||n.some(x=>!Number.isFinite(x)||Math.abs(x)>1e9))throw new Error('Transformação inválida no arquivo 3MF.');
  // 3MF uses row vectors: x' = x*m00 + y*m10 + z*m20 + m30.
  return [n[0],n[3],n[6],n[9],n[1],n[4],n[7],n[10],n[2],n[5],n[8],n[11],0,0,0,1];
}
function point(m:Matrix,x:number,y:number,z:number) {
  const p=[m[0]*x+m[1]*y+m[2]*z+m[3],m[4]*x+m[5]*y+m[6]*z+m[7],m[8]*x+m[9]*y+m[10]*z+m[11]];
  if(p.some(v=>!Number.isFinite(v)||Math.abs(v)>1e9))throw new Error('Coordenadas inválidas no projeto 3MF.');
  return p;
}
/** Read only model parts; transforms, units and referenced parts are preserved in geometry. */
export function convert3mfToStl(buffer: ArrayBuffer): {stl: ArrayBuffer; triangles: number; objects: number} {
  const result = read3mfGeometry(buffer);
  if (!result.stl) throw new Error('A geometria excede o limite de conversão para STL.');
  return {...result, stl: result.stl};
}

export function read3mfGeometry(buffer: ArrayBuffer, allowMetricsOnly = false): {stl?: ArrayBuffer; metrics?: StlMeshMetrics; triangles: number; objects: number; appearance: ProjectAppearance} {
  const maxTriangles = allowMetricsOnly ? 2 * MAX_STL_TRIANGLES : MAX_STL_TRIANGLES;
  if(!buffer.byteLength||buffer.byteLength>25*1024*1024)throw new Error('Escolha um 3MF de até 25 MiB.');
  const maxModelBytes = 125 * 1024 * 1024;
  let inflated=0;
  const entries=readZipEntries(new Uint8Array(buffer),name=>{
    if(name==='_rels/.rels')return {maxSize:512*1024};
    if(/^3D\/.*\.model$/i.test(name))return {maxSize:maxModelBytes};
    return projectAppearanceEntry(name);
  },maxModelBytes);
  for(const b of entries.values()) inflated+=b.length;
  if(inflated>maxModelBytes||entries.size>60)throw new Error('Projeto excede o limite de leitura segura.');
  const decoder=new TextDecoder('utf-8',{fatal:true});
  const rel=entries.get('_rels/.rels');
  if(!rel)throw new Error('O 3MF não possui arquivo de relacionamentos.');
  const relText=decoder.decode(rel);
  if(/<!DOCTYPE|<!ENTITY/i.test(relText))throw new Error('XML inválido no 3MF.');
  const refs=[...relText.matchAll(/<(?:\w+:)?Relationship\b([^>]*?)\/?\s*>/gi)].map(x=>attributes(x[1]));
  const main=refs.find(x=>/\/3dmodel$/i.test(x.Type||'')&&!x.TargetMode)?.Target?.replace(/^\//,'');
  if(!main||!entries.has(main))throw new Error('Modelo principal não encontrado no 3MF.');
  const objects=new Map<string,ObjectInfo>();let rootXml='';let scale=1;
  for(const [path,bytes] of entries) {
    if(!/\.model$/i.test(path))continue;
    const xml=decoder.decode(bytes);
    if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw new Error('XML inválido no 3MF.');
    const model=/<(?:\w+:)?model\b([^>]*)>/i.exec(xml);
    if(!model)throw new Error('Arquivo de modelo 3MF inválido.');
    const attrs=attributes(model[1]);
    const required=(attrs.requiredextensions||'').trim().split(/\s+/).filter(Boolean);
    if(required.some(prefix=>prefix!=='p'))throw new Error('Este projeto usa uma extensão 3MF ainda não suportada.');
    if(path===main){rootXml=xml;scale=({micron:.001,millimeter:1,centimeter:10,inch:25.4,foot:304.8,meter:1000} as Record<string,number>)[attrs.unit||'millimeter'];if(!scale)throw new Error('Unidade 3MF não suportada.');}
    for(const m of xml.matchAll(/<(?:\w+:)?object\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?object\s*>/gi)){
      const a=attributes(m[1]);if(!a.id||objects.has(path+'#'+a.id))throw new Error('Objetos duplicados ou inválidos no 3MF.');
      objects.set(path+'#'+a.id,{xml:m[2],path});
    }
  }
  const build=/<(?:\w+:)?build\b[^>]*>([\s\S]*?)<\/(?:\w+:)?build\s*>/i.exec(rootXml);
  if(!build)throw new Error('O 3MF não contém montagem de impressão.');
  const meshes:{body:string;matrix:Matrix}[]=[];
  const resolve=(path:string,id:string,matrix:Matrix,stack:Set<string>)=>{
    const key=path+'#'+id,info=objects.get(key);
    if(!info||stack.has(key)||stack.size>32)throw new Error('Referência de peça inválida ou cíclica no 3MF.');
    const mesh=/<(?:\w+:)?mesh\b[^>]*>([\s\S]*?)<\/(?:\w+:)?mesh\s*>/i.exec(info.xml);
    if(mesh){meshes.push({body:mesh[1],matrix});if(meshes.length>1000)throw new Error('Projeto contém peças demais.');return;}
    const components=[...info.xml.matchAll(/<(?:\w+:)?component\b([^>]*?)\/?\s*>/gi)];
    if(!components.length)throw new Error('Peça sem geometria suportada no 3MF.');
    const next=new Set(stack);next.add(key);
    for(const c of components){const a=attributes(c[1]),part=(a['p:path']||info.path).replace(/^\//,'');if(!a.objectid)throw new Error('Componente sem objeto.');resolve(part,a.objectid,multiply(matrix,transform(a.transform)),next);}
  };
  const base=identity();base[0]=base[5]=base[10]=scale;
  for(const item of build[1].matchAll(/<(?:\w+:)?item\b([^>]*?)\/?\s*>/gi)){
    const a=attributes(item[1]);if(a.printable==='0')continue;if(!a.objectid)throw new Error('Objeto da mesa inválido.');resolve(main,a.objectid,multiply(base,transform(a.transform)),new Set());
  }
  if(!meshes.length)throw new Error('O 3MF não contém peças imprimíveis.');
  let count=0;
  for(const mesh of meshes)for(const unused of mesh.body.matchAll(/<(?:\w+:)?triangle\b/gi)){void unused;if(++count>maxTriangles)throw new Error(allowMetricsOnly ? 'A leitura de medidas aceita até 4 milhões de triângulos.' : 'A prévia aceita até 2 milhões de triângulos.');}
  if(!count)throw new Error('O 3MF não contém triângulos.');
  const out = count <= MAX_STL_TRIANGLES ? new ArrayBuffer(84 + count * 50) : undefined;
  const view = out ? new DataView(out) : undefined;
  view?.setUint32(80, count, true);
  const metrics = view ? undefined : createStlMetricsAccumulator();
  let index = 0;
  for(const mesh of meshes){
    const vertices:number[]=[];
    for(const m of mesh.body.matchAll(/<(?:\w+:)?vertex\b([^>]*?)\/?\s*>/gi)){
      const a=attributes(m[1]);if(a.x===undefined||a.y===undefined||a.z===undefined)throw new Error('Vértice incompleto no 3MF.');
      vertices.push(...point(mesh.matrix,Number(a.x),Number(a.y),Number(a.z)));
      if(vertices.length>maxTriangles*9)throw new Error('Projeto excede o limite de vértices.');
    }
    for(const m of mesh.body.matchAll(/<(?:\w+:)?triangle\b([^>]*?)\/?\s*>/gi)){
      const a=attributes(m[1]),ids=[a.v1,a.v2,a.v3].map(v=>v!==undefined&&/^\d+$/.test(v)?Number(v):-1),o=84+index++*50;
      const [aIndex, bIndex, cIndex] = ids.map(id => id * 3);
      if (ids.some(id => id < 0 || id * 3 + 2 >= vertices.length)) throw new Error('Triângulo aponta para vértice inexistente.');
      if (view) {
        for (let n = 0; n < 3; n++) {
          for (let j = 0; j < 3; j++) view.setFloat32(o + 12 + n * 12 + j * 4, vertices[ids[n] * 3 + j], true);
        }
      } else {
        metrics?.addTriangle(
          vertices[aIndex], vertices[aIndex + 1], vertices[aIndex + 2],
          vertices[bIndex], vertices[bIndex + 1], vertices[bIndex + 2],
          vertices[cIndex], vertices[cIndex + 1], vertices[cIndex + 2],
        );
      }
    }
  }
  const appearance = readProjectAppearance(entries, meshes.some(mesh => /\b(?:paint_color|mmu_segmentation)\s*=/.test(mesh.body)));
  return {appearance, stl: out, metrics: metrics?.finish({format: 'binary', triangles: count}), triangles: count, objects: meshes.length};
}
