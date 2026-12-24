import { spawn } from 'node:child_process';
const [,, url, w, h, port] = process.argv;
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist',`--remote-debugging-port=${port}`,`--window-size=${w},${h}`,`--user-data-dir=/tmp/cdp-prof-${port}`,'about:blank'],{stdio:'ignore'});
const sleep = ms => new Promise(r => setTimeout(r, ms));
let t; for (let i=0;i<60;i++){ try{ t = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (t.length) break; }catch{} await sleep(200); }
const ws = new WebSocket(t.find(x => x.type==='page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const p = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && p.has(m.id)) { p.get(m.id)(m.result); p.delete(m.id); } };
const send = (method, params={}) => new Promise(r => { const i = ++id; p.set(i, r); ws.send(JSON.stringify({ id:i, method, params })); });
const ev = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
await send('Emulation.setDeviceMetricsOverride', { width:+w, height:+h, deviceScaleFactor:2, mobile:+w<600 });
await send('Page.navigate', { url }); await sleep(6500);
console.log('GPU:', await ev(`(()=>{const c=document.createElement('canvas').getContext('webgl');const d=c.getExtension('WEBGL_debug_renderer_info');return d?c.getParameter(d.UNMASKED_RENDERER_WEBGL):'?'})()`));
await ev(`window.__ft=[];window.__sp=[];(function f(n){const a=window.__ft;if(a.length&&n-a[a.length-1]>25)window.__sp.push([Math.round(n-a[a.length-1]),document.getElementById("sceneLabel").textContent,Math.round(scrollY)]);a.push(n);requestAnimationFrame(f)})(performance.now())`);
for (let i=0;i<520;i++){ await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:300,y:300,deltaX:0,deltaY:60}); await sleep(45); }
await sleep(1500);
const r = await ev(`(()=>{const a=window.__ft;const d=[];for(let i=1;i<a.length;i++)d.push(a[i]-a[i-1]);d.sort((x,y)=>x-y);const q=k=>d[Math.floor(d.length*k)].toFixed(1);return {frames:d.length,median:q(.5),p95:q(.95),p99:q(.99),max:d[d.length-1].toFixed(1),over25:d.filter(x=>x>25).length,y:scrollY,label:document.getElementById("sceneLabel").textContent,spikes:window.__sp}})()`);
console.log(JSON.stringify(r));
ws.close(); chrome.kill();
