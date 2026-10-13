import { useState } from 'react';
import { useWorkspace } from '../context';
import { analytics,money } from '../domain/finance';
import type { Product } from '../domain/types';
import { FinancialRows } from './FinancialRows';
import { Modal,ProductArt } from './Shared';
export function ProductDetail({product,onClose}:{product:Product;onClose:()=>void}) {
 const {workspace,filter,save,busy}=useWorkspace();const [cost,setCost]=useState(String(product.cost/100));const [tags,setTags]=useState(product.tags.join(', '));const [group,setGroup]=useState(product.group);
 return <Modal title="Product profitability" onClose={onClose}><div className="product-heading"><ProductArt {...product}/><div><h3>{product.name}</h3><p>{product.sku} · {product.asin}</p></div></div><FinancialRows summary={analytics(workspace,filter,product.id)} currency={product.currency}/><form onSubmit={async e=>{e.preventDefault();if(await save(`products/${product.id}`,{cost:Math.round(Number(cost)*100),tags:tags.split(',').map(t=>t.trim()).filter(Boolean),group},'PATCH'))onClose();}}><h3>Cost configuration</h3><p className="hint">{workspace.mode==='fixture'?'Fixture cost changes recalculate this product’s fixture history.':'Cost changes apply prospectively. Historical imports retain their recorded COGS.'}</p><label>Unit cost ({product.currency})<input type="number" step="0.01" min="0" required value={cost} onChange={e=>setCost(e.target.value)}/></label><label>Tags (comma separated)<input value={tags} onChange={e=>setTags(e.target.value)}/></label><label>Product group<input value={group} onChange={e=>setGroup(e.target.value)}/></label><div className="form-actions"><span>Sale price {money(product.price,product.currency)}</span><button className="button primary" disabled={busy}>Save changes</button></div></form></Modal>;
}
