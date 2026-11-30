export const MAX_STL_BYTES=20*1024*1024;
export const MAX_STL_TRIANGLES=250000;
export function inspectStl(buffer:ArrayBuffer){
 if(!buffer.byteLength||buffer.byteLength>MAX_STL_BYTES)throw new Error('Use um STL de até 20 MiB para a prévia.');
 const bytes=new Uint8Array(buffer);
 if(bytes.length>=84){
  const count=new DataView(buffer).getUint32(80,true);
  if(84+count*50===bytes.length){
   if(!count||count>MAX_STL_TRIANGLES)throw new Error('A prévia aceita até 250 mil triângulos. Simplifique uma cópia do modelo.');
   return {format:'binary' as const,triangles:count};
  }
 }
 const text=new TextDecoder().decode(bytes);
 if(!/^\s*solid\b/i.test(text)||!/^\s*endsolid\b/im.test(text))throw new Error('STL inválido ou incompleto.');
 let triangles=0,vertices=0;
 for(const unused of text.matchAll(/\bfacet\s+normal\b/gi)){void unused;if(++triangles>MAX_STL_TRIANGLES)throw new Error('A prévia aceita até 250 mil triângulos. Simplifique uma cópia do modelo.');}
 for(const unused of text.matchAll(/\bvertex\s+/gi)){void unused;vertices++;}
 if(!triangles||vertices!==triangles*3)throw new Error('STL sem triângulos válidos.');
 return {format:'ascii' as const,triangles};
}
export function validateStlPositions(values:ArrayLike<number>){
 if(!values.length||values.length%9||values.length>MAX_STL_TRIANGLES*9)throw new Error('Geometria fora dos limites da prévia.');
 for(let i=0;i<values.length;i++)if(!Number.isFinite(values[i])||Math.abs(values[i])>1e9)throw new Error('O modelo contém coordenadas inválidas.');
}

