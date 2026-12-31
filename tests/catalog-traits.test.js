import { describe, expect, it } from 'vitest';
import fs from 'node:fs';

const ui = fs.readFileSync(new URL('../ui.jsx', import.meta.url), 'utf8');
const main = fs.readFileSync(new URL('../views-main.jsx', import.meta.url), 'utf8');
const { dmjProfile, dmjCatalogSearch } = new Function(
  ui.slice(ui.indexOf('function dmjThaiKey('), ui.indexOf('function useProductSearchQuery(')) +
  main.slice(main.indexOf('const dmjTraits ='), main.indexOf('function DmjTraitPicker')) +
  '\nreturn { dmjProfile, dmjCatalogSearch };'
)();

const rows = [
  {sku:'A1',name:'ฟาแลนด์RT ขาว',cat:'Real Touch',qtyStore:0,qtyWH:5,price:90},
  {sku:'A2',name:'ไฮเดรนเยียB. ขาว',cat:'บูช',qtyStore:1,price:120},
  {sku:'A3',name:'กุหลาบหิน น้ำเงิน',cat:'กุหลาบหิน'},
  {sku:'A4',name:'กุหลาบ ชมพู',cat:'ดอกไม้',price:220},
  {sku:'A5',name:'กุหลาบRT ชมพู',cat:'ดอกไม้',price:130},
  {sku:'A6',name:'โบตั๋น',color:{name:'ครีม'},cat:'บูช'},
  {sku:'A7',name:'ต้นเงินไหลมา',cat:'ต้นไม้'},
];
const find = (q, role='saler')=>dmjCatalogSearch(rows,q,role).map(p=>p.sku);
describe('DMJ catalog traits',()=>{
  it('recognizes local names, attached abbreviations, English, and categories',()=>{
    expect(find('phalaenopsis white rt')).toEqual(['A1']);
    expect(find('กล้วยไม้สีขาว')).toEqual(['A1']);
    expect(find('ฟาแลน ขาว')).toEqual(['A1']);
    expect(find('ไฮเดนเยีย bush')).toEqual(['A2']);
    expect(find('peony cream')).toEqual(['A6']);
    expect(find('กุหลาบเหมือนจริงสีชมพู')).toEqual(['A5']);
  });
  it('separates plant names, colors and unknown details',()=>{
    expect(find('กุหลาบ')).toEqual(['A4','A5']);
    expect(find('สีเงิน')).toEqual([]);
    expect(find('rose pink ลายจุด')).toEqual([]);
    expect(find('blue')).toEqual(['A3']);
  });
  it('keeps stock and owner budget constraints separate',()=>{
    expect(find('ขาว มีของ')).toEqual(['A1','A2']);
    expect(find('ขาว มีของในร้าน')).toEqual(['A2']);
    expect(find('rose ราคาไม่เกิน 150 บาท','owner')).toEqual(['A5']);
    expect(find('rose ราคาไม่เกิน 150 บาท')).toEqual([]);
    expect(find('ไม่เกิน 150','owner')).toEqual(['A1','A2','A5']);
  });
  it('updates profiles without modifying product data',()=>{
    const p={name:'กุหลาบ',cat:'ดอกไม้'};
    expect(dmjProfile(p).tags.has('กุหลาบ')).toBe(true);
    p.name='ทิวลิป';
    expect([...dmjProfile(p).tags]).toEqual(['ทิวลิป']);
    expect(Object.keys(p)).toEqual(['name','cat']);
  });
  it('preserves SKU lookup and typo fallback',()=>{
    expect(find('Ａ１')).toEqual(['A1']);
    expect(find('A01')).toEqual([]);
    expect(dmjCatalogSearch([{name:'เบอร์รี่'}],'เบอรี่','saler')).toHaveLength(1);
  });
});
