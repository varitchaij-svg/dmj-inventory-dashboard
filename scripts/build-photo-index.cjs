// Run after tests/browser/setup.sh. Input directory (outside the repo) contains
// "urls" (one canonical image URL per line), 0.part, 1.part, ... in URL order.
// Only URL fingerprints and quantized MobileNet descriptors go into the asset.
// For offline builds, point DMJ_VISION_DIR at the pinned runtime and model files.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {chromium} = require('../tests/browser/.cache/node_modules/playwright-core');
const dir = process.argv[2];
if (!dir) throw Error('Expected private image directory');
const urls = fs.readFileSync(path.join(dir,'urls'),'utf8').trim().split(/\r?\n/);
const source = fs.readFileSync(path.join(__dirname,'../views-main.jsx'),'utf8');
const embed = source.slice(source.indexOf('let photoModelPromise;'),source.indexOf('// Photo index format'));
const cache = path.join(dir,'vectors-v1');
fs.mkdirSync(cache,{recursive:true});
const hashes = urls.map(url=>createHash('sha256').update(url).digest('hex').slice(0,32));
const vectorPath = i=>path.join(cache,hashes[i]);
const sleep = ms=>new Promise(r=>setTimeout(r,ms));

async function generate() {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM,headless:true});
  try {
    const page = await browser.newPage();
    await page.route('http://localhost/**', route=>{
      const id = new URL(route.request().url()).pathname.slice(1);
      if (!id) return route.fulfill({contentType:'text/html',body:'<!doctype html><title>DMJ</title>'});
      if (!/^\d+$/.test(id)) return route.abort();
      return route.fulfill({path:path.join(dir,id+'.part'),contentType:'image/jpeg'});
    });
    const assets={'vision_bundle.mjs':'vision.mjs','vision_wasm_internal.js':'vision_wasm_internal.js',
      'vision_wasm_internal.wasm':'vision_wasm_internal.wasm','mobilenet_v3_small.tflite':'mobilenet.tflite'};
    if (process.env.DMJ_VISION_DIR) for (const [file,local] of Object.entries(assets)) {
      await page.route('**/'+file,route=>route.fulfill({path:path.join(process.env.DMJ_VISION_DIR,local),
        headers:{'access-control-allow-origin':'*'},contentType:file.endsWith('js')?'text/javascript':file.endsWith('wasm')?'application/wasm':'application/octet-stream'}));
    }
    await page.goto('http://localhost/');
    await page.addScriptTag({content:embed});
    await page.evaluate(async()=>{window.model=await getPhotoModel();});
    let count=0;
    for (let i=0;i<urls.length;i++) {
      if (fs.existsSync(vectorPath(i))) continue;
      const image=path.join(dir,i+'.part');
      if(process.env.DMJ_WAIT) {
        for(let n=0;n<60 && (!fs.existsSync(image) || Date.now()-fs.statSync(image).mtimeMs<2000);n++) {
          if (fs.existsSync(path.join(dir,'finished'))) break;
          await sleep(1000);
        }
      }
      if(!fs.existsSync(image)) continue;
      const values=await page.evaluate(async id=>{
        const img=new Image();
        img.src='/'+id;
        try { await img.decode(); } catch { return null; }
        const v=photoVector(window.model,img);
        const max=Math.max(...v.map(Math.abs));
        if (!Number.isFinite(max)||!max) return null;
        return v.map(x=>Math.round(127*x/max));
      },i);
      if (!values) {console.log('Skipped',i);continue;}
      if(!count) console.log('Dimensions',values.length);
      fs.writeFileSync(vectorPath(i),Buffer.from(values));
      if(++count%100===0) console.log('Generated',count);
    }
  } finally {await browser.close();}
  const records=[...new Set(hashes)].sort().filter(h=>fs.existsSync(path.join(cache,h))).map(h=>
    Buffer.concat([Buffer.from(h,'hex'),fs.readFileSync(path.join(cache,h))]));
  console.log('Indexed',records.length,'of',hashes.length);
  if(!records.length || records.length!==new Set(hashes).size || records.some(r=>r.length!==records[0].length)) {
    throw Error('Incomplete build. Retry missing images or correct the input manifest.');
  }
  const header=Buffer.alloc(8);
  header.write('DMJ1');
  header.writeUInt32LE(records[0].length-16,4);
  fs.writeFileSync(path.join(__dirname,'../photo-index-v1.bin'),Buffer.concat([header,...records]));
}
generate().catch(err=>{console.error(err);process.exitCode=1;});
