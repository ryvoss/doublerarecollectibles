import { setConfirmedAdminData } from "../queries/queryClient";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminQuery } from "../queries/adminQueries";
import OrderWhatIfPage from "./OrderWhatIfPage";
import { adminFetch } from "../adminFetch";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { simulateFifoConsumption } from "../../shared/fifoSimulation";

type SavedLine={id:number;productId:number;quantity:number;unitSalePrice:string|number};
type Scenario={id:number;name:string;baseSource:"CURRENT_INVENTORY";createdAt:string;updatedAt:string;lines:SavedLine[]};
type Workspace=Omit<Scenario,"id"|"createdAt"|"updatedAt">&{id:number|null;createdAt:string|null;updatedAt:string|null};
type Inventory={productId:number;itemId:string;productName:string;expectedSalePrice:number|null;availableQuantity:number;inventoryCost:number;batches:Array<{id:number;orderDate:string;quantityPurchased:number;quantityReceived:number;quantitySold:number;landedCost:number;landedUnitCost:number;previouslyAllocatedCost:number}>};
type DraftLine={productId:number;quantity:number;unitSalePrice:string};
const blank=():Workspace=>({id:null,name:"Untitled Scenario",baseSource:"CURRENT_INVENTORY",createdAt:null,updatedAt:null,lines:[]});
const money=(n:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(n);
const pct=(n:number)=>`${(n*100).toFixed(1)}%`;
const date=(s:string)=>new Date(s).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
async function apiError(r:Response,f:string){const b=await r.json().catch(()=>null);return b?.error??f}

export default function WhatIfPage() {
 const [section, setSection] = useState<"Sales" | "Orders">("Sales");
 return <><nav className="what-if-tabs" aria-label="What-If scenario type">{(["Sales", "Orders"] as const).map(value => <button key={value} type="button" className="secondary-button" aria-pressed={section === value} onClick={() => setSection(value)}>{value}</button>)}</nav>{section === "Orders" ? <OrderWhatIfPage /> : <SalesWhatIfPage />}</>;
}
function SalesWhatIfPage(){
 const client = useQueryClient();
 const list = adminQuery.scenarios<Scenario[]>("sales");
 const query = useQuery(list);
 const scenarios = query.data ?? [];
 const loading = query.isPending;
 const [workspace, setWorkspace] = useState<Workspace | null>(null);
 const [actionError, setError] = useState<string | null>(null);
 const error = actionError ?? query.error?.message;
 const load = () => query.refetch();
 function setScenarios(update: (current: Scenario[]) => Scenario[]) {

   setConfirmedAdminData(client, list.queryKey, current => update(current ?? []));
 }
 async function remove(s:Scenario){if(!window.confirm(`Delete “${s.name}”? This deletes only the hypothetical scenario.`))return;try{const r=await adminFetch(`/api/what-if-scenarios/${s.id}`,{method:"DELETE"});if(!r.ok)throw new Error(await apiError(r,"Scenario could not be deleted."));setScenarios(c=>c.filter(x=>x.id!==s.id))}catch(e){setError(e instanceof Error?e.message:"Scenario could not be deleted.")}}
 return <div className="what-if-page">
  <header className="what-if-header"><div><span className="what-if-badge">Sandboxed analysis</span><h2>What-If</h2><p>Save hypothetical scenarios without changing inventory, funds, orders, Shows, sales, or accounting records.</p></div><button type="button" className="primary-button" onClick={()=>setWorkspace(blank())}>+ New What-If</button></header>
  {error&&<div className="panel what-if-error" role="alert">{error}<button type="button" className="secondary-button" onClick={()=>void load()}>Retry</button></div>}
  <section className="panel what-if-saved"><div className="panel-header"><div><h3>Saved What-If Scenarios</h3><p>Open a scenario to continue its simulation.</p></div><span className="what-if-count">{scenarios.length} saved</span></div>
  {loading?<div className="what-if-list-state">Loading scenarios…</div>:!scenarios.length?<div className="what-if-list-state"><strong>No saved scenarios</strong><span>Create a What-If to begin.</span><button type="button" className="secondary-button" onClick={()=>setWorkspace(blank())}>Create your first scenario</button></div>:<div className="what-if-scenario-list">{scenarios.map(s=><article className="what-if-scenario-card" key={s.id} onDoubleClick={()=>setWorkspace({...s})}><div className="what-if-scenario-main"><strong>{s.name}</strong><span>Updated {date(s.updatedAt)}</span></div><div className="what-if-scenario-source"><span>Base / source</span><strong>Current Inventory</strong></div><div className="what-if-preview-metrics"><span><small>Products</small>{s.lines.length}</span><span><small>Units Planned</small>{s.lines.reduce((n,l)=>n+l.quantity,0)}</span><span><small>Status</small>Saved</span></div><button type="button" className="secondary-button" onClick={()=>setWorkspace({...s})}>Open</button><details className="what-if-action-menu"><summary aria-label={`Actions for ${s.name}`}>&hellip;</summary><div><button type="button" onClick={()=>setWorkspace({...s})}>Rename / Edit</button><button type="button" className="is-danger" onClick={()=>void remove(s)}>Delete</button></div></details></article>)}</div>}
  </section>
  {workspace&&<WorkspaceModal scenario={workspace} onClose={()=>setWorkspace(null)} onSaved={s=>{setScenarios(c=>[s,...c.filter(x=>x.id!==s.id)]);setWorkspace({...s})}} onDeleted={id=>{setScenarios(c=>c.filter(x=>x.id!==id));setWorkspace(null)}}/>}
 </div>
}

function WorkspaceModal({scenario,onClose,onSaved,onDeleted}:{scenario:Workspace;onClose:()=>void;onSaved:(s:Scenario)=>void;onDeleted:(id:number)=>void}){
 const[name,setName]=useState(scenario.name),[lines,setLines]=useState<DraftLine[]>(scenario.lines.map(l=>({productId:l.productId,quantity:l.quantity,unitSalePrice:String(l.unitSalePrice)}))),[picker,setPicker]=useState(false),[pick,setPick]=useState(""),[saving,setSaving]=useState(false),[error,setError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null);
 const stock = useQuery(adminQuery.simulationStock<Inventory[]>());
 const inventory = stock.data ?? [];
 const loading = stock.isPending;
 const initialized = useRef(false);
 useEffect(() => {
   if (!stock.data || initialized.current) return;
   initialized.current = true;
   const limits = new Map(stock.data.map(item => [item.productId, item.availableQuantity]));
   setLines(current => current.map(line => ({ ...line, quantity: Math.min(line.quantity, limits.get(line.productId) ?? 0) })));
   if (scenario.lines.some(line => line.quantity > (limits.get(line.productId) ?? 0))) setNotice("Saved quantities were reduced to current available inventory.");
 }, [stock.data, scenario.lines]);
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==="Escape"&&!saving)onClose()};window.addEventListener("keydown",key);return()=>window.removeEventListener("keydown",key)},[onClose,saving]);
 const available=inventory.filter(i=>i.availableQuantity>0&&!lines.some(l=>l.productId===i.productId));
 const rows=useMemo(()=>lines.map(line=>{const item=inventory.find(i=>i.productId===line.productId);if(!item)return{line,item:null,revenue:0,cogs:0,profit:0,margin:0,remaining:0};const sim=simulateFifoConsumption(item.batches.map(b=>({...b,orderDate:new Date(b.orderDate)})),line.quantity),revenue=Math.round(line.quantity*Number(line.unitSalePrice||0)*100)/100,cogs=Number(sim.cogs),profit=Math.round((revenue-cogs)*100)/100;return{line,item,revenue,cogs,profit,margin:revenue?profit/revenue:0,remaining:item.availableQuantity-line.quantity}}),[lines,inventory]);
 const totals=rows.reduce((t,r)=>({units:t.units+r.line.quantity,revenue:t.revenue+r.revenue,cogs:t.cogs+r.cogs,profit:t.profit+r.profit}),{units:0,revenue:0,cogs:0,profit:0}),inventoryCost=inventory.reduce((n,i)=>n+i.inventoryCost,0);
 function quantity(id:number,n:number){const max=inventory.find(i=>i.productId===id)?.availableQuantity??0,set=Math.max(0,Math.min(max,Number.isFinite(n)?Math.trunc(n):0));setLines(c=>c.map(l=>l.productId===id?{...l,quantity:set}:l))}
 function add(){const item=inventory.find(i=>i.productId===Number(pick));if(!item)return;setLines(c=>[...c,{productId:item.productId,quantity:1,unitSalePrice:String(item.expectedSalePrice??0)}]);setPick("");setPicker(false)}
 async function save(e:FormEvent){e.preventDefault();if(saving || loading)return;if(!name.trim()){setError("Enter a scenario name.");return}if(lines.some(l=>l.unitSalePrice.trim()===""||!Number.isFinite(Number(l.unitSalePrice))||Number(l.unitSalePrice)<0)){setError("Every product needs a valid hypothetical price.");return}try{setSaving(true);setError(null);const r=await adminFetch(scenario.id===null?"/api/what-if-scenarios":`/api/what-if-scenarios/${scenario.id}`,{method:scenario.id===null?"POST":"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:name.trim(),lines:lines.map(l=>({...l,unitSalePrice:Number(l.unitSalePrice)}))})});if(!r.ok)throw new Error(await apiError(r,"Scenario could not be saved."));onSaved(await r.json())}catch(e){setError(e instanceof Error?e.message:"Scenario could not be saved.")}finally{setSaving(false)}}
 async function remove(){if(scenario.id===null||!window.confirm(`Delete “${scenario.name}”? This deletes only the scenario.`))return;try{setSaving(true);const r=await adminFetch(`/api/what-if-scenarios/${scenario.id}`,{method:"DELETE"});if(!r.ok)throw new Error(await apiError(r,"Scenario could not be deleted."));onDeleted(scenario.id)}catch(e){setError(e instanceof Error?e.message:"Scenario could not be deleted.");setSaving(false)}}
 return <div className="modal-backdrop what-if-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!saving)onClose()}}><form className="modal-surface what-if-modal" role="dialog" aria-modal="true" onSubmit={save}>
  <header className="what-if-modal-header"><div className="what-if-modal-title"><span>{scenario.id===null?"New hypothetical scenario":"Saved hypothetical scenario"}</span><input value={name} maxLength={100} onChange={e=>setName(e.target.value)} aria-label="Scenario name"/><p>Current Inventory <b>·</b> {scenario.id===null?"Unsaved":"Saved scenario"}</p></div><button type="button" className="what-if-modal-close" onClick={onClose}>×</button></header>
  {stock.error && <p role="alert">{stock.error.message} <button type="button" onClick={() => void stock.refetch()}>Retry</button></p>}
  <div className="what-if-modal-body"><section className="what-if-modal-workspace"><div className="what-if-workspace-toolbar"><div><h3>Scenario Products</h3><p>Current inventory with simulated FIFO cost.</p></div><button type="button" className="primary-button" disabled={loading||!available.length} onClick={()=>setPicker(true)}>+ Add Product</button></div>
  {picker&&<div className="what-if-product-picker"><select value={pick} onChange={e=>setPick(e.target.value)} autoFocus><option value="">Select an in-stock product</option>{available.map(i=><option key={i.productId} value={i.productId}>{i.productName} · {i.availableQuantity} available</option>)}</select><button type="button" className="primary-button" disabled={!pick} onClick={add}>Add</button><button type="button" className="secondary-button" onClick={()=>setPicker(false)}>Cancel</button></div>}
  {notice&&<div className="what-if-inventory-notice">{notice}</div>}
  {!lines.length?<div className="what-if-empty what-if-modal-empty"><div className="what-if-empty-icon">+</div><h3>No products in this scenario</h3><p>Add sealed inventory to model hypothetical sales. No stock will be consumed.</p><button type="button" className="secondary-button" disabled={loading||!available.length} onClick={()=>setPicker(true)}>+ Add Product</button></div>:<div className="what-if-lines">{rows.map(r=><ProductRow key={r.line.productId} row={r} onQuantity={n=>quantity(r.line.productId,n)} onPrice={v=>setLines(c=>c.map(l=>l.productId===r.line.productId?{...l,unitSalePrice:v}:l))} onRemove={()=>setLines(c=>c.filter(l=>l.productId!==r.line.productId))}/>)}</div>}</section>
  <section className="what-if-modal-results"><div className="what-if-section-heading"><div><h3>Scenario Results</h3><p>Hypothetical totals using simulated FIFO COGS.</p></div><span>Not recorded</span></div><div className="report-metrics what-if-results"><Metric label="Revenue" value={money(totals.revenue)}/><Metric label="COGS" value={money(totals.cogs)}/><Metric label="Gross Profit" value={money(totals.profit)}/><Metric label="Gross Margin" value={totals.revenue?pct(totals.profit/totals.revenue):"—"}/><Metric label="Units Sold" value={String(totals.units)}/></div><div className="what-if-inventory-impact"><div><span>Current Inventory Cost Value</span><strong>{money(inventoryCost)}</strong></div><div><span>Consumed by Scenario</span><strong>{money(totals.cogs)}</strong></div><div><span>Remaining After Scenario</span><strong>{money(inventoryCost-totals.cogs)}</strong></div></div></section>{error&&<div className="what-if-modal-error">{error}</div>}</div>
  <footer className="what-if-modal-footer"><div>{scenario.id!==null&&<button type="button" className="danger-button" onClick={()=>void remove()}>Delete Scenario</button>}</div><div><button type="button" className="secondary-button" onClick={onClose}>Close</button><button type="submit" className="primary-button" disabled={saving||loading}>{saving?"Saving…":"Save"}</button></div></footer>
 </form></div>
}

type Row={line:DraftLine;item:Inventory|null;revenue:number;cogs:number;profit:number;margin:number;remaining:number};
function ProductRow({row,onQuantity,onPrice,onRemove}:{row:Row;onQuantity:(n:number)=>void;onPrice:(v:string)=>void;onRemove:()=>void}){
 if(!row.item)return <div className="what-if-line-missing">Product unavailable <button type="button" onClick={onRemove}>Remove</button></div>;
 return <article className="what-if-line"><div className="what-if-line-product"><strong>{row.item.productName}</strong><span>{row.item.availableQuantity} available · Expected {row.item.expectedSalePrice===null?"—":money(row.item.expectedSalePrice)}</span></div><label><span>Quantity</span><div className="what-if-quantity"><button type="button" onClick={()=>onQuantity(row.line.quantity-1)}>−</button><input type="number" min="0" max={row.item.availableQuantity} value={row.line.quantity} onChange={e=>onQuantity(Number(e.target.value))}/><button type="button" onClick={()=>onQuantity(row.line.quantity+1)}>+</button></div></label><label><span>Price / unit</span><div className="what-if-price"><b>$</b><input type="number" min="0" step=".01" value={row.line.unitSalePrice} onChange={e=>onPrice(e.target.value)}/></div></label><div className="what-if-line-metrics"><span><small>Revenue</small>{money(row.revenue)}</span><span><small>Simulated COGS</small>{money(row.cogs)}</span><span><small>Gross Profit</small>{money(row.profit)}</span><span><small>Margin</small>{row.revenue?pct(row.margin):"—"}</span><span><small>Remaining</small>{row.remaining}</span></div><button type="button" className="what-if-remove-line" onClick={onRemove}>Remove</button></article>
}
function Metric({label,value}:{label:string;value:string}){return <div className="metric-card"><span className="metric-label">{label}</span><strong className="metric-value">{value}</strong><span className="metric-detail">Hypothetical</span></div>}
