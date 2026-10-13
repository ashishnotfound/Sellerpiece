import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Workspace } from './domain/types';
export type AppConfig={mode:'fixture'|'live';supabaseUrl:string|null;publishableKey:string|null};
let auth:SupabaseClient|null=null;
export let config:AppConfig={mode:'fixture',supabaseUrl:null,publishableKey:null};
export async function initialize() { config=await request<AppConfig>('/api/config');if(config.supabaseUrl&&config.publishableKey)auth=createClient(config.supabaseUrl,config.publishableKey);return config; }
export function authClient(){return auth;}
export async function request<T>(path:string,body?:unknown,method='GET'):Promise<T> {
 const session=auth?await auth.auth.getSession():null;
 const headers:Record<string,string>={'Content-Type':'application/json'};
 if(session?.data.session)headers.Authorization=`Bearer ${session.data.session.access_token}`;
 const response=await fetch(path,{method,headers,...(body!==undefined?{body:JSON.stringify(body)}:{})});
 const data=await response.json();if(!response.ok)throw new Error(data.error??'Request failed');return data as T;
}
export async function loadWorkspace(){return request<Workspace>(`/api/${config.mode}/workspace`);}
export async function mutate(path:string,body?:unknown,method='POST'){return request<Workspace>(`/api/${config.mode}/${path}`,body,method);}
