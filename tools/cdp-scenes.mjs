import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
// 使い方: node cdp-scenes.mjs <url> <出力名> <幅> <高さ> <port> action...
// action: goto:N（メニューのリンクを押す）/ by:px（スクロール）/ wheel:回数 / eval:式（ページ内で実行して結果を表示）
const [,, url, out, w, h, port, ...acts] = process.argv;
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless=new','--hide-scrollbars',`--remote-debugging-port=${port}`,'--enable-unsafe-swiftshader','--ignore-gpu-blocklist',
   `--window-size=${w},${h}`,`--user-data-dir=/tmp/cdp-prof-${port}`,'about:blank'],{stdio:'ignore'});
const sleep = ms => new Promise(r => setTimeout(r, ms));
let t; for (let i=0;i<60;i++){ try{ t = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (t.length) break; }catch{} await sleep(200); }
const ws = new WebSocket(t.find(x => x.type==='page').webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0; const p = new Map(); const logs = [];
ws.onmessage = e => { const m = JSON.parse(e.data);
  if (m.id && p.has(m.id)) { p.get(m.id)(m.result); p.delete(m.id); }
  if (m.method === 'Runtime.consoleAPICalled' && ['error','warning'].includes(m.params.type)) logs.push(m.params.type+': '+m.params.args.map(a=>a.value??a.description).join(' '));
  if (m.method === 'Runtime.exceptionThrown') logs.push('EXC: '+(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text));
  if (m.method === 'Log.entryAdded' && m.params.entry.level==='error') logs.push('LOG: '+m.params.entry.text+' '+(m.params.entry.url||''));
};
const send = (method, params={}) => new Promise(r => { const i = ++id; p.set(i, r); ws.send(JSON.stringify({ id:i, method, params })); });
await send('Runtime.enable'); await send('Log.enable');
await send('Emulation.setDeviceMetricsOverride', { width:+w, height:+h, deviceScaleFactor:1, mobile:+w<600 });
await send('Page.navigate', { url }); await sleep(6000);
let n = 0;
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format:'png' }); writeFileSync(`${out}_${String(n++).padStart(2,'0')}_${name}.png`, Buffer.from(r.data, 'base64')); };
await shot('open');
for (const a of acts) {
  const k = a.slice(0, a.indexOf(':')), v = a.slice(a.indexOf(':') + 1);
  if (k === 'eval') { const r = await send('Runtime.evaluate', { expression: v, returnByValue: true }); console.log('eval', v, '=>', JSON.stringify(r.result.value ?? r.exceptionDetails?.text)); }
  if (k === 'goto') { await send('Runtime.evaluate', { expression: `document.querySelector('.menu [data-goto="${v}"]').click()` }); await sleep(2600); await shot('goto'+v); }
  if (k === 'by') { await send('Runtime.evaluate', { expression: `window.scrollBy(0, ${v})` }); await sleep(2600); await shot('by'+v); }
  if (k === 'wheel') { for (let i=0;i<+v;i++){ await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:400,y:400,deltaX:0,deltaY:100}); await sleep(40);} await sleep(2600); await shot('wheel'+v); }
}
const st = await send('Runtime.evaluate', { expression: `JSON.stringify({y:scrollY, h:document.documentElement.scrollHeight, gl:document.documentElement.className})`, returnByValue:true });
console.log(st.result.value); console.log(logs.join('\n') || 'no console errors');
ws.close(); chrome.kill();
