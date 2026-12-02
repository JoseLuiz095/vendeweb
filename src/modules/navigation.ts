/** Allow only explicit local destinations. Never accept protocol-relative URLs or backslashes. */
export function localReturnPath(value:unknown,allowedPaths:readonly string[],allowedQueryKeys:readonly string[]=[]):string|undefined{
  if(typeof value!=='string'||!value.startsWith('/')||value.startsWith('//')||/[\\\u0000-\u001f]/.test(value))return undefined;
  try{
    const url=new URL(value,'https://vendeweb.invalid');
    if(url.origin!=='https://vendeweb.invalid'||!allowedPaths.includes(url.pathname))return undefined;
    for(const key of [...url.searchParams.keys()])if(!allowedQueryKeys.includes(key))url.searchParams.delete(key);
    return url.pathname+url.search;
  }catch{return undefined;}
}
