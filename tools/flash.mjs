import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const [,, url, port] = process.argv;
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,'--window-size=1280,800',`--user-data-dir=/tmp/cdp-prof-${port}`,'about:blank'],{stdio:'ignore'});
const sleep = ms => new Promise(r => setTimeout(r, ms));
let t; for (let i=0;i<60;i++){ try{ t = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (t.length) break; }catch{} await sleep(200); }
const ws = new WebSocket(t.find(x => x.type==='page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const p = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && p.has(m.id)) { p.get(m.id)(m.result); p.delete(m.id); } };
const send = (method, params={}) => new Promise(r => { const i = ++id; p.set(i, r); ws.send(JSON.stringify({ id:i, method, params })); });
await send('Network.enable'); await send('Network.setCacheDisabled',{cacheDisabled:true});
await send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:400*1024,uploadThroughput:200*1024});
send('Page.navigate', { url });
for (let i=0;i<40;i++){ await sleep(200); const r = await send('Page.captureScreenshot',{format:'jpeg',quality:40}); if(r&&r.data) writeFileSync(`${process.env.OUT || '.'}/f${String(i).padStart(2,'0')}.jpg`, Buffer.from(r.data,'base64')); }
ws.close(); chrome.kill();
