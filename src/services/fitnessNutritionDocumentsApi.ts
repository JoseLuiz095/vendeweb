import { restFetch } from '../lib/supabaseRest';
import { getSupabaseClient } from '../lib/supabase';
import { getFitnessStudentAuthClient } from '../lib/fitnessStudentAuth';

export const nutritionDocumentBucket='food-fitness-nutrition-documents';
export type NutritionDocument={id:string;client_id:string;student_name:string;title:string;author_name:string;author_registration:string;original_name:string;mime_type:string;size_bytes:number;sha256:string;status:'uploading'|'ready'|'revoked';previous_id:string|null;created_at:string;published_at:string|null;accepted_at:string|null;can_download:boolean;can_publish:boolean};
export type NutritionDocumentInput={client_id:string;title:string;author_name:string;author_registration:string;original_name:string;mime_type:string;size_bytes:number;sha256:string;unchanged_final:true;previous_id?:string|null};
export async function inspectNutritionFile(file:File){
 if(file.size<1||file.size>10*1024*1024)throw new Error('Envie um arquivo de até 10 MB.');
 const bytes=new Uint8Array(await file.arrayBuffer());
 const type=bytes[0]===0x25&&bytes[1]===0x50&&bytes[2]===0x44&&bytes[3]===0x46&&bytes[4]===0x2d?'application/pdf':bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47&&bytes[4]===0x0d&&bytes[5]===0x0a&&bytes[6]===0x1a&&bytes[7]===0x0a?'image/png':bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff?'image/jpeg':null;
 if(!type)throw new Error('O conteúdo precisa ser um PDF, PNG ou JPEG válido.');
 if(file.type&&file.type!==type)throw new Error('O tipo informado não corresponde ao conteúdo do arquivo.');
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
 return {mime_type:type,sha256:Array.from(hash,b=>b.toString(16).padStart(2,'0')).join(''),size_bytes:file.size};
}
export const nutritionDocumentsApi={
 list:(store:string,client?:string,token?:string)=>restFetch<NutritionDocument[]>('rpc/food_fitness_nutrition_documents_v1',{method:'POST',token,body:{p_store:store,p_client:client||null}}),
 prepare:(store:string,id:string,data:NutritionDocumentInput)=>restFetch<{id:string;object_path:string;status:NutritionDocument['status']}>('rpc/food_fitness_nutrition_document_prepare_v1',{method:'POST',body:{p_store:store,p_id:id,p_data:data}}),
 action:(store:string,id:string,action:'publish'|'accept'|'withdraw'|'decline',token?:string)=>restFetch<NutritionDocument>('rpc/food_fitness_nutrition_document_action_v1',{method:'POST',token,body:{p_store:store,p_id:id,p_action:action}}),
 async upload(path:string,file:File,mime:string){const {error}=await getSupabaseClient().storage.from(nutritionDocumentBucket).upload(path,file,{contentType:mime,upsert:false,cacheControl:'0'});if(error&&String((error as unknown as {statusCode?:string}).statusCode)!=='409')throw error;},
 async download(store:string,item:NutritionDocument,student=false,token?:string){
  const result=await restFetch<{object_path:string;original_name:string}>('rpc/food_fitness_nutrition_document_action_v1',{method:'POST',token,body:{p_store:store,p_id:item.id,p_action:'open'}});
  const client=student?getFitnessStudentAuthClient():getSupabaseClient();
  const {data,error}=await client.storage.from(nutritionDocumentBucket).download(result.object_path);if(error||!data)throw error||new Error('Arquivo indisponível.');
  return data;
 },
};
