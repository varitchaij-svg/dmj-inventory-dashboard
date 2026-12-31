import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { createHash, webcrypto } from 'node:crypto';

const main = fs.readFileSync(new URL('../views-main.jsx', import.meta.url), 'utf8');
const {dmjPhotoIndex,dmjMatchPhotos,dmjRankPhotos,dmjPhotoScore} = new Function('crypto',
  main.slice(main.indexOf('// Photo index format'),main.indexOf('function CatalogPhotoSearch('))+
  '\nreturn {dmjPhotoIndex,dmjMatchPhotos,dmjRankPhotos,dmjPhotoScore};'
)(webcrypto);
const indexBuffer = records => {
  const rows=records.map(([url,vector])=>Buffer.concat([
    createHash('sha256').update(url).digest().subarray(0,16),Buffer.from(vector)
  ]));
  return Uint8Array.from(Buffer.concat([Buffer.from([68,77,74,49,2,0,0,0]),...rows])).buffer;
};
describe('full catalog photo matching',()=>{
  it('keeps distinct SKUs sharing one picture and joins only currently visible products',async()=>{
    const index=dmjPhotoIndex(indexBuffer([['a',[0,100]],['b',[127,0]],['hidden',[127,0]]]),2);
    const items=[
      {sku:'1',cat:'แจกันชุด',imageUrl:'a'},
      {sku:'2',cat:'ใบ',imageUrl:'b'},
      {sku:'3',cat:'',imageUrl:' b '},
      {sku:'4',cat:'ดอกไม้',imageUrl:'new'}
    ];
    const {scores,missing}=await dmjMatchPhotos(items,[1,0],index,()=>true);
    expect(missing).toEqual(['new']);
    expect(dmjRankPhotos(items,scores).map(p=>p.sku)).toEqual(['2','3','1']);
  });
  it('compares beyond the first page and handles cancellation',async()=>{
    const items=Array.from({length:5800},(_,i)=>({sku:i,imageUrl:'url'+i}));
    const index=dmjPhotoIndex(indexBuffer(items.map(p=>[p.imageUrl,p.sku===5799?[127,0]:[0,127]])),2);
    const {scores,missing}=await dmjMatchPhotos(items,[1,0],index,()=>true);
    expect(scores.size).toBe(items.length);
    expect(missing).toHaveLength(0);
    expect(dmjRankPhotos(items,scores)[0].sku).toBe(5799);
    expect((await dmjMatchPhotos(items,[1,0],index,()=>false)).scores.size).toBe(0);
  });
  it('normalizes signed quantized vectors and rejects malformed assets',()=>{
    expect(dmjPhotoScore([1,0],[-5,0])).toBe(-1);
    expect(dmjPhotoScore([1,0],[0,0])).toBeNull();
    const buf=indexBuffer([['x',[10,20]]]);
    expect(()=>dmjPhotoIndex(buf,3)).toThrow();
    expect(()=>dmjPhotoIndex(buf.slice(0,-1),2)).toThrow();
    expect(()=>dmjPhotoIndex(new ArrayBuffer(7),2)).toThrow();
  });
});
