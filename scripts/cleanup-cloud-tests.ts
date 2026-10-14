import "dotenv/config";
import { serviceClient } from "../server/supabase";
import { writeFile } from "node:fs/promises";
const client=serviceClient();
const users=await client.auth.admin.listUsers({page:1,perPage:1000});
if(users.error)throw new Error("Test inventory unavailable");
const selected=users.data.users.filter(u=>/^ledgerboard-test-[a-f0-9-]+@example\.com$/.test(u.email??""));
const results=[];
for(const user of selected){const result=await client.auth.admin.deleteUser(user.id);results.push({id:user.id,error:result.error});}
await writeFile("backups/reyo-image-host-pre-reset/test-cleanup.private.json",JSON.stringify(results,null,2));
console.log(JSON.stringify({testUsersFound:selected.length,removed:results.filter(r=>!r.error).length,errors:results.filter(r=>r.error).map(r=>({code:r.error?.code,message:r.error?.message}))}));
