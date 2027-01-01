// Real React effects with synthetic responses only: no business API or database.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const output = await mkdtemp(path.join(os.tmpdir(), "double-rare-quick-wins-"));
await build({ stdin: { contents: `
import React from 'react';
import { createRoot } from 'react-dom/client';
import Reports from './src/client/pages/ReportsPage';
import App from './src/App';
import RootApp from './src/RootApp';
import { products as samples } from './src/client/public/inventoryFixtures';
import { previewShows } from './src/client/public/showFixtures';
import { chicagoDay } from './src/client/public/showSchedule';
import ShowAdmin from './src/client/pages/ShowsPage';
import Manager from './src/client/pages/PublicSiteManagerPage';
import { PUBLIC_SITE_DEFAULTS, EMPTY_PUBLIC_SITE_ASSETS } from './src/shared/publicSite';
import Editor from './src/client/components/StorefrontContentManager';
import AdminQueryProvider from './src/client/queries/AdminQueryProvider';
import { adminQuery } from './src/client/queries/adminQueries';
import PublicListingManager from './src/client/components/PublicListingManager';
import { useQuery, useQueryClient } from '@tanstack/react-query';
window.React = React;
const root = createRoot(document.getElementById('root'));
const editor = createRoot(document.getElementById('editor'));
window.requests = [];
window.pending = [];
window.holdPerformance = false;
window.holdFunds = false;
window.failLedger = false;
window.sessionScope = 'session-one';
window.rejectActiveVisit = false;
window.fundsResponses = [];
window.stockItem = {productId:7,itemId:'BOX-7',productName:'Fixture Box',productType:'SEALED',unitsReceived:5,unitsSold:0,unitsOnHand:5,inventoryValue:50,retailValue:100};
const fundPayload = balance => ({sealedBalance:balance, singlesBalance:'0',totalBusinessFunds:balance});
const ledger = {rows:[{id:'FUND-1',date:'2026-11-01',type:'Other Cash Movement',sourceType:'FUNDS',sourceId:1,description:'Fixture ledger entry',detail:'Fixture details',createdAt:'2026-11-01',category:'Other',amount:'1.00'}],summary:{revenue:'0',cogs:'0',grossProfit:'0',expenses:'0',netOperatingProfit:'0',inventoryPurchases:'0',inventoryCashPaid:'0',netCashMovement:'1'}};
window.failReference = false;
const emptyPerformance = revenue => ({totals:{revenue,cogs:0,grossProfit:0,grossMargin:0,unitsSold:0,saleCount:0},products:[],trends:[],shows:[],visits:[],pack:{summary:{},products:[]}});
// Only the browser fixture supplies synthetic catalog responses. Exercise the real fetch adapter.
window.catalogCalls = [];
window.catalogRows = samples.map((item, i) => ({
  slug:item.slug, name:item.name, type:item.type, language:item.language, priceCents:item.priceCents,
  availability:item.availability, description:item.description, featured:i < 4,
  imageUrl:item.image ? '/api/public/catalog-images/'+item.slug+'/'+String(i+1).padStart(64,'0')+'.webp' : null,
}));
window.fetch = async (url, init = {}) => {
  if (url === '/api/shows/41/performance' && window.calendarQA) return new Promise(() => {});
  if (url === '/api/shows' && window.managerVisits) return Response.json([{id:17,name:'Fixture Hall',active:true,venue:'Hall',location:'Madison',boothInfo:'Table 2',publicNote:null,visits:window.managerVisits}]);
  if (url === '/api/shows/17/visits' && init.method === 'POST') {
    const body = JSON.parse(init.body);
    window.managerVisits.push({...body.customerDetails,id:81,status:'PLANNED',visitDate:body.visitDate});
    return Response.json({id:81},{status:201});
  }
  if (url === '/api/shows/visits/81/customer-details' && init.method === 'PATCH') {
    window.lockedPayload=JSON.parse(init.body);
    return Response.json({id:81});
  }
  if (url === '/api/shows/visits/81' && init.method === 'PATCH') {
    const body = JSON.parse(init.body);
    window.visitEdit = body;
    Object.assign(window.managerVisits[0],body.customerDetails);
    return Response.json({id:81});
  }
  if (url === '/api/shows' && window.calendarQA) return Response.json([{id:41,name:'Recurring QA',active:true,visits:[],venue:'Hall',location:'Chicago',notes:'Internal only'}]);
  if (url === '/api/public/shows' || url.startsWith('/api/public/shows/')) {
    if (init.credentials !== 'omit') throw Error('Unexpected show credentials');
    const shows = previewShows(chicagoDay(new Date()));
    if (url === '/api/public/shows') return Response.json({shows});
    const item = shows.find(s => url === '/api/public/shows/'+s.slug);
    return item ? Response.json(item) : new Response(null,{status:404});
  }
  if (url === '/api/public/catalog' || url.startsWith('/api/public/catalog/')) {
    if (init.credentials !== 'omit' || (init.method ?? 'GET') !== 'GET') throw Error('Unexpected catalog credentials or method');
    catalogCalls.push(url);
    if (window.catalogFailure) return new Response(null, {status:503});
    if (url === '/api/public/catalog') {
      if (window.holdCatalog) await new Promise(resolve => { window.releaseCatalog = resolve; });
      return Response.json({products:catalogRows});
    }
    const product = catalogRows.find(p => url === '/api/public/catalog/'+p.slug);
    return product ? Response.json(product) : new Response(null, {status:404});
  }
  const record = {url:String(url), signal:init.signal, method:init.method || 'GET', body:init.body};
  window.requests.push(record);
  if (url === '/api/products/public-listings' && window.sampleListing) {
    if (record.method === 'PATCH') {
      const [change] = JSON.parse(record.body).updates;
      window.listingWrite = change;
      Object.assign(window.sampleListing, change);
      return Response.json({updated:1});
    }
    return Response.json([window.sampleListing]);
  }
  if (url === '/api/reports/business-intelligence') {
    return new Promise(resolve => {
      window.completeBI = () => resolve(Response.json({metadata:{schemaVersion:"1.0.0"}}, {
        headers: { "Content-Disposition": 'attachment; filename="double-rare-business-intelligence-2026-12-30.json"' },
      }));
      window.failBI = () => resolve(Response.json({error:"sensitive fixture"}, {status:500}));
    });
  }
  if (String(url).startsWith('/api/reports/performance')) {
    if (window.holdPerformance) return new Promise(resolve => window.pending.push(revenue => resolve(Response.json(emptyPerformance(revenue)))));
    return Response.json(emptyPerformance(0));
  }
  if (url === '/api/auth/csrf') return Response.json({csrfToken:'x'.repeat(40)});
  if (url === '/api/site/shows/17') {
    window.showUpdate = JSON.parse(record.body);
    return Response.json({ok:true});
  }
  if (url === '/api/site/shows') return Response.json([{id:17,name:'Fixture Hall',publicVisible:false,
    venue:'Hall',location:'Madison',boothInfo:'Table 2',publicNote:null,nextVisitDate:null,nextVisitStatus:null}]);
  if (url === '/api/site') return Response.json({
    settings:PUBLIC_SITE_DEFAULTS, assets:EMPTY_PUBLIC_SITE_ASSETS, nextShow:{name:'Fixture Hall',date:'2027-02-12'},
  });
  if (url === '/api/site/content') return Response.json({categories:[],news:[],announcements:[]});
  if (url === '/api/auth/session') return Response.json({authenticated:true,user:{id:1},cacheScope:sessionScope});
  if (url === '/api/auth/logout') return new Response(null, {status:204});
  if (url === '/api/health') return Response.json({status:'ok'});
  if (url === '/api/funds/summary') {
    if (window.holdFunds) return new Promise(resolve => fundsResponses.push(balance => resolve(Response.json(fundPayload(balance)))));
    return Response.json(fundPayload('500'));
  }
  if (url === '/api/shows/active-visit') return rejectActiveVisit ? Response.json({}, {status:401}) : Response.json({activeVisit:null});
  if (url === '/api/shows/sale-options') return Response.json([{id:3,name:'Fixture Show',visits:[{id:4,status:'ACTIVE',visitDate:'2026-11-01',finalizedAt:null}]}]);
  if (url === '/api/reports/business-position') return Response.json({
    supplierCreditBalance:0,totalBusinessValue:500,singlesInventoryValue:0,sealedFunds:500,singlesFunds:0,
    totalBusinessFunds:500,sealedInventoryCost:0,sealedInventoryOnHandCost:0,sealedInventoryInboundCost:0,
    sealedExpectedRetail:0,expectedPricingComplete:true,missingExpectedPriceProducts:0,missingExpectedPriceUnits:0,
  });
  if (String(url).startsWith('/api/accounting/ledger')) {
    return window.failLedger ? Response.json({error:'Fixture refresh failure'}, {status:503}) : Response.json(ledger);
  }
  if (url === '/api/products' && record.method === 'GET') return Response.json([{id:7,name:'Fixture Box',itemId:'BOX-7',type:'SEALED',unitType:'BOX',active:true,sellable:true,expectedSalePrice:20}]);
  if (url === '/api/orders' && record.method === 'POST') return Response.json({id:8,orderNumber:'ORD-0008',orderDate:'2026-11-01',status:'DRAFT',shippingCost:0,tariffCost:0,otherCost:0,adjustment:0});
  if (url === '/api/sales' && record.method === 'POST') return Response.json({id:9,saleNumber:'SALE-0009'});
  if (url === '/api/inventory?scope=owned') return Response.json([
    {...stockItem, catalogEligible:true, unitsInbound:0, expectedSalePrice:20, onHandInventoryValue:50, inboundInventoryValue:0},
    {...stockItem, productId:8, itemId:'BOX-8', productName:'Retired Box', catalogEligible:false,
      unitsOnHand:1, unitsInbound:1, expectedSalePrice:30, inventoryValue:40, onHandInventoryValue:20, inboundInventoryValue:20, retailValue:30},
  ]);
  if (url === '/api/pack-pools/inventory?scope=owned') return Response.json([{
    sourceBoxProductId:8, sourceBoxProductName:'Retired Box', itemId:'BOX-8', packDisplayName:'Retired Pack',
    packsOnHand:3, remainingCostBasis:9, costPerPack:3, defaultPackPrice:4, expectedRetailValue:12,
    potentialGrossProfit:3, potentialGrossMargin:0.25, poolCount:1,
  }]);
  if (url === '/api/inventory') return window.failReference ? Response.json({error:'Reference fixture failure'}, {status:400}) : Response.json([stockItem]);
  if (record.method !== 'GET') return Response.json({ok:true});
  return Response.json([]);
};
window.mount = kind => {
  root.render(kind === 'calendar' ? <AdminQueryProvider><ShowAdmin/></AdminQueryProvider> : kind === 'publishing' ? <AdminQueryProvider><PublicListingManager onClose={() => {}} /></AdminQueryProvider> : kind === 'reports' ? <AdminQueryProvider><Reports/></AdminQueryProvider> : kind === 'admin' ? <App/> : kind === 'root' ? <RootApp/> : kind === 'shared' ? <AdminQueryProvider><SharedProbe/><SharedProbe/></AdminQueryProvider> : null);
};
window.mountManager = () => editor.render(<AdminQueryProvider><Manager/></AdminQueryProvider>);
window.mountEditor = (kind = 'categories') => editor.render(<AdminQueryProvider><Editor key={kind} kind={kind}/></AdminQueryProvider>);
function SharedProbe() {
  const client = useQueryClient();
  window.inspectedClient = client;
  const inventory = useQuery(adminQuery.inventory());
  const funds = useQuery(adminQuery.funds());
  const products = useQuery(adminQuery.products());
  return <span className="probe">{inventory.data && funds.data && products.data ? 'ready' : 'pending'}</span>;
}
window.change = (selector, value) => {
  const element = document.querySelector(selector);
  const prototype = element.tagName === 'SELECT' ? HTMLSelectElement.prototype : element.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value);
  element.dispatchEvent(new Event('input', {bubbles:true}));
  element.dispatchEvent(new Event('change', {bubbles:true}));
};
window.button = (label, scope = document) => [...scope.querySelectorAll('button')].find(b => b.textContent.trim() === label || b.getAttribute('aria-label') === label || b.querySelector('strong')?.textContent === label);
window.click = (label, scope) => { const element = button(label, scope); if (!element) throw Error('Missing button: '+label); element.click(); };
window.changed = (...resources) => window.dispatchEvent(new CustomEvent('business-data-changed', {detail:resources}));
if (location.pathname.startsWith("/inventory/") || location.pathname === "/inventory" || location.pathname === "/shows" || location.pathname.startsWith("/shows/")) mount("root");
window.ready = true;
`, resolveDir: process.cwd(), loader: "tsx" }, loader: { ".woff2": "file" }, bundle: true, define: { 'import.meta.env.MODE': '"test"', 'import.meta.env.DEV': 'true' }, outfile: path.join(output, "fixture.js"), platform: "browser", format: "esm", logLevel: "silent" });

const server = createServer(async (req, res) => {
  if (/^\/api\/public\/catalog-images\/[a-z0-9-]+\/[0-9a-f]{64}\.webp$/.test(req.url)) {
    const revision = Number(req.url.split("/").pop().split(".")[0]);
    const [width,height] = [[160,128],[100,180],[200,94]][revision % 3];
    res.setHeader("Content-Type", "image/svg+xml");
    res.end('<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'"><rect width="100%" height="100%" fill="#484848"/></svg>');
  }
  else if (req.url === "/favicon.svg") {
    res.setHeader("Content-Type", "image/svg+xml");
    res.end(await readFile("public/favicon.svg"));
  }
  else if (/^\/manrope-latin-[\w-]+\.woff2$/.test(req.url)) {
    res.setHeader("Content-Type", "font/woff2");
    res.end(await readFile(path.join(output, path.basename(req.url))));
  }
  else if (req.url === "/fixture.css") { res.setHeader("Content-Type", "text/css"); res.end(await readFile(path.join(output, "fixture.css"))); }
  else if (req.url === "/fixture.js") { res.setHeader("Content-Type", "text/javascript"); res.end(await readFile(path.join(output, "fixture.js"))); }
  else res.end('<style>body{margin:0}</style><link rel="stylesheet" href="/fixture.css"><div id="root"></div><div id="editor"></div><script type="module" src="/fixture.js"></script>');
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const chrome = process.env.STOREFRONT_QA_CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = spawn(chrome, ["--headless=new", "--disable-gpu", "--no-first-run", "--disable-background-networking", "--disable-extensions", `--user-data-dir=${path.join(output, "profile")}`, "--remote-debugging-port=0", "about:blank"], { windowsHide: true, stdio: "ignore" });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
try {
  let port;
  for (let i = 0; i < 100; i++) {
    try { port = (await readFile(path.join(output, "profile/DevToolsActivePort"), "utf8")).split("\n")[0]; break; }
    catch { await pause(100); }
  }
  if (!port) throw new Error("Local Chrome did not start");
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then(res => res.json());
  socket = new WebSocket(targets.find(target => target.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0; const pending = new Map();
  const network = [];
  socket.onmessage = ({data}) => {
    const message = JSON.parse(data);
    if (message.method === "Network.requestWillBeSent") network.push(message.params.request.url);
    if (!message.id) return;
    const request = pending.get(message.id); pending.delete(message.id);
    message.error ? request.reject(new Error(JSON.stringify(message.error))) : request.resolve(message.result);
  };
  const call = (method, params) => new Promise((resolve, reject) => {
    const next = ++id; pending.set(next, {resolve, reject}); socket.send(JSON.stringify({id:next, method, params}));
  });
  const evaluate = async expression => {
    const result = await call("Runtime.evaluate", {expression, awaitPromise:true, returnByValue:true});
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  const waitFor = async expression => {
    for (let i = 0; i < 100; i++) { if (await evaluate(`Boolean(${expression})`)) return; await pause(30); }
    throw new Error(`Timed out: ${expression}; ${await evaluate("document.body.innerText")} `);
  };
  const count = url => evaluate(`requests.filter(r => r.url === ${JSON.stringify(url)}).length`);
  await call("DOM.enable");
  await call("CSS.enable");
  const headingFonts = async () => {
    const {root: doc} = await call("DOM.getDocument");
    const {nodeId} = await call("DOM.querySelector", {nodeId:doc.nodeId, selector:".public-brand strong"});
    return (await call("CSS.getPlatformFontsForNode", {nodeId})).fonts;
  };
  await call("Network.enable");
  await call("Network.setBlockedURLs", {urls:["*.woff2"]});
  await call("Page.navigate", {url:`http://127.0.0.1:${server.address().port}`});
  await waitFor("window.ready");
  const adminRootSize = await evaluate("getComputedStyle(document.documentElement).fontSize");
  await evaluate("mount('root')");
  await waitFor("document.querySelector('.public-brand strong')");
  await waitFor("[...document.fonts].some(face => face.family.includes('Manrope') && face.status === 'error')");
  assert.equal(await evaluate("document.querySelector('.public-brand strong').textContent"), "DOUBLE RARE COLLECTIBLES");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.public-brand strong')).fontFamily.includes('system-ui')"), true);
  assert.ok((await headingFonts()).some(font => !font.isCustomFont && font.glyphCount > 0));
  await call("Network.setBlockedURLs", {urls:[]});
  await evaluate("window.ready = false");
  await call("Page.reload", {ignoreCache:true});
  await waitFor("window.ready");
  const key = async (key, code) => {
    const params = {key, windowsVirtualKeyCode: code};
    await call("Input.dispatchKeyEvent", {type: "rawKeyDown", ...params});
    if (key === "Enter" || key === " ") {
      await call("Input.dispatchKeyEvent", {type: "char", ...params, text: key === "Enter" ? "\r" : key});
    }
    await call("Input.dispatchKeyEvent", {type: "keyUp", ...params});
  };
  const active = "document.querySelector('#public-navigation [aria-current=page]')?.textContent";
  const expanded = "document.querySelector('.public-menu-toggle').ariaExpanded";
  for (const [width, height, route, label] of [
    [375, 812, "/", "Home"], [820, 1180, "/inventory?q=box", "Inventory"],
    [1440, 900, "/shows/", "Shows"], [320, 640, "/unknown", "Home"],
  ]) {
    await call("Emulation.setDeviceMetricsOverride", {width, height, deviceScaleFactor: 1, mobile: false});
    await evaluate("history.replaceState({}, '', " + JSON.stringify(route) + "); requests=[]; mount('root')");
    await waitFor("document.querySelector('#root > .public-site > header .public-brand')");
    await pause(80);
    assert.equal(await evaluate("document.querySelector('.public-brand').textContent.trim()"), "DOUBLE RARE COLLECTIBLES");
    assert.deepEqual(await evaluate("[...document.querySelectorAll('#root header nav a')].map(a => [a.textContent, a.getAttribute('href')])"),
      [["Home", "/"], ["Inventory", "/inventory"], ["Shows", "/shows"]]);
    assert.equal(await evaluate(active), label);
    assert.equal(await evaluate("document.title"), label === "Home" ? "Double Rare Collectibles" : label + " | Double Rare Collectibles");
    assert.equal(await evaluate("document.querySelector('.public-brand').pathname"), "/");
    const heading = label === "Shows" ? "Upcoming Shows" : label === "Home" ? "Double Rare Collectibles" : label;
    assert.equal(await evaluate("document.querySelector('#root main h1')?.innerText ?? ''"), heading);
    assert.equal(await evaluate("document.querySelector('.public-menu-toggle').offsetWidth > 0"), width < 640);
    assert.equal(await evaluate("document.querySelector('#root nav').offsetWidth > 0"), width >= 640);
    assert.equal(await evaluate("document.querySelectorAll('#root header img').length"), 1);
    assert.equal(await evaluate("requests.length"), 0);
    assert.equal(await evaluate("getComputedStyle(document.querySelector('#root .public-site')).backgroundColor"), "rgb(16, 16, 16)");
    const pageHeight = await evaluate("document.querySelector('#root .public-site').offsetHeight");
    if (label === "Inventory") assert.ok(pageHeight > height);
    else assert.ok(pageHeight >= height);
    assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
    await evaluate("document.fonts.ready.then(() => true)");
    await evaluate("document.querySelector('.public-brand img').decode().then(() => true)");
    const brand = await evaluate(`(() => {
      const header = document.querySelector('.public-header');
      const icon = header.querySelector('img');
      const title = header.querySelector('strong');
      const image = icon.getBoundingClientRect();
      const text = title.getBoundingClientRect();
      return {
        height: header.offsetHeight,
        background: getComputedStyle(header).backgroundColor,
        color: getComputedStyle(title).color,
        weight: getComputedStyle(title).fontWeight,
        left: image.left,
        gap: text.left - image.right,
        textHeight: text.height,
        iconWidth: image.width,
        offset: Math.abs(image.top + image.height / 2 - text.top - text.height / 2),
        square: image.width === image.height && icon.naturalWidth === icon.naturalHeight,
        silent: icon.alt === "" && icon.getAttribute("src") === "/favicon.svg",
      };
    })()`);
    assert.ok(brand.height >= (width < 600 ? 56 : 64) && brand.height <= (width < 600 ? 64 : 72));
    assert.equal(brand.background, "rgb(24, 24, 24)");
    assert.equal(brand.color, "rgb(242, 242, 242)");
    assert.equal(brand.weight, "600");
    assert.ok(brand.square && brand.silent && brand.offset <= 1);
    assert.ok(Math.abs(brand.left - Math.max(16, width * 0.04, ((await evaluate("document.documentElement.clientWidth")) - 1152) / 2)) < 1);
    assert.ok(brand.gap >= 11 && brand.gap <= 13);
    assert.ok(brand.textHeight < 42);
    assert.ok(brand.iconWidth >= 36 && brand.iconWidth <= 44);
    if (width < 640) {
      await evaluate("document.querySelector('.public-menu-toggle').focus()");
      await key("Enter", 13);
      await waitFor(expanded + " === 'true'");
      await key("Tab", 9);
      assert.equal(await evaluate("document.activeElement.textContent"), "Home");
      await key("Escape", 27);
      await waitFor(expanded + " === 'false'");
      assert.equal(await evaluate("document.activeElement.matches('.public-menu-toggle')"), true);
      await key(" ", 32);
      await waitFor(expanded + " === 'true'");
      assert.ok(await evaluate("document.querySelector('#root nav').offsetTop >= document.querySelector('.public-brand').getBoundingClientRect().bottom"));
    } else {
      assert.ok(await evaluate("Math.abs(document.querySelector('#root nav').getBoundingClientRect().right + document.querySelector('.public-brand').getBoundingClientRect().left - document.documentElement.clientWidth) < 1"));
    }
    assert.equal(await evaluate("getComputedStyle(document.querySelector('nav [aria-current]')).color"), "rgb(212, 175, 55)");
    assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
    const {nodes} = await call("Accessibility.getFullAXTree");
    assert.ok(nodes.some(node => node.role.value === "banner"));
    assert.deepEqual(nodes.filter(node => node.role.value === "heading" && node.properties.some(p => p.name === "level" && p.value.value === 1)).map(node => node.name.value),
      [heading]);
    assert.ok(nodes.some(node => node.role.value === "navigation" && node.name.value === "Primary"));
    const fonts = await headingFonts();
    assert.ok(fonts.some(font => font.isCustomFont && font.familyName.includes("Manrope")));
    assert.equal(await evaluate("getComputedStyle(document.querySelector('.public-brand span')).color"), "rgb(212, 175, 55)");
    if (width === 375) {
      await key("Tab", 9);
      await key("Tab", 9);
      await key("Enter", 13);
      await waitFor("location.pathname === '/inventory' && document.querySelector('main h1')?.innerText === 'Inventory'");
      assert.equal(await evaluate(expanded), "false");
      await waitFor("document.activeElement.matches('main')");
      await evaluate("document.querySelector('.public-menu-toggle').click()");
      await waitFor(expanded + " === 'true'");
      await evaluate("document.querySelector('nav a[href=\"/shows\"]').click()");
      await waitFor(active + " === 'Shows'");
      assert.equal(await evaluate(expanded), "false");
      await evaluate("document.querySelector('.public-menu-toggle').click()");
      await waitFor(expanded + " === 'true'");
      await evaluate("history.back()");
      await waitFor(active + " === 'Inventory'");
      await waitFor(expanded + " === 'false'");
      await evaluate("history.forward()");
      await waitFor(active + " === 'Shows'");
      await evaluate("document.querySelector('.public-brand').click()");
      await waitFor("location.pathname === '/' && document.querySelector('.store-home')");
    }
    assert.equal(await evaluate("requests.length"), 0);
    await evaluate("mount('none')");
    await waitFor("!document.querySelector('#root .public-site')");
  }
  assert.equal(network.filter(url => url.endsWith(".woff2")).length, 2); // One blocked, one loaded.
  const publicOrigin = "http://127.0.0.1:" + server.address().port;
  await evaluate("history.replaceState({}, '', '/'); requests=[]; catalogCalls=[]; mount('root')");
  await waitFor("window.ready && document.querySelector('.store-home .store-product')");
  assert.deepEqual(await evaluate("catalogCalls"), ["/api/public/catalog"]);
  assert.deepEqual(await evaluate("[...document.querySelectorAll('main h2')].map(el => el.innerText)"),
    ["Next Show", "Featured Products", "Browse Inventory"]);
  for (const width of [320, 375, 768, 1024, 1440]) {
    await call("Emulation.setDeviceMetricsOverride", {width, height: 900, deviceScaleFactor: 1, mobile: false});
    const columns = await evaluate("getComputedStyle(document.querySelector('.store-home .store-grid')).gridTemplateColumns.split(' ').length");
    assert.equal(columns, width < 768 ? 2 : 4);
    assert.ok(await evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth && [...document.querySelectorAll('main a')].every(a => (a.closest('.store-show') ?? a).getBoundingClientRect().height >= 44)"));
  }
  assert.equal(await evaluate("document.querySelectorAll('main .store-product').length"), 4);
  assert.equal(await evaluate("document.querySelectorAll('main .store-show').length"), 1);
  await evaluate("scrollTo(0, document.documentElement.scrollHeight)");
  const homePosition = await evaluate("scrollY");
  assert.ok(homePosition > 0);
  const shortcuts = await evaluate("[...document.querySelectorAll('main a')].map(a => a.pathname + a.search)");
  for (const [index, path] of shortcuts.entries()) {
    await evaluate("document.querySelectorAll('main a')[" + index + "].click()");
    await waitFor("location.pathname + location.search === " + JSON.stringify(path) + " && !document.querySelector('.store-home')");
    if (path.startsWith("/inventory?")) {
      const type = new URL(path, publicOrigin).searchParams.get("type");
      const items = await evaluate("[...document.querySelectorAll('.store-product a > span:first-of-type')].map(el => el.innerText)");
      assert.ok(items.length && items.every(item => item.endsWith(type)));
    } else if (path.startsWith("/inventory/")) {
      assert.ok(await evaluate("!!document.querySelector('.store-detail article')"));
    } else if (path.startsWith("/shows/")) {
      assert.ok(await evaluate("!!document.querySelector('.store-show-detail article')"));
    } else if (path === "/shows") {
      assert.equal(await evaluate("document.querySelector('.store-next-show a').pathname"), shortcuts[1]);
    }
    await evaluate("history.back()");
    await waitFor("document.querySelector('.store-home') && Math.abs(scrollY - " + homePosition + ") < 2");
    assert.equal(await evaluate(active), "Home");
  }
  assert.equal(await evaluate("requests.length"), 0);
  console.log("PASS Homepage grid, next show, products, filtered shortcuts and history");
  for (const route of ["/inventory", "/shows"]) {
    const expected = route === "/inventory" ? "Inventory" : "Shows";
    const heading = expected === "Shows" ? "Upcoming Shows" : expected;
    await evaluate("window.ready = false");
    await call("Page.navigate", {url: publicOrigin + route});
    await waitFor("window.ready && document.querySelector('main h1')?.innerText === " + JSON.stringify(heading));
    await evaluate("window.ready = false");
    await call("Page.reload", {ignoreCache:true});
    await waitFor("window.ready && " + active + " === " + JSON.stringify(expected));
    assert.equal(await evaluate("document.querySelector('main h1').innerText"), heading);
    assert.equal(await evaluate("requests.length"), 0);
    assert.equal(await evaluate("document.title"), expected + " | Double Rare Collectibles");
  }
  for (const width of [320, 375, 390, 768, 1024, 1440, 1920]) {
    await call("Emulation.setDeviceMetricsOverride", {width, height: 900, deviceScaleFactor: 1, mobile: false});
    const schedule = await evaluate('(' + (() => {
      const rows = [...document.querySelectorAll('.store-show')];
      const dates = rows.map(row => row.querySelector('time').dateTime);
      const bounds = rows.map(row => row.getBoundingClientRect());
      const groups = [...document.querySelectorAll('.store-shows section')];
      const month = new Intl.DateTimeFormat("en-US", {month:"long", year:"numeric", timeZone:"UTC"});
      return {
        dates, names: rows.map(row => row.querySelector('h3').innerText),
        next: document.querySelector('.store-next-show h3').innerText,
        grouped: groups.slice(1).every(group => [...group.querySelectorAll('li')].every(row =>
          month.format(new Date(row.querySelector('time').dateTime)) === group.querySelector('h2').textContent)),
        sizes: groups.map(group => group.querySelectorAll('li').length),
        ranges: rows.filter(row => row.querySelectorAll('time').length === 2).length,
        simple: rows.find(row => row.querySelector('h3').innerText === 'Community Card Exchange').querySelectorAll('p').length,
        links: rows.map(row => row.querySelector('h3 a').pathname),
        actions: document.querySelectorAll('main button, main input, main [tabindex]').length,
        fits: document.documentElement.scrollWidth <= document.documentElement.clientWidth &&
          rows.every((row, i) => (!i || bounds[i].top >= bounds[i-1].bottom - 1) &&
            row.scrollWidth <= row.clientWidth && row.querySelector('h3').scrollHeight <= row.querySelector('h3').offsetHeight + 1),
      };
    }).toString() + ')()');
    assert.deepEqual(schedule.dates, [...schedule.dates].sort());
    assert.equal(schedule.next, "Lakeside Card Show");
    assert.equal(new Set(schedule.links).size, 6);
    assert.equal(schedule.names.filter(name => name === schedule.next).length, 2);
    assert.ok(schedule.links.every(path => /^\/shows\/[a-z0-9-]+$/.test(path)));
    assert.deepEqual(schedule.links.filter((_, i) => schedule.names[i] === schedule.next),
      ["/shows/lakeside-madison-01", "/shows/lakeside-madison-02"]);
    assert.deepEqual(schedule.sizes, [1, 3, 2]);
    assert.ok(schedule.fits && schedule.grouped, "Show rows must fit and stay grouped at " + width);
    assert.equal(schedule.ranges, 2);
    assert.equal(schedule.simple, 1);
    assert.equal(schedule.actions, 0);
    assert.equal(await evaluate("requests.length"), 0);
  }
  await call("Emulation.clearDeviceMetricsOverride");
  const showTree = await call("Accessibility.getFullAXTree");
  const showRoles = showTree.nodes.map(node => node.role.value);
  assert.equal(showRoles.filter(role => role === "listitem").length, 6);
  assert.equal(showRoles.filter(role => role === "list").length, 3);
  assert.equal(await evaluate("document.querySelectorAll('main h3').length"), 6);
  assert.equal(await evaluate("document.querySelectorAll('main time[datetime]').length"), 8);
  const eventLinks = showTree.nodes.filter(node => node.role.value === "link" && node.name.value.includes("Lakeside Card Show"));
  assert.equal(new Set(eventLinks.map(node => node.name.value)).size, 2);
  const rangeLink = showTree.nodes.find(node => node.role.value === "link" && node.name.value.startsWith("Midwest Trading"));
  assert.match(rangeLink.name.value, /[0-9]{4} to .+, [0-9]{4}$/);
  console.log("PASS Upcoming Shows ordering, groups, responsive rows, optional fields and isolated show responses");
  await call("Emulation.setDeviceMetricsOverride", {width:375, height:500, deviceScaleFactor:1, mobile:false});
  const showBack = "document.querySelector('.store-show-detail .store-back')";
  const showArticle = "document.querySelector('.store-show-detail article')";
  const showTitle = "document.querySelector('.store-show-detail h1')?.innerText";
  const showLink = "document.querySelector('.store-show:last-child a[href$=madison-02]')";
  await evaluate(showLink + ".focus()");
  await evaluate("window.scrollTo(0,document.documentElement.scrollHeight)");
  await pause(100);
  const showPosition = await evaluate("scrollY");
  assert.ok(showPosition > 100);
  await key("Enter", 13);
  await waitFor(showArticle + " && document.activeElement === " + showBack);
  assert.equal(await evaluate("location.pathname"), "/shows/lakeside-madison-02");
  assert.equal(await evaluate(active), "Shows");
  assert.ok(await evaluate("document.querySelector('article').innerText.includes('Madison Collectors Hall')"));
  assert.equal(await evaluate("document.querySelectorAll('article a[target]').length"), 0);
  const restoredShows = async () => {
    await waitFor("document.querySelector('.store-shows') && Math.abs(scrollY - " + showPosition + ") < 2");
    assert.equal(await evaluate("document.activeElement === " + showLink), true);
  };
  await evaluate("history.back()");
  await restoredShows();
  await evaluate("history.forward()");
  await waitFor(showArticle);
  await evaluate("window.ready = false");
  await call("Page.reload", {ignoreCache:true});
  await waitFor("window.ready && " + showArticle);
  await evaluate(showBack + ".click()");
  await restoredShows();
  await evaluate("document.querySelector('.public-menu-toggle').click()");
  await evaluate("document.querySelector('#public-navigation a[href$=inventory]').click()");
  await waitFor("location.pathname === '/inventory' && document.querySelector('.store-grid')");
  await evaluate("history.back()");
  await restoredShows();
  await evaluate("document.querySelector('.store-next-show a').click()");
  await waitFor("location.pathname === '/shows/lakeside-madison-01' && " + showArticle);
  assert.equal(await evaluate(active), "Shows");
  assert.equal(await evaluate("document.querySelectorAll('article time').length"), 1);
  assert.equal(await evaluate("document.querySelector('article h2').innerText"), "Lakeside Community Hall");
  const detailsText = await evaluate("document.querySelector('.store-show-detail article').innerText");
  for (const field of ["9 AM to 3 PM", "Free admission", "Table 18", "east entrance", "Madison, WI 53703"]) {
    assert.ok(detailsText.includes(field), "Expected show information: " + field);
  }
  const destinations = await evaluate("[...document.querySelectorAll('article a')].map(a=>[a.innerText,a.href,a.target,a.rel])");
  assert.equal(destinations.length, 3);
  assert.equal(destinations[0][0], "Get Directions");
  const mapUrl = new URL(destinations[0][1]);
  assert.equal(mapUrl.origin, "https://www.google.com");
  assert.equal(mapUrl.searchParams.get("query"), "151 Example Street, Madison, WI 53703");
  assert.equal(destinations[1][0], "Official Event Website");
  assert.equal(destinations[1][1], "https://example.org/");
  for (const [, , target, rel] of destinations.slice(0,2)) {
    assert.equal(target, "_blank");
    assert.equal(rel, "noopener noreferrer");
  }
  assert.equal(destinations[2][0], "Browse Inventory");
  assert.equal(destinations[2][1], publicOrigin + "/inventory");
  assert.equal(await evaluate("requests.length"), 0);
  for (const width of [320, 375, 390, 768, 1024, 1440]) {
    await call("Emulation.setDeviceMetricsOverride", {width,height:900,deviceScaleFactor:1,mobile:false});
    assert.ok(await evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"));
    assert.ok(await evaluate("[...document.querySelectorAll('main a')].every(el=>el.offsetHeight >= 44)"));
    assert.equal(await evaluate("document.querySelectorAll('article time').length"), 1);
  }
  const {nodes: detailNodes} = await call("Accessibility.getFullAXTree");
  assert.ok(detailNodes.some(node => node.role.value === "heading" && node.name.value === "Lakeside Card Show"));
  assert.equal(await evaluate("document.querySelectorAll('main button, main form, main iframe').length"), 0);
  for (const slug of ["riverfront-weekend-01", "community-card-exchange-01", "old-town-exchange-01", "unknown", "invalid/nested"]) {
    await evaluate("window.ready = false");
    await call("Page.navigate", {url:publicOrigin + "/shows/" + slug});
    await waitFor("window.ready && " + showTitle);
    assert.equal(await evaluate(active), "Shows");
    assert.equal(await evaluate(showBack + ".pathname"), "/shows");
    if (slug === "riverfront-weekend-01") {
      assert.equal(await evaluate("document.querySelectorAll('article time').length"), 2);
      assert.match(await evaluate("document.querySelector('article').innerText"), /B12/);
      assert.equal(await evaluate("document.querySelectorAll('article a[target]').length"), 1);
    } else if (slug === "community-card-exchange-01") {
      assert.equal(await evaluate("document.querySelectorAll('article section, article a[target]').length"), 0);
    } else if (slug === "old-town-exchange-01") {
      assert.match(await evaluate("document.querySelector('.store-show-status').innerText"), /^Past show/);
    } else {
      assert.equal(await evaluate(showTitle), "Show Not Found");
      assert.equal(await evaluate(showArticle), null);
    }
    assert.equal(await evaluate("requests.length"), 0);
  }
  await evaluate(showBack + ".click()");
  await waitFor("location.pathname === '/shows' && document.querySelectorAll('.store-show').length === 6");
  assert.equal(await evaluate("scrollY"), 0);
  await evaluate("document.querySelector('.store-next-show a').click()");
  await waitFor(showArticle);
  await evaluate("window.beforeShowBrowse = performance.timeOrigin; document.querySelector('.store-show-inventory a').click()");
  await waitFor("location.pathname === '/inventory' && document.querySelector('.store-grid')");
  assert.equal(await evaluate("requests.length"), 0);
  assert.equal(await evaluate("window.beforeShowBrowse === performance.timeOrigin"), true);
  console.log("PASS Show links, direct loads, repeated occurrences, history, dates, secure external actions and missing pages");
  await waitFor("document.querySelectorAll('.store-product').length === 12");
  await evaluate("window.scrollTo(0, 0)");
  await evaluate("Promise.all([document.fonts.ready, ...Array.from(document.querySelectorAll('.store-product img'), i => i.decode())]).then(() => true)");
  for (const [width, columns] of [
    [320, 2], [375, 2], [390, 2], [768, 3],
    [1024, 4], [1440, 4], [1920, 4],
  ]) {
    await call("Emulation.setDeviceMetricsOverride", {width, height: 920, deviceScaleFactor: 1, mobile: false});
    const metrics = await evaluate('(' + (() => {
      const catalog = document.querySelector('.store-catalog');
      const grid = catalog.querySelector('ul');
      const categories = catalog.querySelector('.store-categories');
      const cards = [...grid.children];
      const bounds = cards.map(card => card.getBoundingClientRect());
      const boxes = cards.map(card => card.querySelector('.store-product-image').getBoundingClientRect());
      const aligned = ['h2', '.store-product a > span', 'strong', '.store-availability'].every(selector =>
        cards.every((card, i) => {
          const first = bounds.findIndex(rect => rect.top === bounds[i].top);
          const top = node => node.querySelector(selector).getBoundingClientRect().top;
          return Math.abs(top(cards[first]) - top(card)) < 1;
        }));
      return {
        tabOrder: [...catalog.querySelectorAll('.store-toolbar select, .store-toolbar label')].every((el, i, fields) =>
          !i || el.offsetTop > fields[i-1].offsetTop || el.offsetLeft > fields[i-1].offsetLeft),
        columns: bounds.filter(rect => rect.top === bounds[0].top).length,
        square: boxes.every(box => Math.abs(box.width - box.height) < 1 && box.width > 100),
        contained: [...grid.querySelectorAll('img')].every(img => getComputedStyle(img).objectFit === 'contain'),
        proportions: new Set([...grid.querySelectorAll('img')].map(img => img.naturalWidth / img.naturalHeight)).size,
        missing: [...grid.querySelectorAll('.store-product-image')].filter(el => el.innerText === 'Image unavailable').length,
        aligned,
        overflow: document.documentElement.scrollWidth > innerWidth || [...catalog.querySelectorAll('li, h2, strong, span')].some(el => el.scrollWidth > el.clientWidth + 1),
        linked: grid.querySelectorAll('li > a[href^="/inventory/"]').length === cards.length && !grid.querySelector('button'),
        scrollable: categories.scrollWidth > categories.clientWidth,
        fullWidth: Math.abs(grid.offsetWidth - catalog.offsetWidth) < 1,
        controls: catalog.querySelectorAll('input:enabled, select:enabled').length,
        layoutOrder: [...catalog.children].map(el => el.className),
        count: catalog.querySelector('.store-results > p').innerText,
        longest: Math.max(...cards.map(card => card.querySelector('h2').offsetHeight)),
        clipped: cards.some(card => card.querySelector('h2').scrollHeight > card.querySelector('h2').offsetHeight),
        inFrame: [...grid.querySelectorAll('img')].every(img => img.offsetHeight <= img.parentElement.offsetHeight && img.offsetWidth <= img.parentElement.offsetWidth),
        headerMatches: Math.abs(grid.getBoundingClientRect().right - document.querySelector('.public-header-inner').getBoundingClientRect().right) < 1,
        alignedWithHeader: Math.abs(
          catalog.getBoundingClientRect().left - document.querySelector('.public-brand').getBoundingClientRect().left
        ) < 1,
        resultsAligned: Math.abs(grid.getBoundingClientRect().left - catalog.querySelector('.store-results > p').getBoundingClientRect().left) < 1,
        controlFont: getComputedStyle(catalog.querySelector('input')).fontFamily,
        titleWeight: getComputedStyle(cards[0].querySelector('h2')).fontWeight,
        priceSize: parseFloat(getComputedStyle(cards[0].querySelector('strong')).fontSize),
        image: boxes[0].width,
      };
    }).toString() + ')()');
    console.log("Inventory", width, columns, "columns", metrics.image.toFixed(1), "px image", metrics.longest, "px tallest name");
    assert.equal(metrics.columns, columns);
    assert.ok(metrics.tabOrder);
    assert.equal(metrics.controls, 4);
    assert.deepEqual(metrics.layoutOrder, ['store-search', 'store-categories', 'store-toolbar', 'store-results', 'store-grid']);
    assert.ok(metrics.fullWidth);
    if (width <= 390) assert.ok(metrics.scrollable);
    assert.ok(metrics.square && metrics.contained && metrics.aligned && metrics.linked);
    assert.equal(metrics.overflow, false);
    assert.ok(await evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"));
    assert.ok(await evaluate("[...document.querySelectorAll('.store-toolbar select, .store-toolbar label, .store-categories button')].every(el => el.offsetHeight >= 44)"));
    assert.ok(metrics.inFrame && !metrics.clipped);
    assert.ok(metrics.headerMatches && metrics.alignedWithHeader && metrics.resultsAligned);
    assert.ok(metrics.controlFont.includes("Manrope"));
    assert.equal(metrics.titleWeight, "600");
    assert.ok(metrics.priceSize > 16);
    assert.equal(metrics.proportions, 3);
    assert.equal(metrics.missing, 2);
    assert.match(metrics.count, /^12 products/);
    assert.ok(metrics.longest > 30);
    assert.equal(await evaluate("requests.length"), 0);
  }
  const results = "document.querySelector('[role=status]').innerText";
  const titles = "[...document.querySelectorAll('.store-product h2')].map(node => node.innerText)";
  const stockOnly = "document.querySelector('.store-toolbar input')";
  const searchInput = "document.querySelector('.store-search input')";
  const category = type => "document.querySelector('.store-categories button:nth-child(" + type + ")')";
  const selectOption = async (name, value) => {
    await evaluate('(' + ((label, option) => {
      const field = document.querySelector('.store-toolbar select[aria-label="' + label + '"]');
      field.value = option;
      field.dispatchEvent(new Event('change', {bubbles:true}));
    }).toString() + ')(' + JSON.stringify(name) + ',' + JSON.stringify(value) + ')');
  };
  const expectCount = async n => waitFor(results + ".startsWith('" + n + " product')");
  const initial = await evaluate(titles);
  const beforeFilters = await evaluate("catalogCalls.length");
  for (const query of ["Japanese 151", "Scarlet and Violet 151", "Scarlet & Violet 151"]) {
    await evaluate(searchInput + ".focus()");
    await call("Input.insertText", {text:query});
    await expectCount(1);
    assert.deepEqual(await evaluate(titles), ["Scarlet & Violet 151"]);
    await evaluate("document.querySelector('.store-search button').click()");
    await expectCount(12);
  }
  assert.equal(await evaluate("catalogCalls.length"), beforeFilters);
  const statuses = "[...document.querySelectorAll('.store-availability')].map(el => el.textContent)";
  assert.deepEqual(await evaluate(statuses + ".slice(-2)"), ["Sold out", "Sold out"]);
  assert.equal(await evaluate("document.querySelector('.store-grid h2 + span').innerText"), "Japanese " + String.fromCharCode(183) + " Booster box");
  assert.equal(await evaluate("document.querySelectorAll('.store-availability[data-status=\"Low stock\"]').length"), 3);
  assert.equal(await evaluate("document.querySelectorAll('.store-categories button[aria-pressed=true]').length"), 1);
  await evaluate(stockOnly + ".click()");
  await expectCount(10);
  assert.equal(await evaluate(statuses + ".includes('Low stock')"), true);
  assert.equal(await evaluate(statuses + ".includes('Sold out')"), false);
  await evaluate(stockOnly + ".click()");
  await expectCount(12);
  assert.deepEqual(initial.slice(-2), ["Destined Rivals", "Eevee Heroes"]);
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.store-toolbar select:first-child option')].map(o=>o.value)"),
    ["", "English", "Japanese", "Korean", "Simplified Chinese"]);
  assert.equal(await evaluate("document.querySelectorAll('.store-categories button').length"), 6);
  assert.equal(await evaluate("document.querySelector('.store-results button')"), null);
  await evaluate(searchInput + ".focus()");
  for (const text of ["  GeM ", "  CHINESE   pack "]) await call("Input.insertText", {text});
  await expectCount(1);
  assert.deepEqual(await evaluate(titles), ["Gem Pack Vol. 2"]);
  assert.equal(await evaluate("new URLSearchParams(location.search).get('q').trim()"), "GeM   CHINESE   pack");
  await evaluate("history.back()");
  await expectCount(12);
  await evaluate("history.forward()");
  await expectCount(1);
  await key("Tab", 9);
  await waitFor("document.activeElement.textContent === 'Clear search'");
  await key("Enter", 13);
  await expectCount(12);
  assert.equal(await evaluate("document.activeElement === " + searchInput), true);
  await key("Tab", 9);
  await key("Tab", 9);
  await key("Enter", 13);
  await expectCount(4);
  assert.equal(await evaluate(category(2) + ".ariaPressed"), "true");
  await selectOption("Language", "Korean");
  await expectCount(1);
  assert.deepEqual(await evaluate(titles), ["Eevee Heroes"]);
  await evaluate(stockOnly + ".focus()");
  await key(" ", 32);
  await expectCount(0);
  await waitFor("document.querySelector('.store-no-matches') && !document.querySelector('.store-grid')");
  assert.equal(await evaluate("document.querySelectorAll('.store-results button').length"), 1);
  const clearFilters = "document.querySelector('.store-results button')";
  assert.equal(await evaluate(clearFilters + ".offsetHeight >= 44"), true);
  await key("Tab", 9);
  assert.equal(await evaluate("document.activeElement.getAttribute('aria-label')"), "Sort products");
  await key("Tab", 9);
  await waitFor("document.activeElement === " + clearFilters);
  await key("Enter", 13);
  await waitFor("document.activeElement === " + searchInput);
  await expectCount(12);
  assert.equal(await evaluate("location.search"), "");
  await call("Input.insertText", {text:"  JAPANESE   booster boxes  "});
  await expectCount(2);
  assert.deepEqual(await evaluate(titles), ["Scarlet & Violet 151", "Black Bolt"]);
  await evaluate("document.querySelector('.store-results button').click()");
  await expectCount(12);
  await selectOption("Sort products", "price-asc");
  await waitFor("document.querySelector('.store-product strong').textContent === '$4.25'");
  const ascending = await evaluate(titles);
  assert.equal(ascending.at(-1), "Sword & Shield Ultra-Premium Collection: Charizard");
  assert.ok(ascending.indexOf("Eevee Heroes") < ascending.indexOf("Black Bolt"));
  await selectOption("Sort products", "price-desc");
  assert.deepEqual(await evaluate(titles), [...ascending].reverse());
  await selectOption("Sort products", "name");
  const names = await evaluate(titles);
  assert.deepEqual(names, [...initial].sort((a, b) => a.localeCompare(b, "en")));
  await evaluate(category(4) + ".click()");
  await selectOption("Language", "Simplified Chinese");
  await evaluate(stockOnly + ".click()");
  await evaluate(searchInput + ".focus()");
  await call("Input.insertText", {text:"Gem"});
  await expectCount(1);
  assert.equal(await evaluate("requests.length"), 0);
  await evaluate("window.ready = false");
  await call("Page.reload", {ignoreCache:true});
  await waitFor("window.ready && document.querySelectorAll('.store-product').length === 1");
  assert.deepEqual(await evaluate(titles), ["Gem Pack Vol. 2"]);
  assert.equal(await evaluate(searchInput + ".value"), "Gem");
  assert.equal(await evaluate(stockOnly + ".checked"), true);
  assert.equal(await evaluate(category(4) + ".ariaPressed"), "true");
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.store-toolbar select')].map(item => item.value)"), ["Simplified Chinese", "name"]);
  await evaluate("document.querySelector('.store-results button').click()");
  await expectCount(12);
  assert.equal(await evaluate("location.search"), "?sort=name");
  assert.deepEqual(await evaluate(titles), names);
  assert.equal(await evaluate("requests.length"), 0);
  await evaluate("history.pushState({}, '', '/inventory?language=unknown&type=empty&sort=constructor&stock=0'); dispatchEvent(new PopStateEvent('popstate'))");
  await waitFor("document.querySelector('.store-toolbar select:last-child').value === 'default'");
  assert.deepEqual(await evaluate(titles), initial);
  assert.equal(await evaluate("document.querySelector('.store-results button')"), null);
  assert.equal(await evaluate("requests.length"), 0);
  console.log("PASS Inventory search, categories, combined filters, stock, sorting, keyboard, history and refresh");
  console.log("PASS Inventory layout with isolated public API responses and no private requests");
  await evaluate("document.querySelector('nav a').click()");
  await waitFor("location.pathname === '/' && document.querySelector('.store-home')");
  await call("Emulation.setDeviceMetricsOverride", {width:375, height:680, deviceScaleFactor:1, mobile:false});
  await evaluate("history.replaceState({}, '', '/inventory?q=collection&type=Collection+box&language=English&stock=1&sort=price-asc'); dispatchEvent(new PopStateEvent('popstate'))");
  await expectCount(3);
  const listing = await evaluate("location.href");
  const link = "document.querySelector('.store-product:last-child a')";
  await evaluate(link + ".focus()");
  await evaluate("scrollTo(0, document.documentElement.scrollHeight)");
  await pause(100);
  const position = await evaluate("scrollY");
  assert.ok(position > 100);
  const detail = await evaluate(link + ".href");
  const listingPrice = await evaluate("document.querySelector('.store-product:last-child strong').innerText");
  await key("Enter", 13);
  await waitFor("document.querySelector('.store-detail article') && scrollY === 0");
  assert.equal(await evaluate("location.href"), detail);
  await waitFor("document.activeElement.matches('.store-back')");
  assert.equal(await evaluate("document.querySelector('article h1').innerText"), "Sword & Shield Ultra-Premium Collection: Charizard");
  assert.equal(await evaluate(active), "Inventory");
  assert.equal(await evaluate("document.querySelector('.store-detail strong').innerText"), listingPrice);
  assert.equal(await evaluate("document.querySelector('.store-detail .store-availability').innerText"), "In stock");
  assert.equal(await evaluate("document.querySelectorAll('.store-detail section').length"), 1);
  for (const width of [320, 375, 768, 1024, 1440]) {
    await call("Emulation.setDeviceMetricsOverride", {width, height:680, deviceScaleFactor:1, mobile:false});
    const layout = await evaluate('(' + (() => {
      const img = document.querySelector('article img');
      const heading = document.querySelector('article h1');
      const frame = img.parentElement.getBoundingClientRect();
      const text = heading.getBoundingClientRect();
      return {
        stacked: frame.bottom <= text.top,
        side: frame.right < text.left,
        overflow: document.documentElement.scrollWidth > innerWidth || heading.scrollHeight > heading.clientHeight,
        fit: getComputedStyle(img).objectFit,
        square: Math.abs(frame.width - frame.height) < 1,
      };
    }).toString() + ')()');
    assert.equal(layout.stacked, width < 768);
    assert.equal(layout.side, width >= 768);
    assert.ok(layout.square && !layout.overflow && layout.fit === 'contain');
  }
  await call("Emulation.setDeviceMetricsOverride", {width:375, height:680, deviceScaleFactor:1, mobile:false});
  const restored = async () => {
    await waitFor("document.querySelectorAll('.store-product').length === 3 && Math.abs(scrollY - " + position + ") < 2");
    assert.equal(await evaluate("location.href"), listing);
    assert.equal(await evaluate("document.activeElement.href"), detail);
    assert.equal(await evaluate(link + ".href"), detail);
  };
  await evaluate("history.back()");
  await restored();
  await evaluate("history.forward()");
  await waitFor("document.querySelector('.store-detail article')");
  await evaluate("window.ready = false");
  await call("Page.reload", {ignoreCache:true});
  await waitFor("window.ready && document.querySelector('.store-detail article')");
  await evaluate("document.querySelector('.store-back').click()");
  await restored();
  for (const width of [375, 1024]) {
    await call("Emulation.setDeviceMetricsOverride", {width, height:400, deviceScaleFactor:1, mobile:false});
    await evaluate("scrollTo(0, 0)");
    if (width < 640) {
      await evaluate("document.querySelector('.public-menu-toggle').click()");
      await waitFor(expanded + " === 'true'");
    }
    await evaluate("scrollTo(0, 120)");
    await pause(80);
    const gridY = await evaluate("scrollY");
    assert.ok(gridY > 0);
    await evaluate("document.querySelector('#public-navigation a[href$=shows]').click()");
    await waitFor("document.querySelector('.store-shows') && scrollY === 0");
    assert.equal(await evaluate(expanded), "false");
    assert.equal(await evaluate(active), "Shows");
    await evaluate("history.back()");
    await waitFor("document.querySelector('.store-grid') && Math.abs(scrollY - " + gridY + ") < 2");
    assert.equal(await evaluate("location.href"), listing);
    assert.equal(await evaluate(active), "Inventory");
    await evaluate("history.forward()");
    await waitFor("document.querySelector('.store-shows') && scrollY === 0");
    await evaluate("history.back()");
    await waitFor("document.querySelector('.store-grid') && Math.abs(scrollY - " + gridY + ") < 2");
  }
  await evaluate("document.querySelector('.store-product img').click()");
  await waitFor("document.querySelector('.store-detail article')");
  assert.equal(await evaluate("requests.length"), 0);
  for (const slug of ["destined-rivals", "gem-pack-vol-2", "missing-product", "invalid/extra"]) {
    await evaluate("window.ready = false");
    await call("Page.navigate", {url: publicOrigin + "/inventory/" + slug});
    await waitFor("window.ready && document.querySelector('.store-detail h1')");
    assert.equal(await evaluate("document.querySelector('.store-back').pathname"), "/inventory");
    assert.equal(await evaluate("document.querySelector('.store-back').search"), "");
    if (slug === "destined-rivals") {
      assert.equal(await evaluate("document.querySelector('.store-product-image').innerText"), "Image unavailable");
      assert.equal(await evaluate("document.querySelector('.store-availability').innerText"), "Sold out");
      assert.equal(await evaluate("document.querySelectorAll('article section').length"), 0);
    } else if (slug === "gem-pack-vol-2") {
      assert.equal(await evaluate("document.querySelectorAll('article dt').length"), 0);
      assert.equal(await evaluate("document.querySelector('.store-availability').innerText"), "Low stock");
      await evaluate("document.querySelector('article img').dispatchEvent(new Event('error'))");
      await waitFor("document.querySelector('.store-product-image').innerText === 'Image unavailable'");
    } else {
      assert.equal(await evaluate("document.querySelector('main h1').innerText"), "Product Not Found");
      assert.equal(await evaluate("document.querySelector('article')"), null);
    }
    assert.equal(await evaluate("requests.length"), 0);
  }
  await evaluate("document.querySelector('.store-back').click()");
  await expectCount(12);
  await evaluate("window.ready = false");
  await call("Page.navigate", {url:publicOrigin + "/inventory/white-flare"});
  await waitFor("window.ready && document.querySelector('.store-detail article')");
  await evaluate("document.querySelector('.store-back').focus()");
  await key("Enter", 13);
  await expectCount(12);
  await waitFor("document.activeElement.matches('main')");
  assert.equal(await evaluate("scrollY"), 0);
  await key("Tab", 9);
  assert.equal(await evaluate("document.activeElement === " + searchInput), true);
  assert.equal(await evaluate("requests.length"), 0);
  console.log("PASS product links, history, scroll restoration, responsive details and missing products");
  const openCatalogScenario = async (path, setup) => {
    await evaluate("mount('none')");
    await waitFor("!document.querySelector('#root .public-site')");
    await evaluate("history.replaceState({}, '', " + JSON.stringify(path) + "); catalogCalls=[]; " + setup + "; mount('root')");
  };
  await openCatalogScenario("/", "window.originalRows=catalogRows; catalogRows=catalogRows.map(row=>({...row,featured:false}))");
  await waitFor("document.querySelector('.store-home nav')");
  assert.equal(await evaluate("document.querySelector('.store-home .store-grid')"), null);
  await openCatalogScenario("/", "catalogRows=originalRows.map((row,i)=>({...row,featured:i>0}))");
  await waitFor("document.querySelectorAll('.store-home .store-product').length===4");
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.store-home .store-product a')].map(a=>a.pathname)"),
    await evaluate("catalogRows.filter(row=>row.featured && row.availability!=='Sold out').slice(0,4).map(row=>'/inventory/'+row.slug)"));
  await openCatalogScenario("/inventory", "catalogRows=[]; window.holdCatalog=true");
  await waitFor("window.releaseCatalog && document.querySelector('main [role=status]')?.textContent.includes('Loading inventory')");
  await evaluate("holdCatalog=false; releaseCatalog()");
  await waitFor("document.querySelector('.store-inventory p')?.textContent.includes('No products')");
  assert.deepEqual(await evaluate("catalogCalls"), ["/api/public/catalog"]);
  await openCatalogScenario("/inventory", "window.catalogFailure=true");
  await waitFor("document.querySelector('main [role=alert] button')");
  await evaluate("catalogFailure=false; catalogRows=[{...originalRows[0],imageUrl:'https://example.invalid/secret',priceCents:0}]; document.querySelector('main [role=alert] button').click()");
  await expectCount(1);
  assert.equal(await evaluate("document.querySelector('.store-product strong').textContent"), "$0.00");
  assert.equal(await evaluate("document.querySelector('.store-product-image').textContent"), "Image unavailable");
  // Return from a different tab before the catalog's normal freshness window expires.
  const revisit = () => evaluate("window.dispatchEvent(new Event('visibilitychange'))");
  await evaluate("catalogRows=[{...catalogRows[0],priceCents:1625,availability:'Low stock'}]");
  await revisit();
  await waitFor("document.querySelector('.store-product strong')?.textContent === '$16.25'");
  assert.equal(await evaluate("document.querySelector('.store-availability').textContent"), "Low stock");
  await evaluate("catalogRows=[{...catalogRows[0],priceCents:1725}]; document.querySelector('.store-product a').click()");
  await waitFor("document.querySelector('.store-detail article strong')?.textContent === '$17.25'");
  await evaluate("history.back()");
  await waitFor("document.querySelector('.store-product strong')?.textContent === '$17.25'");
  assert.equal(await evaluate("document.querySelector('.store-availability').textContent"), "Low stock");
  assert.equal(await evaluate("catalogCalls.filter(url=>url==='/api/public/catalog').length"), 3);
  await evaluate("catalogRows=[]; document.querySelector('.store-product a').click()");
  await waitFor("document.querySelector('.store-detail h1')?.innerText === 'Product Not Found'");
  await evaluate("history.back()");
  await waitFor("document.querySelector('.store-inventory p')?.textContent.includes('No products')");
  await openCatalogScenario("/inventory/" + await evaluate("originalRows[0].slug"), "catalogFailure=true");
  await waitFor("document.querySelector('.store-detail [role=alert] button')");
  await evaluate("catalogFailure=false; catalogRows=originalRows; document.querySelector('.store-detail button').click()");
  await waitFor("document.querySelector('.store-detail article')");
  assert.equal(await evaluate("catalogCalls.length"), 2);
  await evaluate("catalogRows=[]");
  await revisit();
  await waitFor("document.querySelector('.store-detail h1')?.innerText === 'Product Not Found'");
  assert.equal(await evaluate("document.querySelector('.store-detail article')"), null);
  await evaluate("catalogRows=originalRows");
  await revisit();
  await waitFor("document.querySelector('.store-detail article')");
  // A missing detail removes its card. Re-publication must also restore the grid on Back.
  await evaluate("document.querySelector('.store-back').click()");
  await expectCount(12);
  await evaluate("document.querySelector('.store-product a').click()");
  await waitFor("document.querySelector('.store-detail article')");
  await evaluate("catalogRows=catalogRows.slice(1)");
  await revisit();
  await waitFor("document.querySelector('.store-detail h1')?.innerText === 'Product Not Found'");
  await evaluate("catalogRows=originalRows");
  await revisit();
  await waitFor("document.querySelector('.store-detail article')");
  await evaluate("history.back()");
  await expectCount(12);
  console.log("PASS visibility return refreshes the current grid and rechecks hidden or republished details");
  console.log("PASS catalog empty, unfeatured, price zero, unsafe image, unpublication, retry and detail states");
  await evaluate("document.querySelector('nav a').click()");
  await waitFor("location.pathname === '/' && document.querySelector('.store-home')");
  await evaluate("mount('none')");
  await waitFor("!document.querySelector('#root .public-site')");
  // Only the local mock derivative endpoint is allowed for synthetic images.
  const publicRequests = network;
  assert.deepEqual(publicRequests.filter(url => !url.startsWith(publicOrigin + "/") || (url.includes("/api/") && !url.startsWith(publicOrigin + "/api/public/catalog-images/"))), []);
  await evaluate("mount('none')"); await pause(50);
  await evaluate("window.calendarQA=true;mount('calendar')");
  await waitFor("document.querySelector('.show-admin-menu summary')");
  await evaluate("document.querySelector('.show-admin-menu summary').click(); click('Add Visit')");
  await waitFor("document.querySelector('form details summary')");
  await evaluate("document.querySelector('form details summary').click()");
  assert.equal(await evaluate("document.querySelector('form details input').value"), "Recurring QA");
  assert.equal(await evaluate("document.querySelector('form details input[type=checkbox]').checked"), false);
  assert.equal(await evaluate("document.querySelector('form details').innerText.includes('Internal only')"), false);
  await evaluate("document.querySelector('form details input[type=checkbox]').click(); click('Cancel'); window.calendarQA=false; mount('none'); requests=[]");
  console.log("PASS Show Management visit form defaults and publication checkbox");
  await pause(50);
  assert.equal(await evaluate("getComputedStyle(document.documentElement).getPropertyValue('--gold')"), "");
  assert.equal(await evaluate("getComputedStyle(document.documentElement).fontSize"), adminRootSize);
  await call("Emulation.clearDeviceMetricsOverride");
  await evaluate("window.sampleListing={id:7,internalName:'Admin box',displayName:'Box',shortDescription:null,publicPrice:null,expectedSalePrice:25,compareAtPrice:null,publicVisible:false,featured:false,stockStatus:'IN_STOCK',imageUrl:null}; mount('publishing')");
  await waitFor("document.querySelector('.listing-readiness')");
  await evaluate("click('Needs review')");
  assert.match(await evaluate("document.querySelector('.listing-readiness').innerText"), /type/i);
  await evaluate("change('.listing-metadata input:first-child', 'Booster box')");
  await evaluate("change('.listing-metadata input:last-child', 'English')");
  await evaluate("change('.public-listing-price input', '31')");
  await waitFor("document.querySelector('.public-listing-price small').innerText.includes('31.00')");
  await evaluate("change('.public-listing-price input', '')");
  await waitFor("document.querySelector('.public-listing-price small').innerText.includes('25.00')");
  await evaluate("document.querySelector('.public-listing-switch input').click()");
  await evaluate("click('All Sellable')");
  await evaluate("document.querySelector('.public-listing-footer .primary-button').click()");
  await waitFor("window.listingWrite && document.querySelector('.public-listing-footer strong').innerText === '0'");
  assert.equal(await evaluate("listingWrite.publicVisible && listingWrite.publicLanguage === 'English' && !('expectedSalePrice' in listingWrite)"), true);
  await evaluate("mount('none'); requests=[]; window.sampleListing=null");
  console.log("PASS Admin listing readiness, metadata, override and default price preview");
  await evaluate("history.replaceState({}, '', '/'); mount('reports')");
  console.log('PASS public navigation, keyboard, history and layout without API requests');
  await waitFor("document.querySelector('.report-metrics')");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.report-metrics')).fontFamily.includes('Manrope')"), false);
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.report-metrics')).getPropertyValue('--gold')"), "");
  assert.equal(await count("/api/inventory"), 1);
  await evaluate("holdPerformance = true; change('.report-filters select', 'month')");
  await waitFor("pending.length === 1");
  await evaluate("change('.report-filters select', 'lastMonth')");
  await waitFor("pending.length === 2");
  assert.equal(await evaluate("requests.filter(r=>r.url.startsWith('/api/reports/performance'))[1].signal.aborted"), true);
  await evaluate("pending[1](222)");
  await waitFor("document.querySelector('.report-metrics')?.textContent.includes('$222.00')");
  await evaluate("pending[0](111)"); await pause(100);
  assert.equal(await evaluate("document.querySelector('.report-metrics').textContent.includes('$222.00')"), true);
  for (const url of ["/api/inventory", "/api/funds/summary", "/api/shows"]) assert.equal(await count(url), 1);
  assert.equal(await count("/api/products"), 0);
  await evaluate("holdPerformance = false; window.dispatchEvent(new Event('business-data-changed'))");
  await waitFor("requests.filter(r=>r.url==='/api/inventory').length === 2 && document.querySelector('.report-metrics')");
  for (const url of ["/api/funds/summary", "/api/shows"]) assert.equal(await count(url), 2);
  await evaluate("failReference = true; window.dispatchEvent(new Event('business-data-changed'))");
  await waitFor("document.querySelector('[role=alert]')?.textContent.includes('Reference fixture failure')");
  await evaluate("failReference = false; document.querySelector('[role=alert] button').click()");
  await waitFor("document.querySelector('.report-metrics') && !document.querySelector('[role=alert]')");
  console.log('PASS Reports: filter isolation, performance refresh, abort, stale response, business refresh, error/retry');

  const exportPath = "/api/reports/business-intelligence";
  assert.equal(await count(exportPath), 0);
  await evaluate(`window.dl = [];
    HTMLAnchorElement.prototype.click = function () { window.dl.push(this.download); };
    document.querySelector('.business-export button').click();
    document.querySelector('.business-export button').click();`);
  await waitFor("!!window.completeBI");
  assert.equal(await count(exportPath), 1);
  assert.equal(await evaluate("document.querySelector('.business-export button').disabled"), true);
  await evaluate("window.completeBI()");
  await waitFor("window.dl.length===1");
  assert.equal(await evaluate("dl[0]"), "double-rare-business-intelligence-2026-12-30.json");
  await evaluate("document.querySelector('.business-export button').click()");
  await waitFor("requests.filter(r=>r.url==='/api/reports/business-intelligence').length===2");
  await evaluate("window.failBI()");
  await waitFor("!!document.querySelector('.business-export [role=alert]')");
  assert.equal(await evaluate("document.body.textContent.includes('sensitive fixture')"), false);
  assert.equal(await evaluate("document.querySelector('.business-export button').disabled"), false);
  assert.equal(await evaluate("dl.length"), 1);
  console.log("PASS BI: explicit download only, single flight, safe filename and local failure");
  const snapshots = "/api/reports/business-position-snapshots?interval=weekly";
  assert.equal(await count(snapshots), 0);
  await evaluate("click('Business Health')");
  await waitFor("button('Refresh history') && !button('Refresh history').disabled");
  assert.equal(await count(snapshots), 1);
  await evaluate("click('Overview')");
  await waitFor("document.querySelector('.report-metrics')");
  await evaluate("click('Business Health'); window.dispatchEvent(new Event('focus')); changed('position')");
  await waitFor("button('Refresh history') && !button('Refresh history').disabled");
  assert.equal(await count(snapshots), 1);
  await evaluate("click('Refresh history')");
  await waitFor("requests.filter(r=>r.url.includes('business-position-snapshots')).length===2");
  assert.equal(await count(snapshots), 2);
  console.log('PASS Phase 2: snapshot GET runs on explicit entry and refresh only');

  await evaluate("mount('none')"); await pause(50);
  await evaluate("requests=[]; mount('shared')");
  await waitFor("[...document.querySelectorAll('.probe')].filter(el=>el.textContent==='ready').length===2");
  for (const url of ["/api/inventory", "/api/funds/summary", "/api/products"]) assert.equal(await count(url), 1);
  await evaluate("window.dispatchEvent(new Event('admin-auth-lost'))");
  assert.equal(await evaluate("inspectedClient.getQueryCache().getAll().length"), 0);
  console.log('PASS Phase 2: simultaneous requests share one read; auth loss clears query data');

  await evaluate("mount('none')"); await pause(50);
  await evaluate("requests = []; window.clock = 100000; Date.now = () => clock");
  await evaluate("mount('none')"); await pause(50);
  await evaluate("mountManager()");
  await waitFor("document.querySelector('#editor .site-manager-preview-link') && requests.some(r => r.url === '/api/site')");
  assert.equal(await evaluate("document.querySelector('#editor .site-manager-preview-link').pathname"), "/");
  assert.deepEqual(await evaluate("[...document.querySelectorAll('#editor .site-manager-tabs button')].map(b=>b.textContent)"),
    ["Homepage", "Products", "Shows"]);
  await waitFor("document.querySelector('#editor .site-manager-panel').innerText.includes('Fixture Hall')");
  assert.equal(await evaluate("document.querySelectorAll('#editor .site-manager-panel :is(input,textarea,select,button)').length"), 0);
  await evaluate("click('Products', document.querySelector('#editor'))");
  await waitFor("document.querySelector('#editor .storefront-launch-card')");
  assert.deepEqual(await evaluate("[...document.querySelectorAll('#editor .storefront-launch-card button')].map(b=>b.innerText)"),
    ["Open Product Listings", "Bulk Upload Images"]);
  await evaluate("window.managerVisits=[]; click('Shows', document.querySelector('#editor'))");
  await waitFor("document.querySelector('#editor select')?.options.length === 2");
  await evaluate("change('#editor select','17')");
  await waitFor("document.querySelector('#editor form details[open]')");
  assert.equal(await evaluate("document.querySelector('#editor form details input').value"), "");
  await evaluate("change('#editor form input[type=date]', '2099-02-01');change('#editor form details input','Public Weekend')");
  await evaluate("document.querySelector('#editor form input[type=checkbox]').click();click('Preview',document.querySelector('#editor'))");
  await waitFor("document.querySelector('#editor .calendar-preview h1')?.textContent === 'Public Weekend'");
  assert.equal(await evaluate("document.querySelector('#editor .calendar-preview').innerText.includes('Fixture Hall')"), false);
  await evaluate("click('Save Visit',document.querySelector('#editor'))");
  await waitFor("document.querySelector('#editor .calendar-row')?.innerText.includes('Published')");
  await evaluate("click('Edit',document.querySelector('#editor'))");
  await waitFor("document.querySelector('#editor form input[type=checkbox]')?.checked");
  await evaluate("document.querySelector('#editor form input[type=checkbox]').click();click('Save Visit',document.querySelector('#editor'))");
  await waitFor("document.querySelector('#editor .calendar-row')?.innerText.includes('Hidden')");
  assert.equal(await evaluate("managerVisits.length"), 1);
  assert.equal(await evaluate("'notes' in visitEdit"), false);
  await evaluate("managerVisits[0].status='FINALIZED'; managerVisits[0].finalizedAt='2099-02-01'; managerVisits[0].notes='Private'; changed('shows')");
  await waitFor("document.querySelector('#editor .calendar-row')");
  await pause(150);
  await evaluate("click('Edit',document.querySelector('#editor'))");
  await waitFor("document.querySelector('#editor form input[type=date]')?.disabled");
  await evaluate("click('Save Visit',document.querySelector('#editor'))");
  await waitFor("window.lockedPayload && document.querySelector('#editor .calendar-row')");
  assert.equal(await evaluate("'visitDate' in lockedPayload || 'notes' in lockedPayload || 'status' in lockedPayload"), false);
  await evaluate("document.querySelector('#editor .calendar-secondary summary').click();document.querySelector('#editor .storefront-show-card summary').click()");
  await evaluate("click('Save Defaults', document.querySelector('#editor'))");
  await waitFor("window.showUpdate && document.querySelector('#editor .site-manager-notice')");
  assert.deepEqual(await evaluate("window.showUpdate"), {publicVisible:false,venue:"Hall",location:"Madison",boothInfo:"Table 2",publicNote:null});
  await evaluate("click('Homepage', document.querySelector('#editor'))");
  assert.equal(await evaluate("requests.some(r => r.url.startsWith('/api/public/'))"), false);
  await waitFor("document.querySelector('#editor .site-manager-summary')");
  assert.equal(await evaluate("requests.some(r => r.url === '/api/site/settings')"), false);
  console.log('PASS Read-only homepage summary, product tools and show publication');
  for (const [kind, selector] of [['announcements', 'article h3'], ['news', 'article h1']]) {
    await evaluate("mountEditor(" + JSON.stringify(kind) + ")");
    await waitFor("document.querySelector('#editor .public-editorial-preview " + selector + "')");
    assert.equal(await evaluate("getComputedStyle(document.querySelector('#editor .public-editorial-preview')).color"), "rgb(245, 242, 233)");
    assert.equal(await evaluate("document.querySelectorAll('#editor article a').length"), 0);
  }
  console.log('PASS isolated announcement and news previews');
  await evaluate("requests = []; mount('admin'); mountEditor()");
  await waitFor("document.querySelector('#editor form') && requests.some(r=>r.url==='/api/inventory')");
  await pause(100);
  const inventoryBefore = await count("/api/inventory");
  assert.equal(inventoryBefore, 1);
  assert.equal(await count("/api/funds/summary"), 1);
  assert.equal(await count("/api/shows/active-visit"), 1);
  await evaluate("click('Start Show')");
  await waitFor("requests.some(r=>r.url==='/api/shows/packs/available')");
  assert.equal(await count("/api/funds/summary"), 1);
  await evaluate("click('Cancel')");
  await waitFor("!button('Cancel')");
  await evaluate("change('#editor input:not([type])', 'Fixture category')"); await pause(40);
  await evaluate(`change('#editor input[maxlength="100"]', 'fixture-category')`); await pause(40);
  await evaluate("document.querySelector('#editor form').requestSubmit()");
  await waitFor("requests.some(r=>r.method==='POST' && r.url==='/api/site/content/categories')");
  await waitFor("document.querySelector('#editor').textContent.includes('Saved.')");
  assert.equal(await count("/api/inventory"), inventoryBefore);
  await evaluate("window.dispatchEvent(new Event('business-data-changed'))");
  await waitFor(`requests.filter(r=>r.url==='/api/inventory').length === ${inventoryBefore + 1}`);
  console.log('PASS Admin: actual editorial save avoids inventory reload; business mutation event refreshes inventory');

  await waitFor("document.body.innerText.includes('$500.00')");
  await evaluate("requests=[]; document.querySelector('.command-actions button').click()");
  await waitFor("document.querySelector('.orders-modal-header')?.textContent.includes('New Order')");
  assert.equal(await evaluate("requests.length"), 0);
  await evaluate("change('.orders-modal textarea','Preserved order draft'); changed('funds','accounting','position')");
  await waitFor("requests.some(r=>r.url==='/api/funds/summary')");
  assert.equal(await evaluate("document.querySelector('.orders-modal textarea').value"), "Preserved order draft");
  assert.equal(await count("/api/inventory"), 0);
  await evaluate("click('Cancel',document.querySelector('.orders-modal-header').parentElement); document.querySelector('.command-actions button').click()");
  await waitFor("document.querySelector('.orders-modal-header')?.textContent.includes('New Order')");
  await evaluate("document.querySelector('.orders-modal-header').parentElement.querySelector('form').requestSubmit()");
  await waitFor("document.querySelector('.orders-modal-header')?.textContent.includes('ORD-0008') && document.body.innerText.includes('Add Product')");
  assert.equal(await evaluate("requests.filter(r=>r.url==='/api/orders' && r.method==='GET').length"), 0);
  assert.equal(await count("/api/products"), 1);
  await evaluate("document.querySelector('.orders-modal-header button').click(); requests=[]; document.querySelectorAll('.command-actions button')[1].click()");
  await waitFor("document.querySelector('.sales-modal form')?.textContent.includes('Fixture Box')");
  assert.equal(await count("/api/sales"), 0);
  assert.equal(await count("/api/products"), 0);
  assert.equal(await count("/api/inventory"), 0);
  assert.equal(await count("/api/shows"), 0);
  assert.equal(await count("/api/shows/sale-options"), 1);
  assert.equal(await evaluate("document.querySelector('.sales-modal form').textContent.includes('Fixture Show')"), true);
  await evaluate("click('Cancel',document.querySelector('.sales-modal'))");
  await waitFor("!document.querySelector('.sales-modal')");
  await evaluate("requests=[]; document.querySelectorAll('.command-actions button')[1].click()");
  await waitFor("document.querySelector('.sales-modal input[type=number][max=\"5\"]')");
  await evaluate("document.querySelector('.sales-modal form').requestSubmit(); document.querySelector('.sales-modal form').requestSubmit()");
  await waitFor("!document.querySelector('.sales-modal') && requests.some(r=>r.url==='/api/inventory')");
  assert.equal(await evaluate("requests.filter(r=>r.url==='/api/sales' && r.method==='POST').length"), 1);
  assert.deepEqual(await evaluate("JSON.parse(requests.find(r=>r.url==='/api/sales').body).lines.map(l=>[l.productId,l.quantity,l.unitSalePrice])"), [[7, 1, 20]]);
  assert.equal(await count("/api/inventory"), 1);
  console.log('PASS Phase 1: quick actions exclude history, retain drafts, and reuse stock');

  await evaluate("requests=[]; click('View Activity')");
  await waitFor("requests.some(r=>r.url==='/api/funds/entries')");
  assert.equal(await count("/api/funds/summary"), 0);
  await evaluate("click('Close funds activity'); click('+ Add Funds')");
  await waitFor("document.querySelector('#command-center-funds form input[type=number]')");
  await evaluate("change('#command-center-funds form input[type=number]', '25')");
  await evaluate("requests=[]; holdFunds=true; document.querySelector('form:has(input[type=number])').requestSubmit(); document.querySelector('form:has(input[type=number])').requestSubmit()");
  await waitFor("fundsResponses.length===1");
  assert.equal(await count("/api/funds/contributions"), 1);
  assert.equal(await count("/api/funds/summary"), 1);
  assert.equal(await count("/api/funds/entries"), 0);
  assert.equal(await count("/api/inventory"), 0);
  assert.equal(await evaluate("document.body.innerText.includes('$500.00')"), true);
  await evaluate("changed('funds')");
  await waitFor("fundsResponses.length===2");
  await evaluate("fundsResponses[1]('525')");
  await waitFor("document.body.innerText.includes('$525.00')");
  await evaluate("fundsResponses[0]('111'); holdFunds=false");
  await pause(50);
  assert.equal(await evaluate("document.body.innerText.includes('$111.00')"), false);
  console.log('PASS Phase 1: Funds saves once, refreshes once and discards superseded responses');

  await evaluate("click('+ Add Funds')");
  await waitFor("button('Adjustment')");
  await evaluate("click('Adjustment')");
  await waitFor("button('Save Adjustment')");
  await evaluate("change('#command-center-funds form input[type=number]', '5'); change('#command-center-funds form textarea', 'Fixture adjustment'); requests=[]; document.querySelector('#command-center-funds form').requestSubmit()");
  await waitFor("requests.some(r=>r.url==='/api/funds/summary')");
  assert.equal(await count("/api/funds/adjustments"), 1);
  assert.equal(await count("/api/funds/summary"), 1);
  assert.equal(await count("/api/inventory"), 0);
  await evaluate("click('View Activity')");
  await waitFor("button('Close funds activity')");
  await evaluate("requests=[]; changed('funds')");
  await waitFor("requests.some(r=>r.url==='/api/funds/entries')");
  assert.equal(await count("/api/funds/entries"), 1);
  assert.equal(await count("/api/funds/summary"), 1);
  await evaluate("click('Close funds activity')");

  await evaluate("[...document.querySelectorAll('.sidebar button')].find(b=>b.textContent.includes('Accounting')).click()");
  await waitFor("document.body.innerText.includes('Fixture ledger entry')");
  await evaluate("click('Add Expense')");
  await waitFor("document.querySelector('.expense-dialog').open");
  await evaluate("change('.expense-dialog input[maxlength]', 'Fixture expense'); change('.expense-dialog input[type=number]', '15'); requests=[]; failLedger=true; document.querySelector('.expense-dialog form').requestSubmit(); document.querySelector('.expense-dialog form').requestSubmit()");
  await waitFor("document.body.innerText.includes('Expense saved. Unable to refresh accounting data.')");
  assert.equal(await count("/api/accounting/expenses"), 1);
  assert.equal(await count("/api/inventory"), 0);
  assert.equal(await count("/api/funds/summary"), 0);
  assert.equal(await evaluate("document.body.innerText.includes('Fixture ledger entry')"), true);
  await evaluate("failLedger=false; click('Retry',document.querySelector('.accounting-page'))");
  await waitFor("!document.body.innerText.includes('Fixture refresh failure')");
  assert.equal(await count("/api/accounting/expenses"), 1);
  console.log('PASS Phase 1: expense success survives refresh failure; retry only reads');

  await evaluate("requests=[]; [...document.querySelectorAll('.sidebar button')].find(b=>b.textContent.includes('Inventory')).click()");
  await waitFor("document.querySelector('.inventory-page')?.textContent.includes('Fixture Box')");
  assert.equal(await evaluate("document.querySelector('.inventory-page').textContent.includes('Retired Pack')"), true);
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.inventory-financial-summary tbody tr')].map(row => [...row.querySelectorAll('td')].map(cell => cell.textContent.trim()))"),
    [["$70.00", "$130.00", "$60.00"], ["$90.00", "$160.00", "$70.00"]]);
  assert.equal(await evaluate("[...document.querySelectorAll('.inventory-page tr')].find(row=>row.textContent.includes('Outside selling catalog')).textContent.includes('Break Down')"), false);
  assert.equal(await count("/api/inventory"), 0);
  assert.equal(await count("/api/inventory?scope=owned"), 1);
  assert.equal(await count("/api/pack-pools/inventory?scope=owned"), 1);
  await evaluate("[...document.querySelectorAll('.sidebar button')].find(b=>b.textContent.includes('Accounting')).click()");
  await waitFor("document.querySelector('.accounting-page')?.textContent.includes('Fixture ledger entry')");
  assert.equal(await evaluate("requests.filter(r=>r.url.startsWith('/api/accounting/ledger')).length"), 0);
  await evaluate("clock += 60000; [...document.querySelectorAll('.sidebar button')].find(b=>b.textContent.includes('Inventory')).click()");
  await waitFor("requests.filter(r=>r.url==='/api/inventory?scope=owned').length===2");
  assert.equal(await evaluate("document.querySelector('.inventory-page').textContent.includes('Fixture Box')"), true);
  assert.equal(await count("/api/inventory?scope=owned"), 2);
  console.log('PASS Phase 2: fresh navigation reuses data; stale navigation revalidates');

  await evaluate("mount('none'); history.replaceState({},'', '/admin'); holdFunds=true; fundsResponses=[]; mount('root')");
  await waitFor("fundsResponses.length===1");
  await evaluate("sessionScope='session-two'; window.dispatchEvent(new Event('focus'))");
  await waitFor("fundsResponses.length===2");
  assert.equal(await evaluate("requests.filter(r=>r.url==='/api/funds/summary').at(-2).signal.aborted"), true);
  await evaluate("fundsResponses[0]('999'); fundsResponses[1]('725'); holdFunds=false");
  await waitFor("document.body.innerText.includes('$725.00')");
  assert.equal(await evaluate("document.body.innerText.includes('$999.00')"), false);
  await evaluate("click('Sign Out')");
  await waitFor("location.pathname==='/admin/login' && !document.querySelector('.app-shell')");
  assert.equal(await count("/api/auth/logout"), 1);
  await evaluate("mount('none')"); await pause(50);
  await evaluate("history.replaceState({},'', '/admin'); holdFunds=true; fundsResponses=[]; mount('root')");
  await waitFor("fundsResponses.length===1");
  await evaluate("rejectActiveVisit=true; changed('shows')");
  await waitFor("location.pathname==='/admin/login' && !document.querySelector('.app-shell')");
  assert.equal(await evaluate("requests.filter(r=>r.url==='/api/funds/summary').at(-1).signal.aborted"), true);
  await evaluate("fundsResponses[0]('999')");
  assert.equal(await evaluate("document.body.innerText.includes('$999.00')"), false);
  console.log('PASS Phase 2: session replacement, logout and 401 isolate pending private data');
  console.log(JSON.stringify({result:"PASS", fixtures:output, databaseAccess:false}));
} finally {
  socket?.close(); browser.kill(); await new Promise(resolve => server.close(resolve));
}
