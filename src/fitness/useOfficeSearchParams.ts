import {useRef} from 'react';
import {useSearchParams} from 'react-router-dom';
/** A hidden, visited area keeps its selection while another route is active. */
export function useOfficeSearchParams(active=true){
 const [params,setParams]=useSearchParams();const saved=useRef(params);
 if(active)saved.current=params;
 return [active?params:saved.current,setParams] as const;
}
