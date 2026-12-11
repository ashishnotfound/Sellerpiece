/* global document -- evaluated inside the isolated Playwright page */
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
const dir=fileURLToPath(new URL(".",import.meta.url));
const origin="http://127.0.0.1:5321";
const screens={Overview:"/app#Overview","Sales Intelligence":"/app#Sales%20Intelligence",Catalog:"/app#Catalog","Amazon connection":"/connect-amazon",Onboarding:"/onboarding"};
const browser=await chromium.launch();
const pictures=[];
await mkdir(dir+"captures",{recursive:true});
try{
for(const width of [1440,390]){
for(const [name,path] of Object.entries(screens)){
 for(const style of ["atlas","folio"]){
 const p=await browser.newPage({viewport:{width,height:width===390?844:960}});
 if(name==="Onboarding") await p.route("**/api/account/session",async r=>{const res=await r.fetch();await r.fulfill({json:{...await res.json(),onboarding_completed:false}})});
 await p.goto(origin+path);
 await p.waitForLoadState("networkidle");
 for(const file of ["common",style])await p.addStyleTag({path:dir+file+".css"});
 await p.evaluate(({name})=>{
 document.querySelector(".sp-header h1, .sp-topbar h1,header h1")?.classList.add("review-mast");
 if(name!=="Catalog") return;
 const table=document.querySelector(".sp-record-table"); if(!table)throw Error("Catalog records unavailable");
 const shelf=document.createElement("div");shelf.className="sp-review-catalog";
 for(const tr of table.tBodies[0].rows){
 const [product,sku,asin,market,price]=Array.from(tr.cells,c=>c.textContent);
 const card=document.createElement("article");
 for(const [tag,text] of [["h3",product],["small",[sku,asin,market].join(" · ")],["p",price]]){
 const item=document.createElement(tag);item.textContent=text;card.append(item);
 }
 shelf.append(card);
 }
 table.parentNode.before(shelf);table.parentNode.hidden=true;
 },{name});
 const file="captures/"+style+"-"+width+"-"+name.replaceAll(" ","-")+".jpg";
 await p.screenshot({path:dir+file,quality:86});
 pictures.push({name,width,style,file});await p.close();
 }}}
}finally{await browser.close()}
await writeFile(dir+"index.html",`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SellerPiece design review</title><style>body{font:16px system-ui;background:#eef1f4;color:#182a40;max-width:1760px;margin:auto;padding:24px}h1{letter-spacing:-.05em}section{display:grid;grid-template-columns:1fr 1fr;gap:16px}figure{margin:0}img{width:100%;display:block}figcaption{padding:8px 0;font-weight:600;text-transform:capitalize}a{color:inherit}@media(max-width:700px){section{grid-template-columns:1fr}}</style><h1>SellerPiece design review</h1><p>Synthetic workspace · Click any capture for full resolution.</p>`+[1440,390].map(w=>Object.keys(screens).map(n=>`<h2>${n} · ${w}px</h2><section>`+pictures.filter(x=>x.name===n&&x.width===w).map(x=>`<figure><figcaption>${x.style}</figcaption><a href="${x.file}"><img loading="lazy" src="${x.file}" alt="${x.style} ${n}"></a></figure>`).join("")+"</section>").join("")).join(""));
