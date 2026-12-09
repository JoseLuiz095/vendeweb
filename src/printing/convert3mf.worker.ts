import { convert3mfToStl } from './convert3mf';
self.onmessage=(event:MessageEvent<ArrayBuffer>)=>{
  try {const result=convert3mfToStl(event.data);postMessage(result,{transfer:[result.stl]});}
  catch(error){postMessage({error:error instanceof Error?error.message:'Não foi possível abrir este 3MF.'});}
};
