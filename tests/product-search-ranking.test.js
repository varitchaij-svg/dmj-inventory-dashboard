import { describe, expect, it } from 'vitest';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../ui.jsx', import.meta.url), 'utf8');
const searchHelpers = source.slice(source.indexOf('function dmjThaiKey('), source.indexOf('function useProductSearchQuery('));
const { rankProductSearch, findProductByCode } = new Function(
  searchHelpers + '\nreturn { rankProductSearch, findProductByCode };',
)();

describe('ค้นหาสินค้าจากข้อความและรหัส', () => {
  it('แสดงรหัสตรงก่อนรหัสที่ขึ้นต้นเหมือนกัน แม้รายการตรงจะอยู่ลำดับท้าย', () => {
    const products = Array.from({ length: 24 }, (_, i) => ({ sku: 'TEST' + i, name: 'สินค้า' }));
    const exact = { sku: 'TEST', name: 'ตัวหลัก' };
    const barcode = { sku: 'BC1', name: 'ตรงบาร์โค้ด', barcode: 'TEST' };
    expect(rankProductSearch([...products, barcode, exact], ' test ').slice(0, 2)).toEqual([exact, barcode]);
    expect(findProductByCode([...products, barcode, exact], 'ＴＥＳＴ')).toBe(exact);
  });

  it('ใช้คำไทยที่สะกดคลาดเมื่อไม่มีผลตรง และไม่ผ่อนอักษรในรหัส', () => {
    const product = { sku: 'BR001', name: 'เบอร์รี่แดง ก้านยาว', category: 'ดอกไม้' };
    const other = { sku: 'BR01', name: 'เบอร์รี่แดง ก้านสั้น' };
    expect(rankProductSearch([product, other], '001 เบอรี่แดง')).toEqual([product]);
    expect(rankProductSearch([product, other], 'ก้านยาว เบอรี่แดง')).toEqual([product]);
    expect(rankProductSearch([product, other], 'เบอรี่แดง', false)).toEqual([]);
    expect(rankProductSearch([product], 'BR01')).toEqual([]);
  });

  it('ค้นคนละลำดับคำผ่านหมวด สี และขนาดได้', () => {
    const item = { sku: 'V-100', name: 'แจกัน', category: 'เซรามิก', color: { name: 'ขาว' }, size: '50 ซม.' };
    expect(rankProductSearch([item], '50 ขาว เซรามิก')).toEqual([item]);
  });

  it('ไม่เลือกบาร์โค้ดที่ซ้ำกันตอนสแกน', () => {
    const products = [{ sku: 'A', barcode: '00123' }, { sku: 'B', barcode: '00123' }];
    expect(findProductByCode(products, '00123')).toBe(null);
    expect(findProductByCode(products.slice(0, 1), '00123')).toBe(products[0]);
  });
});
