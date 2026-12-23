import { restFetch } from '../lib/supabaseRest';
import { getSupabaseClient } from '../lib/supabase';
import { createId } from '../utils/id';
import type { PrintCosts } from '../modules/types';
import type { PrintBatchScenario, PrintCostBasis } from '../modules/calculator';

export type ProductCostInput = { inputs: PrintCosts; basis: PrintCostBasis; quantity: number; cycles: number; urgency_bps?:number };
export type ProductCostRevision = ProductCostInput & { id: string; base_cents: number; batch_cents: number; suggested_cents: number; price_cents: number; previous_price_cents: number; created_at: string };
export type ProductProjectFile = { id: string; filename: string; object_path: string; size_bytes: number; created_at: string };
export type ProjectDraft = { file?: File; calculation?: ProductCostInput; batchScenarios?: PrintBatchScenario[] };
export type ProductBatchScenarios = { revision: number; scenarios: PrintBatchScenario[] };
export type ProjectSaveIds = {fileId:string; revisionId:string};
export function projectSaveIds():ProjectSaveIds {return {fileId:createId(),revisionId:createId()};}
export async function persistProjectDraft(store:string,product:string,price:number,draft:ProjectDraft,ids:ProjectSaveIds) {
  if(draft.file) await productProjectsApi.upload(store,product,draft.file,ids.fileId);
  if(draft.calculation) await productProjectsApi.saveCost(store,product,draft.calculation,price,price,false,ids.revisionId);
  if(draft.batchScenarios?.length) await productProjectsApi.saveBatchScenarios(store,product,draft.batchScenarios,0);
}
export const PROJECT_FILE_MAX = 50 * 1024 * 1024;
export const PROJECT_ACCEPT = '.stl,.3mf,.gcode,.obj';
export function projectFileExtension(file: Pick<File, 'name' | 'size'>) {
  const ext = file.name.toLowerCase().match(/\.(stl|3mf|gcode|obj)$/)?.[1];
  if (!ext || file.name.length > 255 || /[\x00-\x1f\x7f/\\]/.test(file.name) || file.size < 1 || file.size > PROJECT_FILE_MAX)
    throw new Error('Escolha um arquivo STL, 3MF, G-code ou OBJ de até 50 MiB.');
  return ext;
}
const bucket = 'food-print-product-files';
const filter = (store: string, product: string) => `store_id=eq.${encodeURIComponent(store)}&product_id=eq.${encodeURIComponent(product)}&order=created_at.desc,id.desc`;
async function listAll<T>(path:string){
  const rows:T[]=[];for(let offset=0;;offset+=100){const page=await restFetch<T[]>(`${path}&limit=100&offset=${offset}`);rows.push(...page);if(page.length<100)return rows;}
}
export const productProjectsApi = {
  async batchScenarios(store: string, product: string) {
    const query = `store_id=eq.${encodeURIComponent(store)}&product_id=eq.${encodeURIComponent(product)}`;
    const rows = await restFetch<ProductBatchScenarios[]>(`food_print_product_batch_scenarios?select=revision,scenarios&${query}&limit=1`);
    return rows[0] ?? { revision: 0, scenarios: [] };
  },
  saveBatchScenarios: (store: string, product: string, scenarios: PrintBatchScenario[], expected: number) =>
    restFetch<number>('rpc/food_save_print_batch_scenarios_v1', {
      method: 'POST', body: { p_store: store, p_product: product, p_expected: expected, p_scenarios: scenarios },
    }),
  files: (store: string, product: string) => listAll<ProductProjectFile>(`food_print_product_files?select=id,filename,object_path,size_bytes,created_at&${filter(store, product)}`),
  async latestRevision(store: string, product: string) {
    const rows = await restFetch<ProductCostRevision[]>(`food_print_product_cost_revisions?select=id,inputs,basis,quantity,cycles,urgency_bps,base_cents,batch_cents,suggested_cents,price_cents,previous_price_cents,created_at&${filter(store, product)}&limit=1`, {refreshSessionOnUnauthorized: true});
    return rows[0];
  },
  revisions: (store: string, product: string) => listAll<ProductCostRevision>(`food_print_product_cost_revisions?select=id,inputs,basis,quantity,cycles,urgency_bps,base_cents,batch_cents,suggested_cents,price_cents,previous_price_cents,created_at&${filter(store, product)}`),
  saveCost: (store: string, product: string, calculation: ProductCostInput, price: number, expected: number, apply: boolean, id = createId()) =>
    restFetch<{id:string;price_cents:number}>('rpc/food_print_product_cost_v1', { method:'POST', body:{p_store:store,p_product:product,p_id:id,p_inputs:calculation.inputs,p_basis:calculation.basis,p_quantity:calculation.quantity,p_cycles:calculation.cycles,p_urgency:calculation.urgency_bps||0,p_price:price,p_expected:expected,p_apply:apply} }),
  async upload(store: string, product: string, file: File, id = createId()) {
    const path = `${store}/${product}/${id}.${projectFileExtension(file)}`;
    // Blob uploads are multipart in supabase-js; explicitly set the blob MIME too.
    const bytes=file.slice(0,file.size,'application/octet-stream');
    const {error} = await getSupabaseClient().storage.from(bucket).upload(path,bytes,{upsert:false,contentType:'application/octet-stream',cacheControl:'0'});
    if (error && String((error as unknown as {statusCode?: string}).statusCode) !== '409') throw error;
    return restFetch<{id:string}>('rpc/food_print_product_file_v1', {method:'POST',body:{p_store:store,p_product:product,p_id:id,p_filename:file.name,p_path:path,p_size:file.size}});
  },
  async getFile(file: ProductProjectFile) {
    const {data,error}=await getSupabaseClient().storage.from(bucket).download(file.object_path);
    if(error || !data)throw error || new Error('Arquivo indisponível.');
    return new File([data],file.filename,{type:'application/octet-stream'});
  },
  async download(file: ProductProjectFile) {
    const {data,error} = await getSupabaseClient().storage.from(bucket).createSignedUrl(file.object_path,60,{download:file.filename});
    if (error || !data) throw error || new Error('Arquivo indisponível.');
    const link = document.createElement('a'); link.href = data.signedUrl; link.rel='noopener noreferrer'; document.body.append(link);link.click();link.remove();
  },
};
// Large files stay in memory while moving between calculator and full form.
let pendingDraft: {store:string;token:string;draft:ProjectDraft} | undefined;
export function holdProjectDraft(store:string,draft:ProjectDraft) {
  const token=createId(); pendingDraft={store,token,draft}; return token;
}
export function readProjectDraft(store:string,token?:string) {
  return pendingDraft?.store===store && pendingDraft.token===token ? pendingDraft.draft : undefined;
}
export function clearProjectDraft(store:string,token?:string) {
  if(pendingDraft?.store===store && pendingDraft.token===token) pendingDraft=undefined;
}
