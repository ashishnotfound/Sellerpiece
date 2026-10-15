// Deployment and scheduling are intentionally manual. This small Deno adapter never imports Express/ExcelJS.
Deno.serve(async(request:Request)=>{
 const secret=Deno.env.get('CRON_DISPATCH_SECRET');
 if(request.method!=='POST'||!secret||secret.length<32||request.headers.get('authorization')!=='Bearer '+secret)return new Response('Forbidden',{status:403});
 const target=Deno.env.get('DISPATCH_TARGET_URL'),workerSecret=Deno.env.get('DISPATCH_SECRET');
 if(!target||!workerSecret)return new Response('Dispatcher not configured',{status:503});
 const url=new URL(target);if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/api/internal/dispatch')return new Response('Invalid target configuration',{status:503});
 try{const response=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+workerSecret,'Content-Type':'application/json'},body:JSON.stringify({maxJobs:2,maxRows:100}),redirect:'error',signal:AbortSignal.timeout(25000)});return new Response(await response.text(),{status:response.status,headers:{'Content-Type':'application/json'}});}catch{return new Response('Dispatch unavailable',{status:503});}
});
