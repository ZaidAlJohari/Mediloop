// Temporary picker handles only. Never persisted or sent anywhere while locked.
export function createPendingImport<T>(release:(value:T)=>void,now=()=>Date.now()){
 let value:T|null=null,expiresAt=0;
 const clear=()=>{const prior=value;value=null;expiresAt=0;if(prior)release(prior);};
 const get=()=>{if(value&&now()>=expiresAt)clear();return value;};
 return{get,clear,set(next:T){clear();value=next;expiresAt=now()+300000;},has:()=>get()!==null};
}
