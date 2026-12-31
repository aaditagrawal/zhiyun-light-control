import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

// The Android plugin copies this single self-contained asset at prebuild time.
const root = resolve(import.meta.dir, '../..');
const glbPath = resolve(root, 'apps/android/assets/g60/g60.glb');
const assetPath = resolve(root, 'apps/android/assets/g60/showcase.html');
const glb = new Uint8Array(await Bun.file(glbPath).arrayBuffer());

const result = await Bun.build({
  entrypoints: [resolve(import.meta.dir, 'showcase.ts')],
  target: 'browser',
  format: 'iife',
  minify: true,
});
if (!result.success) throw new Error(result.logs.join('\n'));
let bundle = await result.outputs[0].text();
// Inline script hazards: an end tag or comment opener would end or reparse
// the element. Escape end tags; fail on anything that cannot be rewritten.
bundle = bundle.replace(/<\/(script)/gi, '<\\/$1');
if (/<!--|<script/i.test(bundle)) throw new Error('Bundle contains an inline-script hazard');
// Base64 has no `<`, so the model data cannot close its element.
const model = Buffer.from(glb).toString('base64');

const background = [
  'radial-gradient(ellipse 90% 66% at 50% 42%,rgba(255,205,170,.44) 0%,rgba(255,214,188,.3) 30%,rgba(255,225,208,.12) 60%,rgba(255,225,208,0) 100%)',
  'linear-gradient(#F8F5F0,#F8F5F0)',
].join(',');
const csp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob: data:; connect-src blob: data:";
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<script>
// Inline pages are transparent over the app's own glow; mark them before first paint.
if(location.hash==='#inline'||location.hash==='#inline-reduce-motion'||window.__LIGHTTIME_INLINE__===true)document.documentElement.className='inline';
// Install before the main bundle so syntax errors also reach the native fallback.
window.addEventListener('error',function(event){if(!document.body?.classList.contains('ready'))window.ReactNativeWebView?.postMessage(JSON.stringify({type:'error',message:String(event.message).slice(0,200)}));});
window.ReactNativeWebView?.postMessage(JSON.stringify({type:'progress',phase:'bootstrap'}));
</script>
<title>G60</title>
<style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;overscroll-behavior:none;background-color:#F8F5F0;background-image:${background};-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}
#halo{position:fixed;left:50%;top:50%;width:120vmin;height:120vmin;transform:translate(-50%,-50%) scale(.85);border-radius:50%;background:radial-gradient(circle,rgba(255,210,177,.3) 0%,rgba(255,220,196,.16) 32%,rgba(255,230,212,0) 68%);opacity:0;transition:opacity .9s ease,transform 1.2s cubic-bezier(.2,.8,.2,1);pointer-events:none}
#g60{position:fixed;inset:0;width:100%;height:100%;display:block;touch-action:none;opacity:0;transition:opacity .7s ease;cursor:grab}
#g60:active{cursor:grabbing}
#pulse{position:fixed;left:50%;top:50%;width:64px;height:64px;margin:-32px 0 0 -32px;border-radius:50%;border:2px solid rgba(205,136,93,.4);box-shadow:0 0 24px rgba(238,170,125,.15);animation:pulse 1.4s ease-in-out infinite;transition:opacity .4s ease;pointer-events:none}
@keyframes pulse{0%,100%{transform:scale(.8);opacity:.35}50%{transform:scale(1);opacity:1}}
.ready #g60{opacity:1}.ready #halo{opacity:1;transform:translate(-50%,-50%) scale(1)}.ready #pulse,.failed #pulse{opacity:0;animation:none}
@media (prefers-reduced-motion:reduce){#pulse{animation:none;opacity:.8}#g60,#halo{transition:none}}
html.inline,html.inline body{background:none transparent}.inline #halo,.inline #pulse{display:none}
.inline #g60{-webkit-mask-image:radial-gradient(ellipse closest-side,#000 86%,transparent 100%);mask-image:radial-gradient(ellipse closest-side,#000 86%,transparent 100%)}
</style></head><body>
<div id="halo"></div><div id="pulse"></div>
<canvas id="g60" role="img" aria-label="Rotatable G60 illustration. Drag to turn, pinch to zoom."></canvas>
<script id="g60-glb" type="application/octet-stream">${model}</script>
<script>${bundle}</script>
</body></html>
`;
const htmlSha256 = createHash('sha256').update(html).digest('hex');

await Bun.write(assetPath, html);
console.log(`Built offline G60 viewer (${html.length} characters, SHA-256 ${htmlSha256})`);
