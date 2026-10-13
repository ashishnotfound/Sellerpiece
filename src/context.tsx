import { createContext, useContext, useState, type ReactNode } from 'react';
import type { Filter, Workspace } from './domain/types';
import { mutate } from './api';
const Context=createContext<ReturnType<typeof useWorkspaceState>|null>(null);
function useWorkspaceState(initial:Workspace) {
 const [workspace,setWorkspace]=useState(initial);
 const [filter,setFilter]=useState<Filter>({start:'2026-10-01',end:'2026-10-13',currency:'INR',marketplace:'all',search:''});
 const [notice,setNotice]=useState('');const [busy,setBusy]=useState(false);
 async function save(path:string,body?:unknown,method='POST') { setBusy(true);try{const next=await mutate(path,body,method);setWorkspace(next);setNotice('Changes saved.');return true;}catch(error){setNotice((error as Error).message);return false;}finally{setBusy(false);} }
 return {workspace,setWorkspace,filter,setFilter,notice,setNotice,busy,save};
}
export function WorkspaceProvider({initial,children}:{initial:Workspace;children:ReactNode}) {const state=useWorkspaceState(initial);return <Context.Provider value={state}>{children}</Context.Provider>;}
export function useWorkspace(){const state=useContext(Context);if(!state)throw new Error('Workspace provider missing');return state;}
