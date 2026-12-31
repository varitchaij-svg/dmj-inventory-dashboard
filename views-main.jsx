// views.jsx v20260521-fix4
// Tab views — Overview, Categories, Stock, Upload, Connect
const { useState: uS, useEffect: uE, useMemo: uM, useCallback: uC } = React;

// ตรวจว่าอยู่บนจอมือถือ (≤ bp) — ไว้ลด/รวมคอลัมน์ให้ตารางพอดีจอ ไม่ต้องเลื่อนแนวนอน
function useIsMobile(bp) {
  const q = bp || 600;
  const [m, setM] = uS(typeof window !== "undefined" ? window.innerWidth <= q : false);
  uE(() => {
    const h = () => setM(window.innerWidth <= q);
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, [q]);
  return m;
}

// ─────────────────────────────────────────────────────────────────────
// ERROR BOUNDARY — ป้องกัน white screen เมื่อ View component throw
// ต้องเป็น class component (React error boundary API ไม่รองรับ hooks)
// ─────────────────────────────────────────────────────────────────────
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(err) {
    return { error: err };
  }
  componentDidCatch(err, info) {
    console.error('[ErrorBoundary]', err, info && info.componentStack);
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{padding:"24px 16px",textAlign:"center",fontFamily:"inherit"}}>
          <div style={{fontSize:48,marginBottom:12}}>😵</div>
          <div style={{fontSize:18,fontWeight:700,color:"#dc2626",marginBottom:8}}>เกิดข้อผิดพลาด</div>
          <div style={{fontSize:14,color:"#6b7280",marginBottom:20,whiteSpace:"pre-wrap",wordBreak:"break-word",maxWidth:320,margin:"0 auto 20px"}}>
            {this.state.error.message || String(this.state.error)}
          </div>
          <button
            onClick={() => { this.setState({ error: null }); window.location.reload(); }}
            style={{padding:"10px 24px",background:"#2563eb",color:"#fff",border:"none",borderRadius:8,fontSize:16,cursor:"pointer",fontFamily:"inherit"}}>
            โหลดใหม่
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// ────────────────────────────────────────────────────────────
// completeMonths — ตัด "เดือนปัจจุบันที่ยังไม่จบ" ออกก่อนหาค่าเฉลี่ย
// ────────────────────────────────────────────────────────────
// ทุกที่ที่คิด "เฉลี่ย N เดือนล่าสุด" เคยนับเดือนปัจจุบันเป็นเดือนเต็ม ทั้งที่เพิ่งผ่านไปไม่กี่วัน
// → ค่าเฉลี่ยต่ำกว่าจริงได้ถึง ~33% (วันที่ 1 ของเดือน ยอดเกือบ 0 แต่ถูกหาร 3 เท่ากัน)
// → ตัวเลข "ควรสั่ง" ต่ำตาม = เสี่ยงสั่งของขาด
// รับได้ทั้ง array ของ object `{month:"MM/YYYY"}` (p.monthly) และ array ของ string
// "MM/YYYY" (monthLabels) — สองแบบนี้ใช้กันคนละที่ ถ้ารองรับแบบเดียวอีกแบบจะเงียบ ๆ
// ไม่กรองอะไรเลย (เจอมาแล้วตอนเขียนรอบแรก)
function completeMonths(monthly) {
  if (!Array.isArray(monthly) || monthly.length === 0) return monthly;
  const now = new Date();
  const currentMonth = `${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
  return monthly.filter(m => {
    if (m == null) return false;
    const key = typeof m === 'string' ? m : m.month;
    return key !== currentMonth;
  });
}

async function ensureXlsx() {
  if (window.XLSX) return;
  await new Promise(function (res, rej) {
    var s = document.createElement('script');
    s.src = 'https://unpkg.com/xlsx@0.18.5/dist/xlsx.full.min.js';
    s.onload = res; s.onerror = rej;
    document.head.appendChild(s);
  });
}

// ── jsPDF loader + Canvas card helpers ───────────────────────────────────────
// โหลด on-demand ผ่าน CDN — ไม่ใส่ <script> ไว้ใน Doomuenjing Dashboard.html เพราะปุ่ม
// ดาวน์โหลดการ์ดใช้ไม่บ่อย ไม่ต้องจ่ายค่าโหลดทุกครั้งที่เปิดแอป (ต่างจาก html2canvas ที่
// self-host เพราะใช้บ่อยกว่า — พิมพ์ใบเสร็จ POS) · คนละสถานการณ์กับกติกาในเอกสาร
// "ห้าม html2canvas/jsPDF" ซึ่งพูดถึงเฉพาะใบเสนอราคา/ใบแจ้งหนี้ที่ต้องได้เลย์เอาต์ A4 จริง
// จาก window.print() เท่านั้น
async function ensureJsPDF() {
  if (window.jspdf && window.jspdf.jsPDF) return;
  await new Promise(function(res, rej) {
    var s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
    s.onload = res;
    s.onerror = function() {
      var s2 = document.createElement('script');
      s2.src = 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js';
      s2.onload = res; s2.onerror = rej;
      document.head.appendChild(s2);
    };
    document.head.appendChild(s);
  });
}

async function loadImgSafe(url) {
  if (!url) return null;
  return new Promise(function(resolve) {
    var img = new window.Image();
    // ไม่ตั้ง crossOrigin — โหลดได้จากทุก server แต่ canvas อาจ tainted
    var t = setTimeout(function() { resolve(null); }, 6000);
    img.onload = function() { clearTimeout(t); resolve(img); };
    img.onerror = function() { clearTimeout(t); resolve(null); };
    img.src = url;
  });
}

// ── loadImgForCard: โหลดรูปผ่าน GAS proxy เพื่อหลีกเลี่ยง CORS tainted canvas ──
// ใช้กับ downloadSupplierCardsPdf เพื่อให้ canvas.toDataURL() ทำงานได้จริง
// fallback คืน null (canvas จะใช้ gradient placeholder แทน)
// ⚠️ proxy 1 คำขอ = 1 GAS execution + UrlFetchApp (ช้า) — เดิมยิงพร้อมกัน 59 ใบ (Promise.all)
// GAS รับ execution พร้อมกันได้จำกัด (executeAs USER_DEPLOYING = user เดียวกันทั้งหมด) →
// หลายใบ timeout/ถูกปฏิเสธ → รูปหายเป็นกระดาน · แก้: (1) จำกัด concurrency (downloadSupplierCardsPdf)
// (2) มี timeout จริงที่ fetch เอง (fetch ไม่มี timeout ในตัว — ค้างได้ตลอดกาล) (3) retry 1 ครั้ง
async function loadImgForCard(imageUrl, attempt) {
  if (!imageUrl) return null;
  var base = (typeof GOOGLE_SHEET_URL !== 'undefined') ? GOOGLE_SHEET_URL : null;
  if (!base) return null;
  try {
    var proxyUrl = new URL(base);
    proxyUrl.searchParams.set('action', 'imgProxy');
    proxyUrl.searchParams.set('u', imageUrl);
    // AbortController: ตัดคำขอที่ค้างเกิน 20 วิ (proxy ดึงรูปจาก ZORT + base64 encode อาจนาน)
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var to = ctrl ? setTimeout(function() { ctrl.abort(); }, 20000) : null;
    var resp = await fetch(proxyUrl.toString(), ctrl ? { signal: ctrl.signal } : {});
    if (to) clearTimeout(to);
    var data = await dmjJson(resp);
    if (data && data.d) {
      var img = await new Promise(function(resolve) {
        var im = new window.Image();
        var t = setTimeout(function() { resolve(null); }, 10000);
        im.onload = function() { clearTimeout(t); resolve(im); };
        im.onerror = function() { clearTimeout(t); resolve(null); };
        im.src = data.d;
      });
      if (img) return img;
    }
  } catch(e) { /* proxy/เน็ตพลาด → ลองใหม่/placeholder */ }
  // retry 1 ครั้ง (ส่วนใหญ่ที่พลาดคือ timeout ตอน GAS แน่น — รอบสองมักผ่าน)
  if (!attempt) return loadImgForCard(imageUrl, 1);
  return null;
}

function hexToRgb(hex) {
  var r = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return r ? { r: parseInt(r[1],16), g: parseInt(r[2],16), b: parseInt(r[3],16) } : null;
}

function rrectFill(ctx, x, y, w, h, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x+r, y);
  ctx.lineTo(x+w-r, y); ctx.quadraticCurveTo(x+w, y, x+w, y+r);
  ctx.lineTo(x+w, y+h-r); ctx.quadraticCurveTo(x+w, y+h, x+w-r, y+h);
  ctx.lineTo(x+r, y+h); ctx.quadraticCurveTo(x, y+h, x, y+h-r);
  ctx.lineTo(x, y+r); ctx.quadraticCurveTo(x, y, x+r, y);
  ctx.closePath();
  ctx.fill();
}

function wrapTextLines(ctx, text, maxW, maxLines) {
  var words = (text || '').split(/\s+/);
  var lines = [], cur = '';
  for (var i = 0; i < words.length; i++) {
    var test = cur ? cur + ' ' + words[i] : words[i];
    if (ctx.measureText(test).width > maxW && cur) {
      lines.push(cur);
      if (lines.length >= maxLines) { lines[lines.length-1] += '…'; return lines; }
      cur = words[i];
    } else { cur = test; }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ตัดข้อความทีละตัวอักษรจนพอดีความกว้าง (เหมือน pattern ใน drawTop10CatCanvas) —
// ⚠️ ใช้เป็นตาข่ายกันเหนียวคู่กับ wrapTextLines เสมอ ไม่ใช่ตัวแทน — wrapTextLines ตัดที่
// ขอบคำ (แบ่งด้วยช่องว่าง) เท่านั้น ข้อความไทยที่พิมพ์ติดกันไม่มีช่องว่างเลย (SKU พิมพ์ผิด/
// ไม่ตรง business rule, หรือชื่อสินค้าที่กรอกไม่มีวรรค) จะไม่ถูกตัดบรรทัดเลยและวิ่งล้นขอบการ์ด
// ซึ่งเป็นเอกสารพิมพ์ — ล้นแล้วไม่มีใครเห็นจนกว่าจะพิมพ์ออกมาแจกไปแล้ว
function clampTextWidth(ctx, text, maxW) {
  var s = text || '';
  if (ctx.measureText(s).width <= maxW) return s;
  while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
  return s + '…';
}

// ── drawSupplierPdfCard: การ์ดสินค้า 1 ใบ สำหรับตาราง PDF A4 (9 การ์ด/หน้า 3×3) ──
// เรียกจาก downloadSupplierCardsPdf เท่านั้น — Wc/Hc คือขนาดช่องในตาราง (px ที่ resolution พิมพ์)
//
// ⚠️ เลย์เอาต์ "ยึดข้อความไว้ก้อนล่าง สูงคงที่ตาม W · รูปกินพื้นที่ที่เหลือ" โดยตั้งใจ:
//   1. ขนาดตัวอักษรอิงความ "กว้าง" การ์ด (W) ล้วน — ทุก density ใช้ 3 คอลัมน์ การ์ดจึงกว้างเท่ากัน
//      → ตัวอักษรขนาดเท่ากันเป๊ะไม่ว่าจะ 9 หรือ 12 การ์ด/หน้า · เปลี่ยนจำนวน/หน้าได้โดยไม่พังสัดส่วน
//   2. การ์ดสูงขึ้น (9/หน้า) → "รูปใหญ่ขึ้นเอง" (imgBandH = H − ก้อนข้อความ) ตรงกับที่เจ้าของขอ
//      "รูปใหญ่/ชัดสุด" · ก้อนข้อความล่างสูงเท่าเดิมทุก density
//   3. ⚠️ **clamp ข้อความทุกชิ้น** (SKU/ชื่อสี/ชื่อสินค้า/วันที่/คงเหลือ/ราคา/แยกคลัง) เทียบความกว้าง
//      ที่วัดด้วย measureText — เพราะ measure กับ draw ใช้ฟอนต์ตัวเดียวกันบนเครื่องเดียวกัน จึงกัน
//      "ตัวหนังสือตกขอบ" ได้ทุกเครื่องแม้ฟอนต์กว้างต่างกัน (iOS ตกไปใช้ฟอนต์ไทยที่กว้างกว่า
//      → ของเดิมที่ไม่ clamp บรรทัด "แยกคลัง"/"ชื่อสี" ล้นขอบขวาบนมือถือจริง ทั้งที่บนเทสต์ไม่ล้น)
function drawSupplierPdfCard(p, img, accentColor, Wc, Hc) {
  var FONT = '\'Sarabun\',\'Noto Sans Thai\',\'Segoe UI\',Arial,sans-serif';
  var acc = accentColor || '#16a34a';
  var total = (p.qtyWH || 0) + (p.qtyStore || 0);
  var outOfStock = !p.isMTO && total === 0;
  var lowStock   = !p.isMTO && total > 0 && total <= 36;
  var hasImg = img && img.naturalWidth > 0;
  var price = p.price || p.stdPrice || '';
  var hasBreakdown = !p.isMTO && ((p.qtyStore || 0) > 0 || (p.qtyWH || 0) > 0);

  var SCALE = 2; // backing-store scale เพื่อความคมของเส้น/ตัวอักษร (Wc/Hc คือ px เป้าหมายตอนพิมพ์แล้ว)
  var c = document.createElement('canvas');
  c.width = Wc * SCALE; c.height = Hc * SCALE;
  var ctx = c.getContext('2d');
  ctx.scale(SCALE, SCALE);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  var W = Wc, H = Hc;
  var PAD = W * 0.04;

  // ── ขนาดตัวอักษร (อิง W ล้วน) ──
  var fSku = W * 0.058, fColor = W * 0.041, fName = W * 0.05, fDate = W * 0.038,
      fLab = W * 0.045, fVal = W * 0.07, fBrk = W * 0.04;
  var nameLineH = fName * 1.3;
  var rowGap = W * 0.02;
  var padTop = W * 0.03, padBot = W * 0.035;
  var chipH = fDate + W * 0.028;

  // ── ก้อนข้อความสูง "คงที่" (จองพื้นที่สูงสุด: ชื่อ 2 บรรทัด + วันที่ + แยกคลัง) ──
  // เพื่อให้ imgBandH เท่ากันทุกใบ → รูปในตารางเรียงตรงกันสวยงาม (การ์ดที่ข้อมูลน้อยกว่าจะมี
  // ช่องว่างท้ายเล็กน้อย ยอมแลกกับตารางที่รูปเรียงระดับเดียวกัน — catalog อ่านง่ายกว่า)
  ctx.textBaseline = 'alphabetic';
  ctx.font = 'bold ' + fName + 'px ' + FONT;
  var nameLines = wrapTextLines(ctx, p.name || '', W - PAD * 2, 2);
  var reserveTextBlockH = padTop + fSku * 1.05 + rowGap + 2 * nameLineH
                        + (chipH + rowGap)                 // จองที่ชิปวันที่เสมอ
                        + rowGap * 0.6 + 1 + rowGap * 0.9 + fVal * 1.05
                        + (rowGap * 0.35 + fBrk * 1.2)     // จองที่แยกคลังเสมอ
                        + padBot;
  var imgBandH = Math.max(H * 0.30, H - reserveTextBlockH);

  // ── การ์ด (พื้นขาว + มุมโค้ง) ──
  var CR = W * 0.04;
  function cardPath() {
    ctx.beginPath();
    ctx.moveTo(CR, 0);
    ctx.lineTo(W - CR, 0); ctx.arcTo(W, 0, W, CR, CR);
    ctx.lineTo(W, H - CR); ctx.arcTo(W, H, W - CR, H, CR);
    ctx.lineTo(CR, H); ctx.arcTo(0, H, 0, H - CR, CR);
    ctx.lineTo(0, CR); ctx.arcTo(0, 0, CR, 0, CR);
    ctx.closePath();
  }
  cardPath();
  ctx.fillStyle = '#fff';
  ctx.fill();

  // ── โซนรูป (บนสุด สูง imgBandH) — รูปแบบ fit เต็มกรอบ ไม่ครอปสินค้า ──
  var IPAD = W * 0.02;
  ctx.save();
  cardPath(); ctx.clip(); // กันเนื้อรูปล้นออกนอกมุมโค้งของการ์ด
  var gBg = ctx.createLinearGradient(0, 0, 0, imgBandH);
  gBg.addColorStop(0, '#f6f8f4');
  gBg.addColorStop(1, '#ffffff');
  ctx.fillStyle = gBg;
  ctx.fillRect(0, 0, W, imgBandH);

  var ix = IPAD, iy = IPAD, iw = W - IPAD * 2, ih = imgBandH - IPAD * 2;
  if (hasImg) {
    // object-fit: contain — เต็มกรอบพอดี ไม่ครอปสินค้า
    var scale = Math.min(iw / img.naturalWidth, ih / img.naturalHeight);
    var dw = img.naturalWidth * scale, dh = img.naturalHeight * scale;
    ctx.drawImage(img, ix + (iw - dw) / 2, iy + (ih - dh) / 2, dw, dh);
  } else {
    // placeholder: gradient + จุดสี (เหมือน placeholder เดิมของแอป)
    var baseColor = (p.color && p.color.hex) ? p.color.hex : acc;
    var rgb = hexToRgb(baseColor) || { r: 22, g: 101, b: 52 };
    var gPh = ctx.createLinearGradient(ix, iy, ix + iw, iy + ih);
    gPh.addColorStop(0, 'rgba(' + Math.min(rgb.r+80,255) + ',' + Math.min(rgb.g+80,255) + ',' + Math.min(rgb.b+80,255) + ',0.25)');
    gPh.addColorStop(1, 'rgba(' + Math.min(rgb.r+40,255) + ',' + Math.min(rgb.g+40,255) + ',' + Math.min(rgb.b+40,255) + ',0.12)');
    ctx.fillStyle = gPh;
    ctx.fillRect(ix, iy, iw, ih);
    if (p.color && p.color.hex) {
      ctx.fillStyle = p.color.hex;
      ctx.beginPath();
      ctx.arc(ix + iw / 2, iy + ih / 2, Math.min(iw, ih) * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = W * 0.008;
      ctx.stroke();
    }
  }
  ctx.restore();

  // เส้นแบ่งรูป/เนื้อหา + ขอบการ์ด
  ctx.strokeStyle = '#eef1ec';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, imgBandH); ctx.lineTo(W, imgBandH); ctx.stroke();
  cardPath();
  ctx.strokeStyle = '#e5e7eb';
  ctx.lineWidth = 1;
  ctx.stroke();

  // ป้าย "หมด"/"เหลือ N" — มุมขวาบนของโซนรูป
  if (outOfStock || lowStock) {
    var badgeLabel = outOfStock ? 'หมด' : ('เหลือ ' + total);
    var badgeColor = outOfStock ? '#ef4444' : '#f97316';
    var badgeFont = W * 0.044;
    ctx.font = 'bold ' + badgeFont + 'px ' + FONT;
    ctx.textBaseline = 'middle';
    var bw = ctx.measureText(badgeLabel).width + W * 0.028, bh = badgeFont * 1.5;
    var bx = W - IPAD * 1.4 - bw, by = IPAD * 1.4;
    rrectFill(ctx, bx, by, bw, bh, bh * 0.28, badgeColor);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.fillText(badgeLabel, bx + bw / 2, by + bh / 2);
    ctx.textBaseline = 'alphabetic';
  }

  // ── ก้อนข้อความล่าง (ไล่จาก imgBandH ลงมา — จองพื้นที่คงที่ รูปเรียงระดับเดียวกันทุกใบ) ──
  var y = imgBandH + padTop;
  ctx.textAlign = 'left';

  // SKU (ซ้าย, clamp ≤54%) + จุดสี/ชื่อสี (ขวา, clamp ≤42%) — จองคนละครึ่ง ไม่ชน/ไม่ล้น
  ctx.font = 'bold ' + fSku + 'px monospace';
  ctx.fillStyle = '#374151';
  var skuBase = y + fSku * 0.82;
  ctx.fillText(clampTextWidth(ctx, p.sku || '', (W - PAD * 2) * 0.54), PAD, skuBase);

  if (p.color && p.color.hex) {
    ctx.font = fColor + 'px ' + FONT;
    var cname = p.color.name ? clampTextWidth(ctx, p.color.name, (W - PAD * 2) * 0.42) : '';
    var cnameW = cname ? ctx.measureText(cname).width : 0;
    var dotR = W * 0.022;
    var nameRight = W - PAD;
    var dotCx = nameRight - cnameW - (cname ? W * 0.016 : 0) - dotR;
    ctx.fillStyle = p.color.hex;
    ctx.beginPath();
    ctx.arc(dotCx, skuBase - fColor * 0.35, dotR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();
    if (cname) {
      ctx.fillStyle = '#6b7280';
      ctx.textAlign = 'right';
      ctx.fillText(cname, nameRight, skuBase);
      ctx.textAlign = 'left';
    }
  }
  y += fSku * 1.05 + rowGap;

  // ชื่อสินค้า (ตัวหนา สูงสุด 2 บรรทัด · clamp ทุกบรรทัด กันชื่อไม่มีวรรคล้นขอบ)
  ctx.font = 'bold ' + fName + 'px ' + FONT;
  ctx.fillStyle = '#111827';
  nameLines.forEach(function(line) {
    ctx.fillText(clampTextWidth(ctx, line, W - PAD * 2), PAD, y + fName * 0.82);
    y += nameLineH;
  });

  // ชิปวันที่เข้าล่าสุด + จำนวนที่เข้า (สีเขียวอ่อน เห็นชัด — ตามที่เจ้าของขอ)
  if (p.lastStockInDate) {
    ctx.font = '600 ' + fDate + 'px ' + FONT;
    var dateLabel = '📅 เข้าล่าสุด ' + p.lastStockInDate + (p.lastStockInQty ? (' · ' + p.lastStockInQty + ' ชิ้น') : '');
    dateLabel = clampTextWidth(ctx, dateLabel, W - PAD * 2);
    var dTw = ctx.measureText(dateLabel).width;
    var chipPadX = W * 0.015;
    rrectFill(ctx, PAD, y, dTw + chipPadX * 2, chipH, chipH * 0.32, '#eef7ee');
    ctx.fillStyle = '#2c6a39';
    ctx.fillText(dateLabel, PAD + chipPadX, y + chipH / 2 + fDate * 0.34);
    y += chipH + rowGap;
  }

  // ── ท้ายการ์ด: เส้นประ + คงเหลือ/ราคา + แยกคลัง ──
  y += rowGap * 0.6;
  ctx.strokeStyle = '#e5e7eb';
  ctx.lineWidth = 1;
  ctx.setLineDash([W * 0.01, W * 0.0075]);
  ctx.beginPath(); ctx.moveTo(PAD, y); ctx.lineTo(W - PAD, y); ctx.stroke();
  ctx.setLineDash([]);
  y += 1 + rowGap * 0.9;

  var footBase = y + fVal * 0.82;
  ctx.textAlign = 'left';
  ctx.font = '600 ' + fLab + 'px ' + FONT;
  ctx.fillStyle = '#9ca3af';
  ctx.fillText('คงเหลือ', PAD, footBase);
  var labW = ctx.measureText('คงเหลือ').width;
  var qtyStr = String(total <= 0 ? 0 : total);
  ctx.font = '800 ' + fVal + 'px ' + FONT;
  ctx.fillStyle = outOfStock ? '#ef4444' : lowStock ? '#f97316' : '#111827';
  // จอง budget: คงเหลือ (ซ้าย ≤50%) · ราคา (ขวา ≤46%) — clamp กันชนกลางการ์ด
  qtyStr = clampTextWidth(ctx, qtyStr, (W - PAD * 2) * 0.5 - labW - W * 0.02);
  ctx.fillText(qtyStr, PAD + labW + W * 0.016, footBase);

  if (price) {
    ctx.textAlign = 'right';
    ctx.font = '800 ' + fVal + 'px ' + FONT;
    ctx.fillStyle = acc;
    ctx.fillText(clampTextWidth(ctx, '฿' + price, (W - PAD * 2) * 0.46), W - PAD, footBase);
    ctx.textAlign = 'left';
  }
  y += fVal * 1.05;

  // แยกคลัง/หน้าร้าน (clamp กันล้นขอบขวาบนฟอนต์กว้าง)
  if (hasBreakdown) {
    y += rowGap * 0.35;
    ctx.font = fBrk + 'px ' + FONT;
    ctx.fillStyle = '#9ca3af';
    var brk = '🏪 หน้าร้าน ' + (p.qtyStore || 0) + ' · 🏭 คลัง ' + (p.qtyWH || 0);
    ctx.fillText(clampTextWidth(ctx, brk, W - PAD * 2), PAD, y + fBrk * 0.85);
  }

  return c;
}

// ── drawPdfHeaderCanvas / drawPdfFooterCanvas: หัว-ท้ายกระดาษ A4 เป็นรูป ──
// ⚠️ วาดผ่าน canvas ไม่ใช่ jsPDF doc.text() โดยตั้งใจ — ฟอนต์มาตรฐาน 14 ตัวของ jsPDF
// (helvetica/times/courier) ไม่มีตัวอักษรไทย ใช้ doc.text() กับข้อความไทยจะได้กล่องว่าง/เพี้ยน
// ต้อง embed ฟอนต์ไทยเองถึงจะใช้ text API ได้ — ทางที่ง่ายและชัวร์กว่าคือ rasterize เป็นรูป
// เหมือนการ์ดสินค้า แล้วฝังด้วย doc.addImage() ทั้งหมด (เบราว์เซอร์ render ฟอนต์ไทยให้เองผ่าน canvas)
function drawPdfHeaderCanvas(title, subtitle, pageLabel, dateStr, accentColor, Wpx, Hpx) {
  var FONT = '\'Sarabun\',\'Noto Sans Thai\',\'Segoe UI\',Arial,sans-serif';
  var SCALE = 2;
  var c = document.createElement('canvas');
  c.width = Wpx * SCALE; c.height = Hpx * SCALE;
  var ctx = c.getContext('2d');
  ctx.scale(SCALE, SCALE);
  var W = Wpx, H = Hpx;
  ctx.textBaseline = 'alphabetic';

  ctx.font = (H * 0.62) + 'px ' + FONT;
  ctx.fillStyle = '#14251a';
  ctx.textAlign = 'left';
  ctx.fillText('🏭', 0, H * 0.72);
  var iconW = ctx.measureText('🏭').width + W * 0.012;

  ctx.font = 'bold ' + (H * 0.34) + 'px ' + FONT;
  ctx.fillStyle = '#14251a';
  ctx.fillText(title, iconW, H * 0.42);

  ctx.font = (H * 0.2) + 'px ' + FONT;
  ctx.fillStyle = '#5f6b60';
  ctx.fillText(subtitle, iconW, H * 0.72);

  ctx.textAlign = 'right';
  ctx.font = 'bold ' + (H * 0.27) + 'px ' + FONT;
  ctx.fillStyle = accentColor || '#1b5e20';
  ctx.fillText(pageLabel, W, H * 0.42);

  ctx.font = (H * 0.19) + 'px ' + FONT;
  ctx.fillStyle = '#5f6b60';
  ctx.fillText(dateStr, W, H * 0.72);

  ctx.strokeStyle = accentColor || '#1b5e20';
  ctx.lineWidth = H * 0.045;
  ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(W, H); ctx.stroke();

  return c;
}

function drawPdfFooterCanvas(brandLabel, totalLabel, pageNum, Wpx, Hpx) {
  var FONT = '\'Sarabun\',\'Noto Sans Thai\',\'Segoe UI\',Arial,sans-serif';
  var SCALE = 2;
  var c = document.createElement('canvas');
  c.width = Wpx * SCALE; c.height = Hpx * SCALE;
  var ctx = c.getContext('2d');
  ctx.scale(SCALE, SCALE);
  var W = Wpx, H = Hpx;

  ctx.strokeStyle = '#eef1ec';
  ctx.lineWidth = H * 0.05;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W, 0); ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.font = (H * 0.34) + 'px ' + FONT;
  ctx.fillStyle = '#8a948a';
  ctx.textAlign = 'left';
  ctx.fillText(brandLabel, 0, H * 0.58);

  ctx.font = 'bold ' + (H * 0.36) + 'px ' + FONT;
  ctx.fillStyle = '#5f6b60';
  ctx.textAlign = 'center';
  ctx.fillText(totalLabel, W / 2, H * 0.58);

  ctx.font = (H * 0.34) + 'px ' + FONT;
  ctx.fillStyle = '#8a948a';
  ctx.textAlign = 'right';
  ctx.fillText(String(pageNum), W, H * 0.58);

  return c;
}

// ── drawTop10CatCanvas: วาด card Top 10 ขายดีต่อหมวด เป็น canvas ──
// ใช้ loadImgForCard (GAS proxy) เพื่อไม่ติด CORS — pattern เดียวกับ drawSupplierPdfCard
function drawTop10CatCanvas(g, imgMap, cc, role, periodLabel) {
  var W = 440; // กว้างขึ้น + เผื่อ margin ขวา กันคอลัมน์ยอดเงินตกขอบ
  var FONT = "'Sarabun','Noto Sans Thai','Segoe UI',Arial,sans-serif";
  var SCALE = 2;
  var HDR_H = 44;
  var ROW_H = 52;
  var FTR_H = periodLabel ? 28 : 0; // footer แสดงช่วงเวลา
  var products = g.products || [];
  var H = HDR_H + products.length * ROW_H + 8 + FTR_H;

  var c = document.createElement('canvas');
  c.width = W * SCALE; c.height = H * SCALE;
  var ctx = c.getContext('2d');
  ctx.scale(SCALE, SCALE);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Background
  ctx.fillStyle = '#fafcf7';
  ctx.fillRect(0, 0, W, H);

  // ── Header ──
  var rgb = hexToRgb(cc) || { r: 22, g: 101, b: 52 };
  ctx.fillStyle = 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.08)';
  ctx.fillRect(0, 0, W, HDR_H);
  ctx.fillStyle = cc;
  ctx.fillRect(0, HDR_H - 2, W, 2); // bottom border line
  // color dot
  ctx.beginPath();
  ctx.arc(18, HDR_H / 2, 5, 0, Math.PI * 2);
  ctx.fill();
  // category name
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 13px ' + FONT;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(g.cat, 32, HDR_H / 2);
  // revenue (owner only)
  if (role === 'owner') {
    ctx.fillStyle = cc;
    ctx.font = 'bold 11px ' + FONT;
    ctx.textAlign = 'right';
    ctx.fillText(fmtB(g.totalRev), W - 16, HDR_H / 2);
  }

  // ── Product rows ──
  function thumbRoundedPath(ix, iy) {
    ctx.beginPath();
    ctx.moveTo(ix + 6, iy);
    ctx.lineTo(ix + 30, iy); ctx.arcTo(ix + 36, iy, ix + 36, iy + 6, 6);
    ctx.lineTo(ix + 36, iy + 30); ctx.arcTo(ix + 36, iy + 36, ix + 30, iy + 36, 6);
    ctx.lineTo(ix + 6, iy + 36); ctx.arcTo(ix, iy + 36, ix, iy + 30, 6);
    ctx.lineTo(ix, iy + 6); ctx.arcTo(ix, iy, ix + 6, iy, 6);
    ctx.closePath();
  }

  products.forEach(function(p, i) {
    var ry = HDR_H + i * ROW_H;
    var midY = ry + ROW_H / 2;

    // row separator
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(0, ry, W, 1);

    // rank
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (i < 3) {
      ctx.font = '15px ' + FONT;
      ctx.fillText(i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉', 14, midY);
    } else {
      ctx.fillStyle = '#9ca3af';
      ctx.font = 'bold 10px ' + FONT;
      ctx.fillText('#' + (i + 1), 14, midY);
    }

    // image thumbnail 36×36
    var IX = 30, IY = ry + (ROW_H - 36) / 2;
    rrectFill(ctx, IX, IY, 36, 36, 6, '#fff');
    ctx.strokeStyle = '#e5e7eb'; ctx.lineWidth = 1;
    thumbRoundedPath(IX, IY); ctx.stroke();

    var img = imgMap[p.sku];
    if (img && img.naturalWidth > 0) {
      ctx.save();
      thumbRoundedPath(IX, IY); ctx.clip();
      var sc = Math.min(36 / img.naturalWidth, 36 / img.naturalHeight);
      var dw = img.naturalWidth * sc, dh = img.naturalHeight * sc;
      ctx.drawImage(img, IX + (36 - dw) / 2, IY + (36 - dh) / 2, dw, dh);
      ctx.restore();
    } else if (p.color && p.color.hex) {
      rrectFill(ctx, IX, IY, 36, 36, 6, p.color.hex + '33');
    }
    // color dot badge on thumbnail
    if (p.color && p.color.hex) {
      ctx.fillStyle = p.color.hex;
      ctx.beginPath(); ctx.arc(IX + 29, IY + 29, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    }

    // name + qty text
    var TX = 74;
    var maxW = role === 'owner' ? W - TX - 92 : W - TX - 12;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 11.5px ' + FONT;
    var name = p.name || '';
    while (name.length > 1 && ctx.measureText(name).width > maxW) name = name.slice(0, -1);
    if (name.length < (p.name || '').length) name = name.slice(0, -1) + '…';
    ctx.fillText(name, TX, midY - 4);

    ctx.fillStyle = '#9ca3af';
    ctx.font = '10px ' + FONT;
    ctx.fillText(fmtN(p._pQty) + ' ชิ้น · คงเหลือ ' + fmtN(stockQty(p)), TX, midY + 11);

    // revenue (owner)
    if (role === 'owner' && p._pRev) {
      ctx.fillStyle = '#374151';
      ctx.font = 'bold 11.5px ' + FONT;
      ctx.textAlign = 'right';
      ctx.fillText(fmtB(p._pRev), W - 16, midY + 4);
    }
  });

  // ── Footer: ช่วงเวลาข้อมูล ──
  if (periodLabel && FTR_H > 0) {
    var fy = H - FTR_H;
    ctx.fillStyle = '#f0fdf4';
    ctx.fillRect(0, fy, W, FTR_H);
    ctx.fillStyle = '#d1fae5';
    ctx.fillRect(0, fy, W, 1);
    ctx.fillStyle = '#6b7280';
    ctx.font = '10.5px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ข้อมูลการขาย: ' + periodLabel, W / 2, fy + FTR_H / 2);
  }

  return c;
}

// ── downloadSupplierCardsPdf: PDF แคตตาล็อกสินค้า A4 (9 การ์ด/หน้า 3×3) ──
// แทนที่ downloadSupplierCardsZip เดิม (ZIP รูปแยกไฟล์) ตามที่เจ้าของขอ (ส.ค. 2569)
// 9 การ์ด/หน้า (เจ้าของขอ "รูปใหญ่ขึ้น" หลังเห็น 12/หน้าจริง) · รูปแบบ fit (ไม่ครอปสินค้า) ·
// ชิปวันที่เข้าล่าสุดเห็นชัด · ราคา/คงเหลือ/แยกคลัง-หน้าร้าน/สี ครบทุกใบ
// ⚠️ drawSupplierPdfCard คำนวณสัดส่วนเองจาก Wc/Hc (ก้อนข้อความสูงคงที่ตาม W · รูปกินที่เหลือ)
// จึงเปลี่ยน COLS/ROWS ได้โดยไม่ต้องแก้ฟังก์ชันวาด — การ์ดสูงขึ้น = รูปใหญ่ขึ้นเอง
async function downloadSupplierCardsPdf(groupName, items, accentColor, onProgress) {
  await ensureJsPDF();
  var acc = accentColor || '#16a34a';

  // ── โหลดรูปผ่าน GAS proxy แบบจำกัด concurrency ──
  // ⚠️ เดิม Promise.all ยิงทุกใบพร้อมกัน (59 คำขอ) → GAS แน่น → รูปหายเป็นกระดาน (เจอจริง)
  // จำกัดทีละ POOL ใบ + retry (ใน loadImgForCard) → รูปโหลดครบขึ้นมาก แลกกับช้าลงนิด
  var imgMap = {};
  var withImg = items.filter(function(p) { return p.imageUrl; });
  var loaded = 0, cursor = 0, POOL = 4;
  async function imgWorker() {
    while (cursor < withImg.length) {
      var p = withImg[cursor++];
      imgMap[p.sku] = await loadImgForCard(p.imageUrl);
      loaded++;
      if (onProgress) onProgress('load', loaded, withImg.length);
    }
  }
  var workers = [];
  for (var w = 0; w < Math.min(POOL, withImg.length); w++) workers.push(imgWorker());
  await Promise.all(workers);

  // ── เรขาคณิตหน้า A4 (มม.) — 9 การ์ด/หน้า (3 คอลัมน์ × 3 แถว) ──
  var PAGE_W = 210, PAGE_H = 297;
  var MARGIN = 9, HEADER_H = 14, HEADER_GAP = 3, FOOTER_H = 8, FOOTER_GAP = 3, GAP = 3.5;
  var COLS = 3, ROWS = 3;
  var PER_PAGE = COLS * ROWS;
  var usableW = PAGE_W - MARGIN * 2;
  var cellW = (usableW - GAP * (COLS - 1)) / COLS;
  var gridTop = MARGIN + HEADER_H + HEADER_GAP;
  var gridBottom = PAGE_H - MARGIN - FOOTER_H - FOOTER_GAP;
  var cellH = (gridBottom - gridTop - GAP * (ROWS - 1)) / ROWS;

  var PXPMM = 6; // ความละเอียด canvas ก่อนฝัง PDF (×SCALE 2 ในฟังก์ชันวาด ≈ 305dpi ตอนพิมพ์จริง)
  var cardWpx = Math.round(cellW * PXPMM);
  var cardHpx = Math.round(cellH * PXPMM);
  var headerWpx = Math.round(usableW * PXPMM), headerHpx = Math.round(HEADER_H * PXPMM);
  var footerWpx = headerWpx, footerHpx = Math.round(FOOTER_H * PXPMM);

  var jsPDFCtor = window.jspdf.jsPDF;
  var doc = new jsPDFCtor({ unit: 'mm', format: 'a4', compress: true });
  var pages = Math.max(1, Math.ceil(items.length / PER_PAGE));
  var todayStr = new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
  var safeName = (groupName || 'supplier').replace(/[\/\\:*?"<>|]/g, '_');

  function drawPageChrome(pageIdx) {
    var hc = drawPdfHeaderCanvas(
      (groupName || 'สินค้า') + ' · แคตตาล็อกสินค้า',
      'ราคาส่ง · เรียงตามรหัสสินค้า (SKU)',
      'หน้า ' + (pageIdx + 1) + ' / ' + pages,
      todayStr, acc, headerWpx, headerHpx
    );
    doc.addImage(hc.toDataURL('image/png'), 'PNG', MARGIN, MARGIN, usableW, HEADER_H);

    var fc = drawPdfFooterCanvas(
      'Doomuenjing · ระบบจัดการสต็อก', 'รวม ' + items.length + ' รายการ', pageIdx + 1,
      footerWpx, footerHpx
    );
    doc.addImage(fc.toDataURL('image/png'), 'PNG', MARGIN, PAGE_H - MARGIN - FOOTER_H, usableW, FOOTER_H);
  }

  for (var i = 0; i < items.length; i++) {
    var pageIdx = Math.floor(i / PER_PAGE);
    var posInPage = i % PER_PAGE;
    if (posInPage === 0) {
      if (i > 0) doc.addPage();
      drawPageChrome(pageIdx);
    }
    var col = posInPage % COLS, row = Math.floor(posInPage / COLS);
    var x = MARGIN + col * (cellW + GAP);
    var y = gridTop + row * (cellH + GAP);

    var p = items[i];
    var imgForCard = imgMap[p.sku] || null;
    var dataUrl;
    try {
      var canvas = drawSupplierPdfCard(p, imgForCard, acc, cardWpx, cardHpx);
      dataUrl = canvas.toDataURL('image/jpeg', 0.94);
      if (!dataUrl || dataUrl === 'data:,') throw new Error('tainted');
    } catch (e) {
      // canvas tainted (CORS) → วาดใหม่โดยไม่ใส่รูป (เหมือนพฤติกรรมเดิมของ ZIP)
      var c2 = drawSupplierPdfCard(p, null, acc, cardWpx, cardHpx);
      dataUrl = c2.toDataURL('image/jpeg', 0.94);
    }
    doc.addImage(dataUrl, 'JPEG', x, y, cellW, cellH);
    if (onProgress) onProgress('draw', i + 1, items.length);
  }

  if (items.length === 0) drawPageChrome(0); // เผื่อ group ว่าง (กันเคสขอบ)

  doc.save(safeName + '_แคตตาล็อกสินค้า.pdf');
}

// ── Android back-button handler ──────────────────────────────────────────────
// Global LIFO stack — each modal/step pushes a handler on open, pops on close.
// Single popstate listener fires the top handler (most recently opened thing).
(function(){
  if (window.__dmjBackStack) return; // already initialised
  window.__dmjBackStack = [];
  window.addEventListener('popstate', function() {
    var stack = window.__dmjBackStack;
    if (stack.length > 0) {
      stack[stack.length - 1](); // call top handler
      history.pushState({ _dmj: 1 }, ''); // re-push so next back is also caught
    }
  });
})();

// Hook: register a back handler for the lifetime of the component (or while onBack != null).
// Pass null to temporarily deregister (e.g. modal is closed but component stays mounted).
function useBackHandler(onBack) {
  var ref = React.useRef(onBack);
  React.useEffect(function(){ ref.current = onBack; }); // always keep ref fresh
  React.useEffect(function(){
    if (!onBack || !window.__dmjBackStack) return;
    var h = function(){ ref.current && ref.current(); };
    window.__dmjBackStack.push(h);
    history.pushState({ _dmj: 1 }, '');
    return function(){                              // cleanup: pop this handler
      var i = window.__dmjBackStack.lastIndexOf(h);
      if (i >= 0) window.__dmjBackStack.splice(i, 1);
    };
  }, [!!onBack]); // re-run only when active/inactive state changes
}
// Recharts ถูก defer โหลด (ไม่อยู่บน critical path ของ first paint) → bind แบบ resilient
// ไม่ destructure ตอน eval ตรง ๆ (จะได้ undefined ถ้า Recharts ยังไม่มา → white screen)
// ใช้ let + _bindRecharts() แล้ว gate การ render กราฟด้วย useRechartsReady() จนกว่าจะพร้อม
let ResponsiveContainer, AreaChart, Area, BarChart, Bar, LineChart, Line,
    XAxis, YAxis, CartesianGrid, Tooltip, Legend, PieChart, Pie, Cell;
function _bindRecharts() {
  const R = (typeof window !== 'undefined' && window.Recharts) || null;
  if (!R) return false;
  ({ ResponsiveContainer, AreaChart, Area, BarChart, Bar, LineChart, Line,
     XAxis, YAxis, CartesianGrid, Tooltip, Legend, PieChart, Pie, Cell } = R);
  return true;
}
_bindRecharts(); // bind ทันทีถ้า Recharts โหลดแล้ว (กรณี cache/โหลดเร็ว)

// hook: คืน true เมื่อ Recharts พร้อมใช้ — poll สั้น ๆ จนกว่าจะมา แล้ว re-render กราฟ
function useRechartsReady() {
  const [ready, setReady] = uS(() => !!(typeof window !== 'undefined' && window.Recharts));
  uE(() => {
    if (ready) return;
    const id = setInterval(() => {
      if (_bindRecharts()) { setReady(true); clearInterval(id); }
    }, 120);
    return () => clearInterval(id);
  }, [ready]);
  return ready;
}

// placeholder ระหว่างรอ Recharts (กัน layout กระโดด — สูงเท่ากราฟจริง)
function ChartLoading({ height }) {
  return React.createElement("div", {
    style: { width:"100%", height: height||220, display:"flex", alignItems:"center",
             justifyContent:"center", color:"var(--muted)", fontSize:13,
             background:"var(--g-50)", borderRadius:10 }
  }, "กำลังโหลดกราฟ…");
}

// ─────────────────────────────────────────────────────────────────────
// ONLINE STATUS HOOK — ติดตาม navigator.onLine แบบ reactive
// คืน true ถ้ามีเน็ต, false ถ้าออฟไลน์
// ─────────────────────────────────────────────────────────────────────
function useOnlineStatus() {
  const [online, setOnline] = uS(() => navigator.onLine);
  uE(() => {
    const on  = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online",  on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online",  on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

// ─────────────────────────────────────────────────────────────────────
// VISUAL CONFIRM MODAL (replaces native confirm() — readable without Thai)
// ─────────────────────────────────────────────────────────────────────
function ConfirmModal({ open, type="warn", emoji, title, detail, confirmLabel="ยืนยัน", cancelLabel="ยกเลิก", onConfirm, onCancel }) {
  useBackHandler(open ? onCancel : null); // Android back = ยกเลิก
  // ⚠️ กันดับเบิลแท็บบนมือถือ — ปุ่ม ✅ ที่ถูกแตะซ้ำเร็ว ๆ (ghost-tap) ยิง onConfirm 2 ครั้งใน
  //    tick เดียว · handler ปลายทาง (doShip/doShipAll/ลบ order) อ่าน state จาก closure แล้ว
  //    setState(null) แบบ async — การกดครั้งที่ 2 จึงเห็นค่าเดิมทั้งคู่ → ส่ง/ลบ "สองเด้ง"
  //    (เจอจริง ส.ค. 2026: กดส่งของครั้งเดียวได้ TF ซ้ำ + สต็อกถูกหักซ้ำ · transferStock ทีละใบ
  //     ยังไม่มี tid กันซ้ำฝั่ง GAS จึงต้องกันที่ต้นทางนี้)
  // ⚠️ ต้องเป็น ref ไม่ใช่ state — state อัปเดต async การกดครั้งที่ 2 ใน tick เดียวจะยังเห็น false
  //    ref อัปเดตทันที การกดครั้งที่ 2 จึงถูกตัดทิ้งได้จริง (state ไว้แค่ปิดปุ่มให้เห็นด้วยตา)
  const confirmedRef = React.useRef(false);
  const [busy, setBusy] = uS(false);
  uE(() => { if (open) { confirmedRef.current = false; setBusy(false); } }, [open]);
  if (!open) return null;
  const handleConfirm = () => {
    if (confirmedRef.current) return;   // ยิงมาแล้วในการเปิดครั้งนี้ — ตัดทิ้ง
    confirmedRef.current = true;
    setBusy(true);
    if (onConfirm) onConfirm();
  };
  const colors = {
    warn:    { bg:"#fff8e1", accent:"#a07417", btn:"#f59e0b", emoji:emoji || "⚠️" },
    danger:  { bg:"#ffebee", accent:"#c62828", btn:"#c62828", emoji:emoji || "🗑️" },
    success: { bg:"#e8f5e9", accent:"#1b5e20", btn:"#1b5e20", emoji:emoji || "✅" },
    ship:    { bg:"#e3f2fd", accent:"#0d47a1", btn:"#1565c0", emoji:emoji || "📦" },
  };
  const c = colors[type] || colors.warn;
  return (
    <div onClick={onCancel} style={{
      position:"fixed", inset:0, background:"rgba(0,0,0,.6)", zIndex:2000,
      display:"flex", alignItems:"center", justifyContent:"center", padding:16,
      backdropFilter:"blur(4px)",
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        background:"#fff", borderRadius:18, maxWidth:380, width:"100%",
        overflow:"hidden", boxShadow:"0 20px 60px rgba(0,0,0,.3)",
      }}>
        {/* Big emoji header */}
        <div style={{
          background:c.bg, padding:"24px 20px 18px", textAlign:"center",
          borderBottom:`3px solid ${c.accent}33`,
        }}>
          <div style={{fontSize:56, lineHeight:1, marginBottom:6}}>{c.emoji}</div>
          {title && <div style={{fontSize:16, fontWeight:700, color:c.accent}}>{title}</div>}
        </div>
        {/* Detail (numbers/SKU prominent) */}
        {detail && (
          <div style={{padding:"18px 20px", textAlign:"center", fontSize:14,
                       color:"var(--g-800)", lineHeight:1.5, whiteSpace:"pre-line"}}>
            {detail}
          </div>
        )}
        {/* Buttons — large, full-width */}
        <div style={{display:"flex", gap:8, padding:"0 16px 16px"}}>
          <button onClick={onCancel} disabled={busy} style={{
            flex:1, padding:"16px", borderRadius:12, border:"none",
            background:"var(--g-100)", color:"var(--g-700)",
            fontSize:15, fontWeight:700, cursor:busy?"default":"pointer", fontFamily:"inherit",
            minHeight:56, opacity:busy?.5:1,
          }}>❌ {cancelLabel}</button>
          <button onClick={handleConfirm} disabled={busy} style={{
            flex:1, padding:"16px", borderRadius:12, border:"none",
            background:c.btn, color:"#fff",
            fontSize:15, fontWeight:700, cursor:busy?"default":"pointer", fontFamily:"inherit",
            minHeight:56, opacity:busy?.7:1,
          }}>✅ {confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// TOAST (replaces native alert() — emoji + color, auto-dismiss)
// ─────────────────────────────────────────────────────────────────────
function Toast({ toast, onClose }) {
  uE(() => {
    if (!toast) return;
    const t = setTimeout(onClose, toast.duration || 4000);
    return () => clearTimeout(t);
  }, [toast, onClose]);
  if (!toast) return null;
  const styles = {
    error:   { bg:"#ffebee", border:"#c62828", color:"#c62828", emoji:"❌" },
    warn:    { bg:"#fff8e1", border:"#f59e0b", color:"#a07417", emoji:"⚠️" },
    success: { bg:"#e8f5e9", border:"#1b5e20", color:"#1b5e20", emoji:"✅" },
    info:    { bg:"#e3f2fd", border:"#1565c0", color:"#0d47a1", emoji:"ℹ️" },
  };
  const s = styles[toast.type] || styles.info;
  return (
    <div onClick={onClose} style={{
      position:"fixed", top:20, left:"50%", transform:"translateX(-50%)",
      zIndex:3000, background:s.bg, border:`2px solid ${s.border}`,
      borderRadius:14, padding:"14px 20px", display:"flex", alignItems:"center",
      gap:12, minWidth:200, maxWidth:"calc(100vw - 32px)", cursor:"pointer",
      boxShadow:"0 8px 24px rgba(0,0,0,.18)", animation:"toastIn .25s ease",
    }}>
      <span style={{fontSize:28, lineHeight:1}}>{toast.emoji || s.emoji}</span>
      <span style={{fontSize:15, fontWeight:700, color:s.color, lineHeight:1.3}}>
        {toast.message}
      </span>
      <style>{`@keyframes toastIn { from {opacity:0; transform:translate(-50%, -12px)} to {opacity:1; transform:translate(-50%, 0)} }`}</style>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Pagination — ปุ่ม ← หน้า X/Y → สำหรับ list ยาว
// ─────────────────────────────────────────────────────────────────────
function Pagination({ page, total, pageSize, onChange, listRef }) {
  const totalPages = Math.ceil(total / pageSize);
  if (totalPages <= 1) return null;
  const go = p => {
    onChange(p);
    if (listRef && listRef.current) listRef.current.scrollIntoView({ block: 'start', behavior: 'instant' });
  };
  return (
    <div style={{display:'flex',gap:8,justifyContent:'center',alignItems:'center',padding:'16px 0'}}>
      <button onClick={()=>go(page-1)} disabled={page<=1}
              style={{minHeight:44,padding:'0 16px',borderRadius:8,border:'1px solid #ddd',
                      background:page<=1?'#f5f5f5':'#fff',cursor:page<=1?'default':'pointer',
                      fontFamily:'inherit',fontSize:14}}>←</button>
      <span style={{padding:'0 8px',fontSize:14,color:'#666'}}>หน้า {page} / {totalPages}</span>
      <button onClick={()=>go(page+1)} disabled={page>=totalPages}
              style={{minHeight:44,padding:'0 16px',borderRadius:8,border:'1px solid #ddd',
                      background:page>=totalPages?'#f5f5f5':'#fff',cursor:page>=totalPages?'default':'pointer',
                      fontFamily:'inherit',fontSize:14}}>→</button>
    </div>
  );
}

// Hook for using toast — returns [toast, showToast, hideToast]
function useToast() {
  const [toast, setToast] = uS(null);
  const showToast = uC((type, message, emoji, duration) => {
    setToast({ type, message, emoji, duration });
  }, []);
  const hideToast = uC(() => setToast(null), []);
  return [toast, showToast, hideToast];
}

// ─────────────────────────────────────────────────────────────────────
// SKELETON — shimmer placeholder card for loading states
// ─────────────────────────────────────────────────────────────────────
function SkeletonCard() {
  return (
    <div style={{background:"#fff",border:"1.5px solid var(--bdr)",borderRadius:12,padding:12,
                 display:"flex",flexDirection:"column",gap:10}}>
      <div className="skel" style={{width:"100%",aspectRatio:"4/3",borderRadius:10}}/>
      <div style={{display:"flex",flexDirection:"column",gap:5}}>
        <div className="skel" style={{height:10,width:"40%"}}/>
        <div className="skel" style={{height:13,width:"80%"}}/>
        <div className="skel" style={{height:11,width:"55%"}}/>
      </div>
      <div style={{display:"flex",gap:6}}>
        <div className="skel" style={{flex:1,height:40,borderRadius:8}}/>
        <div className="skel" style={{flex:1,height:40,borderRadius:8}}/>
      </div>
      <div className="skel" style={{height:48,borderRadius:9}}/>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Analytics helpers (shared by Overview deep-dive cards)
// ─────────────────────────────────────────────────────────────────────

// % change badge with arrow — green up / red down / grey new
function DeltaBadge({ pct, isNew }) {
  if (isNew) {
    return <span style={{display:"inline-flex",alignItems:"center",gap:3,fontSize:11,fontWeight:700,
                          padding:"2px 7px",borderRadius:20,background:"#eef4ff",color:"#2563eb"}}>ใหม่</span>;
  }
  if (pct == null) return <span style={{fontSize:11,color:"var(--light)"}}>—</span>;
  const up = pct >= 0;
  const c  = up ? "#1f7f44" : "#c0392b";
  const bg = up ? "#eaf6ee" : "#fcecec";
  const arrow = up ? "▲" : "▼";
  const shown = Math.abs(pct) >= 10 ? Math.round(Math.abs(pct)*100) : (Math.abs(pct)*100).toFixed(0);
  return (
    <span style={{display:"inline-flex",alignItems:"center",gap:3,fontSize:11,fontWeight:700,
                  padding:"2px 7px",borderRadius:20,background:bg,color:c}}>
      {arrow} {shown}%
    </span>
  );
}

// Compact product row used by mover / velocity / dead-stock lists
function MiniRow({ p, onClick, allCats, primary, secondary, right }) {
  return (
    <button onClick={onClick}
      style={{display:"flex",alignItems:"center",gap:10,width:"100%",padding:"12px 12px",
              minHeight:52,
              background:"transparent",border:"none",borderBottom:"1px solid var(--bdr)",
              cursor:"pointer",textAlign:"left",fontFamily:"inherit"}}
      onMouseEnter={e=>e.currentTarget.style.background="#fafcf7"}
      onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
      {p.imageUrl
        ? <div style={{width:34,height:34,borderRadius:6,flexShrink:0,backgroundImage:`url("${p.imageUrl}")`,
                       backgroundSize:"contain",backgroundPosition:"center",backgroundRepeat:"no-repeat",
                       backgroundColor:"#fff",border:"1px solid var(--bdr)"}}/>
        : <div style={{width:34,height:34,borderRadius:6,flexShrink:0,
                       background:catColor(p.cat,allCats)+"22",border:`1px solid ${catColor(p.cat,allCats)}55`}}/>}
      <div style={{flex:1,minWidth:0}}>
        <div style={{fontSize:11.5,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.name}</div>
        <div style={{fontSize:10,color:"var(--muted)",marginTop:1}}>{secondary}</div>
      </div>
      <div style={{flexShrink:0,textAlign:"right",display:"flex",flexDirection:"column",alignItems:"flex-end",gap:2}}>
        {right}
        {primary != null && <div style={{fontSize:10,color:"var(--light)"}}>{primary}</div>}
      </div>
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────
// EXPORT PROGRESS OVERLAY — ใช้กับ exportTop10Images
// ─────────────────────────────────────────────────────────────────────
function ExportProgressOverlay({ current, total, done }) {
  const pct = total > 0 ? current / total : 0;
  const filledPetals = done ? 8 : Math.min(8, Math.floor(pct * 8));
  const angles = [0, 45, 90, 135, 180, 225, 270, 315];
  return (
    <div style={{
      position:'fixed', inset:0, zIndex:9999,
      background:'rgba(0,0,0,0.55)', backdropFilter:'blur(3px)',
      display:'flex', alignItems:'center', justifyContent:'center',
    }}>
      <div style={{
        background:'#fff', borderRadius:24, padding:'32px 40px',
        textAlign:'center', minWidth:240, maxWidth:300,
        boxShadow:'0 20px 60px rgba(0,0,0,0.3)',
      }}>
        {/* SVG ดอกไม้เส้นสีเขียว */}
        <svg width={110} height={130} viewBox="-55 -55 110 130"
             style={{display:'block', margin:'0 auto'}}>
          {/* ก้านดอก */}
          <line x1={0} y1={12} x2={0} y2={65}
            stroke='#16a34a' strokeWidth={2.5} strokeLinecap='round'/>
          {/* ใบซ้าย */}
          <ellipse cx={-9} cy={42} rx={9} ry={4}
            transform='rotate(-35,-9,42)'
            fill='#bbf7d0' stroke='#16a34a' strokeWidth={1}/>
          {/* ใบขวา */}
          <ellipse cx={9} cy={30} rx={9} ry={4}
            transform='rotate(35,9,30)'
            fill='#bbf7d0' stroke='#16a34a' strokeWidth={1}/>
          {/* กลีบดอก 8 กลีบ */}
          {angles.map((a, i) => (
            <g key={i} transform={`rotate(${a})`}>
              <ellipse cx={0} cy={-24} rx={8} ry={14}
                fill={i < filledPetals ? '#16a34a' : '#d1fae5'}
                stroke='#16a34a' strokeWidth={1.2}
                opacity={i < filledPetals ? 1 : 0.45}/>
            </g>
          ))}
          {/* วงกลมกลาง */}
          <circle r={11}
            fill={done ? '#16a34a' : '#fff'}
            stroke='#16a34a' strokeWidth={2}/>
          {done && (
            <text textAnchor='middle' y={5}
              fill='#fff' fontSize={13} fontWeight='bold'>✓</text>
          )}
        </svg>

        {done ? (
          <div style={{fontSize:20, fontWeight:800, color:'#16a34a', marginTop:10}}>
            สำเร็จ! ✓
          </div>
        ) : (
          <>
            <div style={{marginTop:12, fontSize:32, fontWeight:800,
                         color:'#111827', lineHeight:1.1}}>
              {current}
              <span style={{fontSize:16, fontWeight:400, color:'#9ca3af'}}> / {total}</span>
            </div>
            <div style={{fontSize:12, color:'#6b7280', marginTop:4}}>
              กำลัง Export รูปหมวด...
            </div>
          </>
        )}

        {/* Progress bar */}
        <div style={{marginTop:16, height:6, borderRadius:99,
                     background:'#d1fae5', overflow:'hidden'}}>
          <div style={{
            height:'100%', borderRadius:99,
            background:'linear-gradient(90deg,#15803d,#22c55e)',
            width:`${done ? 100 : Math.round(pct * 100)}%`,
            transition:'width 0.35s ease',
          }}/>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// OVERVIEW
// ─────────────────────────────────────────────────────────────────────
// ── เทียบปีต่อปี (YoY): จัด monthlyByCat เป็นแถว 12 เดือน คอลัมน์ละปี ──
// คืน { years: ["2025","2026"], rows: [{label:"ม.ค.", month:"01", y2025: rev, q2025: qty, ...}] }
// pure function — มี copy ใน tests/helpers.js สำหรับ unit test
const THAI_MONTHS_ABBR = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];
function buildYoYSeries(monthLabels, monthlyByCat) {
  const years = [...new Set((monthLabels || [])
    .map(m => String(m).split("/")[1])
    .filter(y => y && /^\d{4}$/.test(y)))].sort();
  const rows = [];
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, "0");
    const row = { label: THAI_MONTHS_ABBR[m - 1], month: mm };
    years.forEach(y => {
      const cats = (monthlyByCat || {})[mm + "/" + y];
      if (cats) {
        let rev = 0, qty = 0;
        Object.keys(cats).forEach(c => { if (c === "ไม่มีรหัสสินค้า") return; rev += cats[c].sales || 0; qty += cats[c].qty || 0; });
        row["y" + y] = rev;
        row["q" + y] = qty;
      }
    });
    rows.push(row);
  }
  return { years, rows };
}

// ── ปุ่มกรองแบบ pill สำหรับ OverviewView ──────────────────────────────
// ประกาศนอก OverviewView โดยตั้งใจ: ถ้าประกาศข้างในจะกลายเป็น component ตัวใหม่
// ทุกครั้งที่ re-render → React unmount/remount ทั้งแถบ
// ── ปุ่ม/แถวเป็น "wrap ตกบรรทัด" ไม่ใช้ horizontal-scroll แล้ว (เดิมเคยลอง sticky bar
//    + เลื่อนแนวนอน แต่ใช้ยากทั้งมือถือแนวตั้ง/แนวนอน/iPad — จอสั้นลง (แนวนอน) หรือ
//    จอกว้างขึ้น (iPad) ทำให้ตำแหน่ง/ขนาดของ sticky bar เพี้ยน แถมเลื่อนแนวนอนโดย
//    ไม่มี indicator ก็มองไม่เห็นว่ามีตัวเลือกอีก โดยเฉพาะผู้ใช้ที่ไม่ถนัดเทคโนโลยี
//    → เปลี่ยนเป็น "เห็นทุกปุ่มพร้อมกัน ตกบรรทัดเอง" ใช้ได้เหมือนกันทุกขนาดจอ/orientation) ──
function OvPill({ on, onClick, children, tone, ...rest }) {
  return (
    <button type="button" onClick={onClick}
      className={`ov-pill${on ? " on" : ""}${tone ? " " + tone : ""}`} {...rest}>
      {children}
    </button>
  );
}
function OvPillRow({ icon, label, hint, children }) {
  return (
    <div className="ov-pillrow">
      <span className="ov-pillrow-label">{icon} {label}</span>
      <div className="ov-pillrow-wrap">{children}</div>
      {hint && <span className="ov-pillrow-hint">{hint}</span>}
    </div>
  );
}

// เลื่อนไปยังหัวข้อที่กด — เผื่อความสูงของ topnav ไว้ ไม่งั้นหัวข้อโดนบัง
function ovJumpTo(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const nav = document.querySelector('.topnav');
  const navH = nav ? nav.getBoundingClientRect().height : 0;
  const y = window.scrollY + el.getBoundingClientRect().top - navH - 10;
  window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
}

const OV_QUARTERS = [
  { n: 1, label: "ไตรมาส 1", sub: "ม.ค.-มี.ค.", months: [1,2,3] },
  { n: 2, label: "ไตรมาส 2", sub: "เม.ย.-มิ.ย.", months: [4,5,6] },
  { n: 3, label: "ไตรมาส 3", sub: "ก.ค.-ก.ย.", months: [7,8,9] },
  { n: 4, label: "ไตรมาส 4", sub: "ต.ค.-ธ.ค.", months: [10,11,12] },
];
const OV_MONTH_ABBR = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];

// ═══════════════════════════════════════════════════════════════════════
// ของเข้าใหม่ → บันทึก PDF แยกตามรหัสซัพพลายเออร์ + วันที่ (เจ้าของสั่ง ส.ค. 2026)
// ───────────────────────────────────────────────────────────────────────
// เจ้าของเลือกได้ว่าจะพิมพ์ของเข้าวันไหนบ้าง (ติ๊กถูก) → 1 หน้า = 1 ซัพพลายเออร์ ต่อ 1 วัน
// ⚠️ พิมพ์ผ่าน `.intake-print-area` (display:none บนจอ → block ตอน print) + portal ไป
//    document.body แล้วซ่อน #root ด้วย body.intake-printing ตอนพิมพ์ (ดู runIntakePrint)
//    — เพิ่ม CSS ใน HTML ต้อง bump CACHE_NAME (บทเรียนข้อ 15)
// ⚠️ พิมพ์ผ่าน window.print() + document.title (ไม่ rasterize DOM) — หลักเดียวกับ
//    runQuoteDocPrint: เลย์เอาต์ A4 อยู่ใน @media print เท่านั้น จับภาพจากจอได้คนละหน้าตา
// ═══════════════════════════════════════════════════════════════════════

const INTAKE_PDF_PER_PAGE = 9;   // การ์ด 3×3 ต่อแผ่น (ตรงกับดีไซน์ต้นแบบที่เจ้าของส่งมา)

// ISO yyyy-MM-dd → "16 สิงหาคม 2569" (ปี พ.ศ.)
// ⚠️ แยกเลข y/m/d เองแทน new Date("yyyy-MM-dd") ที่ถูกตีเป็น UTC → เลื่อนวัน (บทเรียนข้อ 11)
function intakeDateLong(iso) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(iso == null ? "" : iso).trim());
  if (!m) return String(iso == null ? "" : iso);
  const mon = ["มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน","กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม"];
  return `${parseInt(m[3])} ${mon[parseInt(m[2]) - 1] || ""} ${parseInt(m[1]) + 543}`;
}

// คำนวณกริดการ์ดแผ่นแปะให้ "เต็มหน้า A4 + ประหยัดกระดาษที่สุด" อัตโนมัติ
// จากความกว้างเป้าหมายต่อการ์ด (targetWmm) + สัดส่วนแนวนอน (aspect กว้าง:สูง)
//   cols = จำนวนคอลัมน์มากสุดที่การ์ดยังกว้าง ≥ เป้าหมาย · rows = แถวมากสุดที่สูงพอ
// คืน {cols, rows, perPage} · การ์ดจริงยืด 1fr เต็มหน้า (ขอบ marginMm)
// ค่า default: การ์ดกว้าง ~48mm (เล็กลงจากเดิม 2 คอลัมน์ ~5ซม.) → บน A4 ได้ 4 คอลัมน์
function intakeCardGrid(opt) {
  const o = opt || {};
  const m = o.marginMm == null ? 6 : o.marginMm;
  const targetW = o.targetWmm || 60;      // มม./การ์ด (กว้างเป้าหมาย) → บน A4 ได้ 3 คอลัมน์
  const aspect = o.aspect || 1.15;        // กว้าง:สูง (>1 = แนวนอน)
  const usableW = 210 - 2 * m, usableH = 297 - 2 * m;
  const cols = Math.max(1, Math.floor(usableW / targetW));
  const cardH = (usableW / cols) / aspect;
  const rows = Math.max(1, Math.floor(usableH / cardH));
  return { cols, rows, perPage: cols * rows };
}

// รายวันที่มีของเข้า (สำหรับติ๊กเลือกในโมดัล) — ใหม่สุดก่อน · sinceStr ตัดวันเก่ากว่าทิ้ง ('' = ไม่ตัด)
function intakeDateOptions(purchases, sinceStr) {
  const byDate = new Map();
  for (const pu of (purchases || [])) {
    const d = pu && pu.date;
    if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;   // เฉพาะ ISO ที่ sort เทียบ string ได้
    if (sinceStr && d < sinceStr) continue;
    if (!pu.sku) continue;
    const g = byDate.get(d) || { date: d, sups: new Set(), skus: new Set(), totQty: 0 };
    g.sups.add((pu.supplier || "").trim() || "—");
    g.skus.add(pu.sku);
    g.totQty += pu.qty || 0;
    byDate.set(d, g);
  }
  return [...byDate.values()]
    .map(g => ({ date: g.date, nSup: g.sups.size, nSku: g.skus.size, totQty: g.totQty }))
    .sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
}

// สร้างกลุ่มหน้า — 1 กลุ่ม = 1 ซัพพลายเออร์ ต่อ 1 วัน · รวมจำนวนต่อ SKU (สั่งซ้ำวันเดียวกันบวกกัน)
// selectedDates = array/Set ของ "yyyy-MM-dd" ที่ผู้ใช้ติ๊ก · เรียงวันใหม่สุดก่อน แล้ว supplier a→z
function buildIntakePages(purchases, selectedDates) {
  const sel = selectedDates instanceof Set ? selectedDates : new Set(selectedDates || []);
  if (!sel.size) return [];
  const byDate = new Map();                              // date → supplier → sku → item
  for (const pu of (purchases || [])) {
    const d = pu && pu.date;
    if (!d || !sel.has(d)) continue;
    const sku = (pu.sku || "").trim();
    if (!sku) continue;
    const sup = (pu.supplier || "").trim() || "ไม่ระบุซัพพลายเออร์";
    if (!byDate.has(d)) byDate.set(d, new Map());
    const bySup = byDate.get(d);
    if (!bySup.has(sup)) bySup.set(sup, new Map());
    const bySku = bySup.get(sup);
    const g = bySku.get(sku) || { sku, name: pu.name || "", qty: 0, pos: new Set() };
    g.qty += pu.qty || 0;
    if (pu.name && !g.name) g.name = pu.name;
    if (pu.poNum) g.pos.add(pu.poNum);
    bySku.set(sku, g);
  }
  const pages = [];
  const dates = [...byDate.keys()].sort((a, b) => a < b ? 1 : a > b ? -1 : 0);   // ใหม่สุดก่อน
  for (const d of dates) {
    const bySup = byDate.get(d);
    const sups = [...bySup.keys()].sort((a, b) => a.localeCompare(b));
    for (const sup of sups) {
      const items = [...bySup.get(sup).values()]
        .map(g => ({ sku: g.sku, name: g.name, qty: g.qty, pos: [...g.pos] }))
        .sort((a, b) => a.sku.localeCompare(b.sku, undefined, { numeric: true }));
      pages.push({
        date: d, supplier: sup, items,
        nSku: items.length,
        totQty: items.reduce((s, it) => s + it.qty, 0),
        pos: [...new Set(items.flatMap(it => it.pos))],
      });
    }
  }
  return pages;
}

// สั่งพิมพ์เอกสารของเข้าใหม่ (A4) — ซ่อน #root ด้วย body.intake-printing แล้วปล่อยให้
// .intake-print-area (portal ไป body) โผล่แทน · คืน document.title เดิมตอน afterprint
function runIntakePrint(fileName) {
  const prevTitle = document.title;
  if (fileName) document.title = fileName;
  // ตั้ง class ทั้ง <html> และ <body> — CSS ปลด overflow-x:hidden/max-width:100vw ตอนพิมพ์
  // (ไม่งั้น iOS ตัดขอบเอกสาร 210mm ที่ความกว้างจอ — เหลือ 2 จาก 3 คอลัมน์)
  document.documentElement.classList.add("intake-printing");
  document.body.classList.add("intake-printing");
  try { if (typeof setPosPrintPageSize === "function") setPosPrintPageSize("a4"); } catch (e) {}
  const onAfter = () => {
    document.title = prevTitle;
    document.documentElement.classList.remove("intake-printing");
    document.body.classList.remove("intake-printing");
    window.removeEventListener("afterprint", onAfter);
  };
  window.addEventListener("afterprint", onAfter);   // ผูกก่อน print() (บทเรียน runQuoteDocPrint)
  window.print();
}

// การ์ดสินค้า 1 ใบในเอกสาร PDF — รูป/ราคา/สีดึงจาก catalog ตาม SKU (ตามกติกา UI: มีรูปเสมอ)
// labelMode = โหมด "แผ่นแปะสินค้า" ในพิมพ์ label: เส้นประตัด · ไม่มีป้าย NEW · รูปใหญ่ · มีรหัสซัพพลายเออร์ในการ์ด
// (โหมดปกติ = เอกสารของเข้าใหม่ในหน้าภาพรวม — ไม่แตะ)
function IntakePdfCard({ item, index, prod, qr, labelMode, supplier }) {
  const img = prod && prod.imageUrl;
  const price = prod && prod.price;
  const color = prod && prod.color;
  const qrBox = (
    <div style={{width:"15mm",height:"15mm",flexShrink:0}}>
      {qr
        ? <img src={qr} alt={item.sku} style={{width:"100%",height:"100%",objectFit:"contain"}}/>
        : <div style={{width:"100%",height:"100%",background:"#f0f0f0",display:"flex",alignItems:"center",justifyContent:"center",fontSize:8,color:"#aaa"}}>QR</div>}
    </div>
  );

  // ── โหมดแผ่นแปะ: การ์ดแนวนอน · รูปเด่นสุด (ซ้าย ~58%) · เส้นประรอบการ์ด ไม่มีมุมโค้ง
  //    (การ์ดชิดกัน gap 0 → เส้นประของการ์ดที่ติดกันกลายเป็นเส้นตัดร่วม) · SKU ตัวใหญ่เห็นชัด
  //    รูป objectFit:contain (fit — เห็นสินค้าเต็มใบ ไม่ถูกครอป/เกินกล่อง)
  if (labelMode) {
    return (
      <div style={{border:"1px dashed #888",background:"#fff",display:"flex",flexDirection:"row",height:"100%",overflow:"hidden",breakInside:"avoid",pageBreakInside:"avoid"}}>
        {/* รูปซ้าย — เด่นสุดในการ์ด */}
        <div style={{position:"relative",width:"54%",flexShrink:0,background:"#f5f7f4",display:"flex",alignItems:"center",justifyContent:"center",padding:"1.5mm",overflow:"hidden"}}>
          <div style={{position:"absolute",top:3,left:3,background:"#1f7a34",color:"#fff",fontSize:"7pt",fontWeight:800,borderRadius:4,padding:"1px 5px"}}>{String(index).padStart(2,"0")}</div>
          {img
            ? <img src={img} alt="" style={{maxWidth:"100%",maxHeight:"100%",objectFit:"contain"}}/>
            : <div style={{fontSize:28,color:"#b7c7bd"}}>📦</div>}
        </div>
        {/* รายละเอียดขวา — ข้อมูลด้านบน · QR อยู่ตรงกลาง + SKU ใต้ QR */}
        <div style={{flex:1,minWidth:0,padding:"2.5mm 3mm",display:"flex",flexDirection:"column"}}>
          <div style={{fontSize:"8pt",fontWeight:700,color:"#111",lineHeight:1.15,overflow:"hidden",display:"-webkit-box",WebkitLineClamp:2,WebkitBoxOrient:"vertical"}}>{item.name || item.sku}</div>
          {color && color.name ? (
            <div style={{display:"flex",alignItems:"center",gap:4,fontSize:"7pt",color:"#555",marginTop:1}}>
              <span style={{width:8,height:8,borderRadius:"50%",background:color.hex||"#ccc",border:"1px solid rgba(0,0,0,.15)",flexShrink:0}}/>{color.name}
            </div>
          ) : null}
          <div style={{borderTop:"1px dashed #cbd5cf",margin:"1.5mm 0"}}/>
          <div style={{fontSize:"8pt",marginBottom:"1mm",display:"flex",justifyContent:"space-between",gap:5}}>
            <span style={{color:"#888"}}>ราคา</span><b style={{color:"#1f7a34"}}>{price ? "฿"+fmtN(price) : "—"}</b></div>
          <div style={{fontSize:"8pt",marginBottom:"1mm",display:"flex",justifyContent:"space-between",gap:5}}>
            <span style={{color:"#888"}}>รับ</span><b style={{color:"#111"}}>{fmtN(item.qty)} ชิ้น</b></div>
          {supplier ? (
            <div style={{fontSize:"8pt",marginBottom:"1mm",display:"flex",justifyContent:"space-between",gap:5}}>
              <span style={{color:"#888"}}>รหัสร้าน</span><b style={{fontFamily:"monospace",color:"#1f7a34"}}>{supplier}</b></div>
          ) : null}
          {color && color.name ? (
            <div style={{fontSize:"8pt",marginBottom:"1mm",display:"flex",justifyContent:"space-between",alignItems:"center",gap:5}}>
              <span style={{color:"#888"}}>สี</span>
              <span style={{display:"flex",alignItems:"center",gap:4,minWidth:0}}>
                <span style={{width:"3mm",height:"3mm",borderRadius:"50%",background:color.hex||"#ccc",border:"1px solid rgba(0,0,0,.2)",flexShrink:0}}/>
                <b style={{color:"#111",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{color.name}</b></span></div>
          ) : null}
          {/* QR ตรงกลาง + SKU ใต้ QR */}
          <div style={{marginTop:"auto",display:"flex",flexDirection:"column",alignItems:"center",gap:"0.8mm"}}>
            <div style={{width:"15mm",height:"15mm",flexShrink:0}}>
              {qr
                ? <img src={qr} alt={item.sku} style={{width:"100%",height:"100%",objectFit:"contain"}}/>
                : <div style={{width:"100%",height:"100%",background:"#f0f0f0",display:"flex",alignItems:"center",justifyContent:"center",fontSize:"6pt",color:"#aaa"}}>QR</div>}
            </div>
            <div style={{fontSize:"11pt",fontWeight:900,fontFamily:"monospace",color:"#111",lineHeight:1,textAlign:"center",wordBreak:"break-all"}}>{item.sku}</div>
          </div>
        </div>
      </div>
    );
  }

  // ── โหมดปกติ (หน้าภาพรวม/ของเข้าใหม่): การ์ดแนวตั้ง รูปบน — ไม่แตะ ──
  return (
    <div style={{border:"1px solid #d7e4dc",borderRadius:12,overflow:"hidden",background:"#fff",display:"flex",flexDirection:"column",breakInside:"avoid",pageBreakInside:"avoid"}}>
      <div style={{position:"relative",height:"34mm",background:"#f3f6f2",display:"flex",alignItems:"center",justifyContent:"center",overflow:"hidden"}}>
        <div style={{position:"absolute",top:6,left:6,background:"#1f7a34",color:"#fff",fontSize:11,fontWeight:800,borderRadius:6,padding:"2px 7px"}}>{String(index).padStart(2,"0")}</div>
        <div style={{position:"absolute",top:6,right:6,background:"#1f7a34",color:"#fff",fontSize:9,fontWeight:800,borderRadius:5,padding:"2px 6px",letterSpacing:".04em"}}>NEW</div>
        {img
          ? <img src={img} alt="" style={{maxWidth:"100%",maxHeight:"100%",objectFit:"contain"}}/>
          : <div style={{fontSize:30,color:"#b7c7bd"}}>📦</div>}
      </div>
      <div style={{padding:"7px 9px",display:"flex",flexDirection:"column",gap:2,flex:1}}>
        <div style={{fontFamily:"monospace",fontSize:12,fontWeight:800,color:"#111"}}>{item.sku}</div>
        <div style={{fontSize:11.5,color:"#333",lineHeight:1.25,overflow:"hidden",display:"-webkit-box",WebkitLineClamp:2,WebkitBoxOrient:"vertical"}}>{item.name || "—"}</div>
        {color && color.name ? (
          <div style={{display:"flex",alignItems:"center",gap:5,fontSize:10.5,color:"#555"}}>
            <span style={{width:10,height:10,borderRadius:"50%",background:color.hex||"#ccc",border:"1px solid rgba(0,0,0,.15)",flexShrink:0}}/>{color.name}
          </div>
        ) : null}
        <div style={{marginTop:"auto",display:"flex",alignItems:"flex-end",justifyContent:"space-between",gap:6,paddingTop:6,borderTop:"1px solid #eef2ee"}}>
          <div>
            <div style={{fontSize:9,color:"#888"}}>ราคา/หน่วย</div>
            <div style={{fontSize:13,fontWeight:800,color:"#1f7a34"}}>{price ? "฿"+fmtN(price) : "—"}</div>
          </div>
          <div style={{textAlign:"right"}}>
            <div style={{fontSize:9,color:"#888"}}>จำนวนรับ (ชิ้น)</div>
            <div style={{fontSize:16,fontWeight:900,color:"#111"}}>{fmtN(item.qty)}</div>
          </div>
          {qrBox}
        </div>
      </div>
    </div>
  );
}

// เอกสาร PDF ทั้งชุด — แตกแต่ละกลุ่ม (ซัพพลายเออร์/วัน) เป็นแผ่นละ INTAKE_PDF_PER_PAGE ใบ
// display:none บนจอ (คลาส .intake-print-area) → โผล่เฉพาะตอนพิมพ์ · portal ไป body จากตัวเรียก
// labelMode = โหมด "แผ่นแปะสินค้า" (พิมพ์ label): ไม่มีหัวเอกสาร/สรุป/PO · การ์ดเต็มหน้า + เส้นประตัด
//             + รหัสซัพพลายเออร์ย้ายเข้าไปในการ์ด · ใช้เฉพาะฝั่งพิมพ์ label — หน้าภาพรวมยังเป็นโหมดปกติ
function IntakePdfDoc({ pages, prodBySku, qrMap, labelMode }) {
  if (!pages || !pages.length) return null;
  const printedAt = new Date().toLocaleString("th-TH", { day:"numeric", month:"short", year:"numeric", hour:"2-digit", minute:"2-digit" });
  // แผ่นแปะ: คำนวณกริดอัตโนมัติให้เต็มหน้า+ประหยัดกระดาษ (เดิม fix 2×4) · โหมดปกติ 3×3 = 9
  const grid = intakeCardGrid();
  const perPage = labelMode ? grid.perPage : INTAKE_PDF_PER_PAGE;
  const sheets = [];
  pages.forEach(g => {
    const chunks = [];
    for (let i = 0; i < g.items.length; i += perPage) chunks.push(g.items.slice(i, i + perPage));
    if (!chunks.length) chunks.push([]);
    chunks.forEach((items, ci) => sheets.push({ g, items, page: ci + 1, total: chunks.length, startIdx: ci * perPage }));
  });
  return (
    <div className="intake-print-area">
      {sheets.map((s, si) => (
        <div key={si} className={labelMode ? "intake-print-page label" : "intake-print-page"}>
          {!labelMode && (
            <>
              {/* ── หัวเอกสาร (เฉพาะโหมดปกติ/หน้าภาพรวม) ── */}
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:12,borderBottom:"3px solid #1f7a34",paddingBottom:10,marginBottom:12}}>
                <div style={{display:"flex",gap:12,alignItems:"flex-start"}}>
                  <div style={{background:"#1f7a34",color:"#fff",borderRadius:8,padding:"7px 11px",textAlign:"center",lineHeight:1.05}}>
                    <div style={{fontSize:16,fontWeight:900}}>NEW</div>
                    <div style={{fontSize:8.5,fontWeight:700,letterSpacing:".1em"}}>ARRIVAL</div>
                  </div>
                  <div>
                    <div style={{fontSize:22,fontWeight:900,color:"#111"}}>สินค้าเพิ่งเข้าคลัง</div>
                    <div style={{fontSize:12,color:"#666",marginTop:2}}>ประจำวันที่ {intakeDateLong(s.g.date)}</div>
                  </div>
                </div>
                <div style={{border:"1px solid #cfe0d6",borderRadius:10,padding:"7px 12px",minWidth:"48mm",background:"#f6faf7"}}>
                  <div style={{fontSize:10,color:"#888"}}>รหัสซัพพลายเออร์</div>
                  <div style={{fontSize:15,fontWeight:900,color:"#1f7a34",fontFamily:"monospace"}}>{s.g.supplier}</div>
                  <div style={{fontSize:10,color:"#888",marginTop:5}}>วันที่เข้า</div>
                  <div style={{fontSize:12,fontWeight:700,color:"#333"}}>{intakeDateLong(s.g.date)}</div>
                </div>
              </div>
              {/* ── สรุปตัวเลข ── */}
              <div style={{display:"flex",gap:10,marginBottom:12}}>
                {[["รายการ (SKU)",fmtN(s.g.nSku)],["จำนวนรวม (ชิ้น)",fmtN(s.g.totQty)],["เลขที่ PO",s.g.pos.length?s.g.pos.join(", "):"—"]].map(([lbl,val],i)=>(
                  <div key={i} style={{flex:1,border:"1px solid #e2ebe5",borderRadius:10,padding:"8px 12px",background:"#fbfdfb",minWidth:0}}>
                    <div style={{fontSize:i===2?13:18,fontWeight:900,color:"#1f7a34",lineHeight:1.15,wordBreak:"break-word"}}>{val}</div>
                    <div style={{fontSize:10,color:"#888",marginTop:2}}>{lbl}</div>
                  </div>
                ))}
              </div>
            </>
          )}
          {/* ── ตารางการ์ดสินค้า — โหมดแผ่นแปะ: กริดคำนวณเอง แนวนอน เต็มหน้า เส้นประชิดกัน (gap 0) ── */}
          <div style={labelMode
            ? {display:"grid",gridTemplateColumns:`repeat(${grid.cols}, minmax(0,1fr))`,gridTemplateRows:`repeat(${grid.rows}, minmax(0,1fr))`,gap:0,flex:1}
            : {display:"grid",gridTemplateColumns:"repeat(3, minmax(0,1fr))",gap:10}}>
            {s.items.map((it, i) => (
              <IntakePdfCard key={it.sku} item={it} index={s.startIdx + i + 1} prod={prodBySku.get(it.sku)}
                             qr={qrMap && qrMap[it.sku]} labelMode={labelMode} supplier={s.g.supplier}/>
            ))}
          </div>
          {/* ── ท้ายเอกสาร (โหมดปกติเท่านั้น — แผ่นแปะเอาการ์ดเต็มหน้า) ── */}
          {!labelMode && (
            <div style={{marginTop:"auto",paddingTop:10,borderTop:"1px solid #e2ebe5",display:"flex",justifyContent:"space-between",fontSize:10,color:"#999"}}>
              <span>หมายเหตุ: ตรวจสอบคุณภาพสินค้า ก่อนจัดเก็บเข้าคลัง</span>
              <span>พิมพ์ {printedAt} · หน้า {s.page}/{s.total}</span>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// โมดัลติ๊กเลือกวันที่จะพิมพ์ + ปุ่มบันทึก PDF — โชว์ตัวอย่างจำนวนแผ่น/ซัพพลายเออร์แบบสด
// labelMode = เปิดจากพิมพ์ label → เอกสารเป็น "แผ่นแปะสินค้า" (เส้นประตัด/ไม่มีหัวเอกสาร/รหัสซัพในการ์ด)
function IntakePdfModal({ purchases, prodBySku, onClose, labelMode }) {
  const opts = uM(() => {
    const cut = new Date(); cut.setDate(cut.getDate() - 90);           // ให้เลือกได้ 90 วันล่าสุด
    return intakeDateOptions(purchases, cut.toISOString().slice(0, 10));
  }, [purchases]);
  const [sel, setSel] = uS(() => new Set(opts.length ? [opts[0].date] : []));  // ตั้งต้น: วันล่าสุด
  const pages = uM(() => buildIntakePages(purchases, sel), [purchases, sel]);
  const sheetCount = uM(() => pages.reduce((s, g) => s + Math.max(1, Math.ceil(g.nSku / INTAKE_PDF_PER_PAGE)), 0), [pages]);

  // QR รหัสสินค้าต่อ SKU (สแกนตอนรับของ) — ใช้ qrcodejs (window.QRCode) เหมือน LabelPrintView
  // ไม่มี lib → qrMap ว่าง → การ์ดโชว์กล่อง "QR" แทน (ไม่พัง)
  const [qrMap, setQrMap] = uS({});
  uE(() => {
    const QR = window.QRCode;
    if (!QR) return;
    const need = [];
    pages.forEach(g => g.items.forEach(it => { if (!qrMap[it.sku]) need.push(it.sku); }));
    if (!need.length) return;
    const t = setTimeout(() => {
      const wrap = document.createElement("div");
      wrap.style.cssText = "position:fixed;left:-9999px;top:-9999px;visibility:hidden;pointer-events:none";
      document.body.appendChild(wrap);
      const out = {};
      need.forEach(sku => {
        const el = document.createElement("div"); wrap.appendChild(el);
        try {
          new QR(el, { text: sku, width: 80, height: 80, colorDark: "#000000", colorLight: "#ffffff", correctLevel: QR.CorrectLevel.M });
          const c = el.querySelector("canvas");
          if (c) out[sku] = c.toDataURL("image/png");
        } catch (e) { /* ข้าม sku ที่สร้างไม่ได้ */ }
      });
      document.body.removeChild(wrap);
      if (Object.keys(out).length) setQrMap(prev => ({ ...prev, ...out }));
    }, 60);
    return () => clearTimeout(t);
  }, [pages]);
  const toggle = (d) => setSel(s => { const n = new Set(s); n.has(d) ? n.delete(d) : n.add(d); return n; });
  const doPrint = () => {
    if (!pages.length) return;
    const newest = [...sel].sort().reverse()[0] || "";
    runIntakePrint(`${labelMode ? "แผ่นแปะสินค้า" : "สินค้าเข้าใหม่"} _ ${newest}`);
  };
  return (
    <>
      <div className="no-print" onClick={onClose}
           style={{position:"fixed",inset:0,zIndex:9999,background:"rgba(0,0,0,0.55)",display:"flex",alignItems:"center",justifyContent:"center",padding:16}}>
        <div onClick={e=>e.stopPropagation()}
             style={{background:"var(--paper)",borderRadius:16,width:"100%",maxWidth:460,maxHeight:"92vh",display:"flex",flexDirection:"column",overflow:"hidden"}}>
          <div style={{padding:"16px 18px 12px",borderBottom:"1px solid var(--bdr)"}}>
            <div style={{fontSize:16,fontWeight:800,color:"var(--g-700)"}}>{labelMode ? "🖨️ พิมพ์แผ่นแปะสินค้า" : "🖨️ บันทึก PDF ของเข้าใหม่"}</div>
            <div style={{fontSize:12,color:"var(--muted)",marginTop:3}}>
              {labelMode
                ? <>ติ๊กเลือกวันที่จะพิมพ์ · การ์ดเต็มหน้า + <b>เส้นประสำหรับตัด</b> · แยกหน้าตามซัพพลายเออร์</>
                : <>ติ๊กเลือกวันที่จะพิมพ์ · แยกหน้า <b>ตามรหัสซัพพลายเออร์ + วันที่</b></>}
            </div>
          </div>
          {opts.length === 0 ? (
            <div style={{padding:24,textAlign:"center",color:"var(--muted)",fontSize:13}}>ไม่มีของเข้าใหม่ใน 90 วันล่าสุด</div>
          ) : (
            <>
              <div style={{display:"flex",gap:8,padding:"10px 18px 0"}}>
                <button className="btn ghost" style={{padding:"5px 11px",fontSize:12}}
                        onClick={()=>setSel(new Set(opts.map(o=>o.date)))}>เลือกทั้งหมด</button>
                <button className="btn ghost" style={{padding:"5px 11px",fontSize:12}}
                        onClick={()=>setSel(new Set())}>ล้าง</button>
              </div>
              <div style={{overflowY:"auto",padding:"10px 18px",display:"flex",flexDirection:"column",gap:8,flex:1}}>
                {opts.map(o => {
                  const on = sel.has(o.date);
                  return (
                    <label key={o.date}
                           style={{display:"flex",alignItems:"center",gap:11,padding:"10px 12px",borderRadius:11,cursor:"pointer",
                                   border:`1.5px solid ${on?"var(--g-500,#3a9d5d)":"var(--bdr)"}`,background:on?"var(--g-50,#f0f9f2)":"var(--paper)"}}>
                      <input type="checkbox" checked={on} onChange={()=>toggle(o.date)} style={{width:18,height:18,accentColor:"#1f7a34",flexShrink:0}}/>
                      <div style={{flex:1,minWidth:0}}>
                        <div style={{fontSize:13.5,fontWeight:700,color:"var(--text)"}}>{intakeDateLong(o.date)}</div>
                        <div style={{fontSize:11,color:"var(--muted)",marginTop:1}}>{fmtN(o.nSup)} ซัพพลายเออร์ · {fmtN(o.nSku)} SKU · {fmtN(o.totQty)} ชิ้น</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </>
          )}
          <div style={{padding:"12px 18px",borderTop:"1px solid var(--bdr)",display:"flex",gap:10,alignItems:"center"}}>
            <div style={{flex:1,fontSize:12,color:"var(--muted)"}}>
              {pages.length ? <>จะพิมพ์ <b style={{color:"var(--text)"}}>{fmtN(sheetCount)}</b> แผ่น · <b style={{color:"var(--text)"}}>{fmtN(pages.length)}</b> ซัพพลายเออร์</> : "ยังไม่ได้เลือกวัน"}
            </div>
            <button onClick={onClose} style={{padding:"11px 16px",borderRadius:10,border:"1px solid var(--bdr)",background:"var(--paper)",color:"var(--muted)",fontWeight:700,fontFamily:"inherit",cursor:"pointer"}}>ปิด</button>
            <button onClick={doPrint} disabled={!pages.length}
                    style={{padding:"11px 18px",borderRadius:10,border:"none",background:pages.length?"#1f7a34":"var(--bdr)",color:"#fff",fontWeight:800,fontFamily:"inherit",fontSize:14,cursor:pages.length?"pointer":"default"}}>🖨️ บันทึก PDF</button>
          </div>
        </div>
      </div>
      {ReactDOM.createPortal(<IntakePdfDoc pages={pages} prodBySku={prodBySku} qrMap={qrMap} labelMode={labelMode}/>, document.body)}
    </>
  );
}

function OverviewView({ data, range, setRange, role }) {
  const rechartsReady = useRechartsReady(); // gate กราฟจนกว่า Recharts (defer) จะพร้อม
  // ⚠️ default `monthlyByCat`/`dailyByCat` เป็น {} — snapshot ที่ถูก trimForStorage_ ตัด (โควตา
  // localStorage แน่นบนมือถือ) คง `monthLabels` ไว้แต่ตัดสองคีย์นี้ทิ้ง · ก้อน boot ก็ไม่มีทั้งคู่
  // ไม่มี default = `months.map(m => monthlyByCat[m])` โยน "undefined is not an object" → ErrorBoundary
  // จับ → แท็บภาพรวมกลายเป็นจอ error · {} ปลอดภัย: `{}[m]` = undefined → `|| {}` = {} (ตัวเลขเป็น 0
  // ชั่วคราวจนก้อนเต็มมาถึง — ตรงกับ pattern ที่ analytics ฝั่งโน้นใช้ `(data && data.monthlyByCat) || {}`)
  const { products, monthLabels, monthlyByCat = {}, totals, mtoGroups,
          dayLabels, dailyByCat = {} } = data;

  const months = monthLabels || [];
  const days   = (dayLabels && dayLabels.length > 0) ? dayLabels : [];
  const hasDailyData = days.length > 0;
  // อัตราแปลงราคาปลีก(ZORT)→ขายส่ง ที่ backend ใช้คูณมูลค่าสต๊อกมาแล้ว (Script Property)
  // ค้างไว้ 0.8 ถ้า payload เก่ายังไม่มีคีย์นี้ — ให้ป้ายบอก % ตรงกับตัวเลขที่โชว์เสมอ
  const whRatio = (totals && totals.wholesaleRatio) || 0.8;

  // เดือนที่จบแล้วเท่านั้น — ใช้กับทุกอย่างที่หา "ค่าเฉลี่ย/ความเร็วขาย" (ดู completeMonths)
  const completeMonthsList = uM(() => completeMonths(months), [months]);

  // ── new states for month picker + comparison ──────────────────────
  const [selMonth, setSelMonth] = uS(null);   // null = latest
  const [selCat, setSelCat] = uS("");          // "" = ทุกหมวด · เลือกหมวด → กรอง KPI/กราฟ/forecast/top สินค้า
  const mobile = useIsMobile();                // ซ่อนคอลัมน์รองบนมือถือให้พอดีจอ

  // ── แถบลัด: ปุ่มลอย (FAB) มุมล่างขวา เปิด modal ตัวกรอง+ไปที่หัวข้อ ──────────────
  // ตำแหน่ง fixed มุมล่างขวา + safe-area ไม่ขึ้นกับความสูง/กว้างจอ ใช้ได้เหมือนกันทั้ง
  // มือถือแนวตั้ง/แนวนอน/iPad · ตั้งใจโชว์ "ตลอดเวลา" ไม่ผูกกับ scroll position — เคยลอง
  // ให้โผล่เฉพาะตอนเลื่อนพ้นหัวข้อ (วัดจาก sentinel เทียบความสูง topnav) แล้วพัง: ปุ่ม
  // หายไปเฉยๆ ระหว่างใช้งาน + มือถือแนวตั้งบางเครื่องไม่โผล่เลย (แนวตั้ง/นอนทำให้ navH/
  // ความสูงหน้าเปลี่ยน จังหวะ resize/scroll คำนวณผิดจังหวะได้ง่าย) — โชว์ตลอดแม่นยำกว่า
  const [filterModalOpen, setFilterModalOpen] = uS(false);
  useBackHandler(filterModalOpen ? () => setFilterModalOpen(false) : null); // Android back = ปิด modal
  const [catOpen, setCatOpen] = uS(false); // แถวหมวด: ยุบเป็นปุ่มเดียวโดยดีฟอลต์ กันตัวหนังสือเยอะลายตา
  const [cmpSel,   setCmpSel]   = uS([]);     // explicit month selection for comparison
  const [showCmp,  setShowCmp]  = uS(false);

  // activeMonth: currently selected month (for "รายเดือน" mode)
  const activeMonth = selMonth || months[months.length - 1] || null;

  // ── ตัวกรองปี (สำหรับโหมด "ทั้งปี") — เลือกดูปีใดปีหนึ่ง เช่น 2025 / 2026 ──
  const [selYear, setSelYear] = uS(null); // null = ทุกปีรวมกัน (เฉพาะโหมด "ทั้งปี")
  const [selQuarter, setSelQuarter] = uS(null); // 1-4
  const availYears = uM(() => {
    const s = new Set();
    months.forEach(m => { const y = m.split("/")[1]; if (y) s.add(y); });
    return [...s].sort();
  }, [months]);
  const yearMonths = uM(() =>
    selYear ? months.filter(m => m.split("/")[1] === selYear) : months
  , [months, selYear]);

  // ── ปีที่ใช้แสดงตัวเลือก "เดือน"/"ไตรมาส" — ต่างจาก selYear ตรงที่ไม่มีค่า "ทุกปีรวม"
  //    ผู้ใช้อยากให้เดือนมีแค่ 12 ตัวเลือกพอ ไม่ใช่รวมทุกปีมากองกันเป็น 20-30 ปุ่ม
  //    → ถ้ายังไม่ได้เลือกปี ใช้ปีล่าสุดที่มีข้อมูลเป็นค่าเริ่มต้นไปก่อน ──────────────────
  const pickerYear = selYear || availYears[availYears.length - 1] || null;
  const pickerMonthSet = uM(() => new Set(
    months.filter(m => m.split("/")[1] === pickerYear).map(m => m.split("/")[0])
  ), [months, pickerYear]);
  // 12 เดือนเสมอ (ม.ค.-ธ.ค.) — เดือนที่ไม่มีข้อมูลยังโชว์อยู่แต่กดไม่ได้ (เทาไว้)
  const pickerMonths = uM(() => {
    if (!pickerYear) return [];
    return Array.from({length:12}, (_, i) => {
      const mm = String(i + 1).padStart(2, "0");
      const key = mm + "/" + pickerYear;
      return { key, mm: i + 1, label: OV_MONTH_ABBR[i], has: pickerMonthSet.has(mm) };
    });
  }, [pickerYear, pickerMonthSet]);
  const quarterMonths = uM(() => {
    if (!selQuarter) return [];
    const qs = OV_QUARTERS.find(q => q.n === selQuarter);
    return pickerMonths.filter(m => qs.months.includes(m.mm) && m.has).map(m => m.key);
  }, [selQuarter, pickerMonths]);

  const monthlySeries = uM(() => months.map(m => {
    const cats = monthlyByCat[m] || {};
    let qty = 0, rev = 0;
    for (const c of Object.keys(cats)) { if (c === "ไม่มีรหัสสินค้า") continue; if (selCat && c !== selCat) continue; qty += cats[c].qty; rev += cats[c].sales; }
    return { month: m, label: monthLabel(m), qty, rev };
  }), [months, monthlyByCat, selCat]);

  // ── เทียบปีต่อปี (YoY) — ธุรกิจนี้ยอดขายขึ้นกับเทศกาล การเทียบเดือนเดียวกันปีก่อน
  //    ตอบโจทย์วางแผนสั่งของล่วงหน้ามากกว่า MoM ──
  const yoy = uM(() => buildYoYSeries(months, monthlyByCat), [months, monthlyByCat]);
  const yoySummary = uM(() => {
    const ys = yoy.years;
    if (ys.length < 2) return null;
    const cur = ys[ys.length - 1], prev = ys[ys.length - 2];
    let lastIdx = -1;
    yoy.rows.forEach((r, i) => { if (r["y" + cur] != null) lastIdx = i; });
    if (lastIdx < 0) return null;
    const curRev  = yoy.rows[lastIdx]["y" + cur];
    const prevRev = yoy.rows[lastIdx]["y" + prev];
    const pct = (prevRev > 0 && curRev != null) ? ((curRev - prevRev) / prevRev * 100) : null;
    // เดือนหน้า ปีที่แล้วขายเท่าไร (ธ.ค. → ม.ค. ของปีปัจจุบัน)
    const nextIdx = (lastIdx + 1) % 12;
    const nextRefYear = lastIdx === 11 ? cur : prev;
    const nextPrevRev = yoy.rows[nextIdx] ? yoy.rows[nextIdx]["y" + nextRefYear] : null;
    return {
      cur, prev, monthTh: yoy.rows[lastIdx].label,
      curRev, prevRev, pct,
      nextMonthTh: yoy.rows[nextIdx] ? yoy.rows[nextIdx].label : null,
      nextPrevRev,
    };
  }, [yoy]);

  // Real daily series from uploaded dailySales
  const dailySeries = uM(() => {
    if (!hasDailyData) return [];
    return days.map(d => {
      const cats = (dailyByCat || {})[d] || {};
      let qty = 0, rev = 0;
      for (const c of Object.keys(cats)) { if (selCat && c !== selCat) continue; qty += cats[c].qty; rev += cats[c].sales; }
      // Format DD/MM/YYYY → DD/MM
      const parts = d.split("/");
      const label = parts.length >= 2 ? `${parts[0]}/${parts[1]}` : d;
      return { day: d, label, qty, rev };
    });
  }, [days, dailyByCat, hasDailyData, selCat]);

  // daily series filtered to selected month (for drill-down)
  const selMonthDailySeries = uM(() => {
    if (!hasDailyData || !activeMonth) return dailySeries;
    const [mo, yr] = activeMonth.split("/");
    if (!yr) return dailySeries;
    return dailySeries.filter(s => {
      const dp = s.day.split("/"); // DD/MM/YYYY
      return dp.length >= 3 && dp[1] === mo && dp[2] === yr;
    });
  }, [activeMonth, dailySeries, hasDailyData]);

  const filtered = uM(() => {
    if (range === 'day') return dailySeries;
    if (range === 'year') return selYear ? monthlySeries.filter(m => m.month.split("/")[1] === selYear) : monthlySeries;
    if (range === 'quarter') return monthlySeries.filter(m => quarterMonths.includes(m.month));
    if (range === 'month') return monthlySeries.filter(m => m.month === activeMonth);
    return monthlySeries;
  }, [monthlySeries, dailySeries, range, activeMonth, selYear, quarterMonths]);

  const sumRev = filtered.reduce((s,m) => s + m.rev, 0);
  const sumQty = filtered.reduce((s,m) => s + m.qty, 0);

  // ── MoM: เทียบ "เดือนที่กดเลือก" กับเดือนก่อนหน้าตามปฏิทิน ────────────────────
  // เดิมใช้ 2 เดือนท้ายสุดของข้อมูลเสมอ ไม่สนใจเดือนที่ผู้ใช้เลือก → กด มิ.ย. หรือ ก.ค.
  // ก็ได้เลขเดียวกัน · และเดือนท้ายสุดคือเดือนปัจจุบันที่เพิ่งเริ่ม → ออกมา −99.9% ทุกครั้ง
  // เดือนที่ยังไม่จบเทียบกับเดือนเต็มไม่ได้ จึงเทียบ "วันที่ 1–N ของเดือนนี้" กับ
  // "วันที่ 1–N ของเดือนก่อน" จากข้อมูลรายวัน (60 วันล่าสุด) แทน — ถ้าข้อมูลรายวัน
  // ไม่ครอบคลุมเดือนก่อนพอ จะไม่โชว์ delta เลย ดีกว่าโชว์เลขที่ต่ำกว่าจริง
  const momInfo = uM(() => {
    const none = { pct: null, note: null };
    if (!activeMonth) return none;
    const [amo, ayr] = activeMonth.split("/");
    if (!ayr) return none;
    const now = new Date();
    const curKey = `${String(now.getMonth()+1).padStart(2,'0')}/${now.getFullYear()}`;
    const isCurrent = activeMonth === curKey;
    // เดือนก่อนหน้าตามปฏิทินจริง (ไม่ใช่ "ตัวก่อนหน้าใน array" ซึ่งข้ามเดือนที่ยอด 0 ได้)
    const pd = new Date(Number(ayr), Number(amo) - 2, 1);
    const prevKey = `${String(pd.getMonth()+1).padStart(2,'0')}/${pd.getFullYear()}`;
    const curM  = monthlySeries.find(m => m.month === activeMonth);
    const prevM = monthlySeries.find(m => m.month === prevKey);

    if (!isCurrent) {
      if (!prevM || !(prevM.rev > 0)) return none;
      const cur = curM ? curM.rev : 0;
      return { pct: ((cur - prevM.rev) / prevM.rev * 100).toFixed(1), note: null };
    }

    // เดือนปัจจุบัน — เทียบช่วงวันเดียวกัน
    const dayN = now.getDate();
    const note = `ผ่านไป ${dayN} วัน`;
    // 1–2 วันแรกของเดือน กลุ่มตัวอย่างเล็กเกินไป ขายดีวันเดียวก็เด้งเป็น +300% ได้
    // → ไม่โชว์ delta เลย เหลือแค่ป้ายบอกว่าเดือนยังไม่จบ (ไม่แทนเลขหลอกด้วยเลขหลอก)
    if (dayN < 3) return { pct: null, note };
    if (!hasDailyData) return { pct: null, note };
    const [pmo, pyr] = prevKey.split("/");
    // ข้อมูลรายวันต้องครอบคลุมวันที่ 1 ของเดือนก่อน ไม่งั้นฐานเทียบจะขาดไปเงียบ ๆ
    if (!days.includes(`01/${pmo}/${pyr}`)) return { pct: null, note };
    // อ่านจาก dailyByCat ตรง ๆ ด้วยกติกาเดียวกับ monthlySeries (ตัด "ไม่มีรหัสสินค้า",
    // เคารพหมวดที่เลือก) — ใช้ dailySeries ไม่ได้เพราะไม่ได้ตัดหมวดนั้นออก จะเทียบคนละฐาน
    const sumTo = (mo, yr) => days.reduce((s, d) => {
      const p = d.split("/");                           // DD/MM/YYYY
      if (p.length < 3 || p[1] !== mo || p[2] !== yr || Number(p[0]) > dayN) return s;
      const cats = (dailyByCat || {})[d] || {};
      let rev = 0;
      for (const c of Object.keys(cats)) {
        if (c === "ไม่มีรหัสสินค้า") continue;
        if (selCat && c !== selCat) continue;
        rev += cats[c].sales;
      }
      return s + rev;
    }, 0);
    const prevPart = sumTo(pmo, pyr);
    if (!(prevPart > 0)) return { pct: null, note };
    const curPart = sumTo(amo, ayr);
    return {
      pct: ((curPart - prevPart) / prevPart * 100).toFixed(1),
      note: `1–${dayN} เทียบเดือนก่อนช่วงเดียวกัน`,
    };
  }, [activeMonth, monthlySeries, days, dailyByCat, hasDailyData, selCat]);
  const momDelta = momInfo.pct;

  // For daily delta: last day vs previous day
  const dailyDelta = uM(() => {
    if (range !== 'day' || dailySeries.length < 2) return null;
    const last = dailySeries[dailySeries.length-1].rev;
    const prev = dailySeries[dailySeries.length-2].rev;
    if (!prev) return null;
    return ((last - prev) / prev * 100).toFixed(1);
  }, [range, dailySeries]);

  const allCats = uM(() => {
    const s = new Set();
    products.forEach(p => p.cat && s.add(p.cat));
    return [...s].sort();
  }, [products]);

  // catShare: use daily data when in day mode
  const catShare = uM(() => {
    let accum = {};
    if (range === 'day' && hasDailyData) {
      for (const d of days) {
        const cats = (dailyByCat || {})[d] || {};
        for (const c of Object.keys(cats)) {
          if (!c || c === "ไม่มีรหัสสินค้า") continue;
          accum[c] = (accum[c] || 0) + cats[c].sales;
        }
      }
    } else {
      const targetMonths = range === 'year' ? yearMonths
        : range === 'quarter' ? quarterMonths
        : (activeMonth ? [activeMonth] : months.slice(-1));
      for (const m of targetMonths) {
        const cats = monthlyByCat[m] || {};
        for (const c of Object.keys(cats)) {
          if (!c || c === "ไม่มีรหัสสินค้า") continue;
          accum[c] = (accum[c] || 0) + cats[c].sales;
        }
      }
    }
    return Object.entries(accum)
      .map(([cat, rev]) => ({ cat, rev, color: catColor(cat, allCats) }))
      .sort((a,b) => b.rev - a.rev);
  }, [monthlyByCat, dailyByCat, range, months, yearMonths, quarterMonths, days, allCats, hasDailyData]);

  const topCats = catShare.slice(0, 6).map(c => c.cat);

  // สัดส่วนยอดขายทุกหมวด: วงกลมโชว์ Top 8 + รวมที่เหลือเป็น "อื่นๆ" (กันวงกลมรก) — รายการข้างโชว์ครบทุกหมวด
  const catTotalRev = uM(() => catShare.reduce((s, x) => s + x.rev, 0), [catShare]);
  const catPieData = uM(() => {
    const top = catShare.slice(0, 8);
    const rest = catShare.slice(8);
    const restRev = rest.reduce((s, x) => s + x.rev, 0);
    return restRev > 0 ? [...top, { cat: "อื่นๆ", rev: restRev, color: "#c9d6bf" }] : top;
  }, [catShare]);

  // Stacked chart: use daily or monthly series depending on mode
  const stackedSeries = uM(() => {
    // รายวัน mode — use full daily data
    if (range === 'day' && hasDailyData) {
      return days.map(d => {
        const parts = d.split("/");
        const label = parts.length >= 2 ? `${parts[0]}/${parts[1]}` : d;
        const row = { label };
        const cats = (dailyByCat || {})[d] || {};
        let other = 0;
        for (const c of Object.keys(cats)) {
          if (topCats.includes(c)) row[c] = Math.round(cats[c].sales);
          else other += cats[c].sales;
        }
        row["อื่นๆ"] = Math.round(other);
        return row;
      });
    }
    // รายเดือน drill-down — show daily within selected month if available
    if (range === 'month' && hasDailyData && selMonthDailySeries.length > 0) {
      return selMonthDailySeries.map(s => {
        const dp = s.day.split("/");
        const label = dp.length >= 2 ? `${dp[0]}/${dp[1]}` : s.day;
        const row = { label };
        const cats = (dailyByCat || {})[s.day] || {};
        let other = 0;
        for (const c of Object.keys(cats)) {
          if (topCats.includes(c)) row[c] = Math.round(cats[c].sales);
          else other += cats[c].sales;
        }
        row["อื่นๆ"] = Math.round(other);
        return row;
      });
    }
    // ทั้งปี / ไตรมาส / รายเดือน (no daily) — use monthly data
    const targetMonths = range === 'month' && activeMonth ? [activeMonth]
      : range === 'year' ? yearMonths
      : range === 'quarter' ? quarterMonths
      : months;
    return targetMonths.map(m => {
      const row = { label: monthLabel(m) };
      const cats = monthlyByCat[m] || {};
      let other = 0;
      for (const c of Object.keys(cats)) {
        if (topCats.includes(c)) row[c] = Math.round(cats[c].sales);
        else other += cats[c].sales;
      }
      row["อื่นๆ"] = Math.round(other);
      return row;
    });
  }, [months, yearMonths, quarterMonths, days, monthlyByCat, dailyByCat, topCats, range, hasDailyData, activeMonth, selMonthDailySeries]);

  // ── Period selector: map range → per-product {qty, rev} for selected window ──
  const periodInfo = uM(() => {
    if (range === 'year') {
      if (selYear) {
        return {
          label: "ปี " + selYear,
          tag: "ปี " + selYear,
          perProduct: p => {
            let qty = 0, rev = 0;
            (p.monthly || []).forEach(x => {
              if (x.month && x.month.split("/")[1] === selYear) { qty += x.qty || 0; rev += x.sales || 0; }
            });
            return { qty, rev };
          },
        };
      }
      return {
        label: months.length ? `${monthLabel(months[0]).split(" ")[0]}–${monthLabel(months[months.length-1])}` : "ทั้งปี",
        tag: "ทั้งปี",
        perProduct: p => ({ qty: p.soldQty || 0, rev: p.soldRev || 0 }),
      };
    }
    if (range === 'quarter' && selQuarter) {
      const qs = OV_QUARTERS.find(q => q.n === selQuarter);
      const tag = `${qs.label} ปี ${pickerYear}`;
      return {
        label: tag, tag,
        perProduct: p => {
          let qty = 0, rev = 0;
          (p.monthly || []).forEach(x => {
            if (x.month && quarterMonths.includes(x.month)) { qty += x.qty || 0; rev += x.sales || 0; }
          });
          return { qty, rev };
        },
      };
    }
    const mk = activeMonth; // month + day mode drill to the active month
    return {
      label: mk ? monthLabel(mk) : "เดือนล่าสุด",
      tag: mk ? monthLabel(mk) : "เดือนล่าสุด",
      perProduct: p => {
        const mm = (p.monthly || []).find(x => x.month === mk);
        return { qty: mm ? mm.qty : 0, rev: mm ? mm.sales : 0 };
      },
    };
  }, [range, activeMonth, months, selYear, selQuarter, pickerYear, quarterMonths]);

  // ฐานสินค้าสำหรับ "ตัวเลขยอดขาย" ทุกตัวบนหน้านี้ — ต้องตรงกับ monthlySeries (ตัวที่ให้
  // ยอดขายรวม/จำนวนชิ้น) ซึ่งตัดหมวด "ไม่มีรหัสสินค้า" ออก · ถ้าฐานไม่ตรงกัน KPI ข้าง ๆ กัน
  // จะนับคนละชุดสินค้าโดยไม่มีอะไรบอก (เช่น "N SKU มียอดขาย" นับตัวที่ยอดไม่ได้อยู่ในยอดรวม)
  // MTO ตัดออกเพราะเงินอยู่ในงานจัดพิเศษ (mtoGroups) ไม่ใช่ยอดขายรายสินค้า
  const sellable = uM(() => products.filter(p =>
    !p.isMTO && p.cat && p.cat !== "ไม่มีรหัสสินค้า" && (!selCat || p.cat === selCat)
  ), [products, selCat]);

  // KPI มูลค่าสต๊อก (ราคาขายส่งแล้วจาก GAS) — กรองหมวดแล้วคำนวณเฉพาะหมวดนั้น
  // ⚠️ ต่างจาก sellable โดยตั้งใจ: นี่คือ "ของที่อยู่ในสต๊อกจริง" จึงนับทุกอย่างรวม MTO
  //    และของที่ยังไม่มีรหัส — เป็นเงินที่จมอยู่ในคลังเหมือนกัน
  //    เดิมตอน "ทุกหมวด" ใช้ totals (รวม MTO) แต่พอเลือกหมวดกลับตัด MTO ทิ้ง →
  //    บวกทุกหมวดแล้วไม่เท่ายอดรวม และเลือกหมวด MTO ได้ ฿0 ทั้งที่มีของ
  const stockAgg = uM(() => {
    if (!selCat) return { val: totals.totalStockValue, valWH: totals.totalStockValueWH || 0,
      valStore: totals.totalStockValueStore || 0 };
    let val = 0, valWH = 0, valStore = 0;
    products.forEach(p => {
      if (p.cat !== selCat) return;
      val += p.stockValue || 0;
      valWH += p.stockValueWH || 0;
      valStore += p.stockValueStore || 0;
    });
    return { val, valWH, valStore };
  }, [selCat, products, totals]);

  // จำนวน SKU ที่มียอดขาย **ในช่วงเวลาที่เลือก** — ต้องคำนวณฝั่งนี้เพราะ backend ไม่รู้ว่า
  // ผู้ใช้กดดูเดือน/ไตรมาส/ปีไหน · เดิมอ่าน totals.nSold ที่ backend ไม่เคยส่งมา →
  // undefined → fmtN() โชว์ "0 SKU มียอดขาย" ทั้งที่ขายไปหลายพันชิ้น
  const nSoldPeriod = uM(
    () => sellable.reduce((n, p) => n + (periodInfo.perProduct(p).qty > 0 ? 1 : 0), 0),
    [sellable, periodInfo]
  );

  // map SKU → product (ใช้แนบรูป + เปิด ProductModal ในการ์ดของเข้าใหม่)
  const prodBySku = uM(() => new Map(products.map(p => [p.sku, p])), [products]);
  // ── ของเข้าใหม่ 30 วัน (จาก purchases[] = ชีต "รายการซื้อสินค้า") ──
  // จับกลุ่มตาม SKU: รวมจำนวน+ต้นทุน, เก็บวันล่าสุด/ซัพพลายเออร์/PO · เคารพตัวกรองหมวด (selCat)
  const recentIntake = uM(() => {
    const purchases = (data && data.purchases) ? data.purchases : [];
    if (!purchases.length) return null;
    const cut = new Date(); cut.setDate(cut.getDate() - 30);
    // readPurchases_ format วันที่เป็น ISO yyyy-MM-dd → เทียบ string ได้ตรงลำดับ
    const cutStr = cut.toISOString().slice(0, 10);
    const catOf = new Map(products.map(p => [p.sku, p.cat]));
    const bySku = new Map();
    for (const pu of purchases) {
      if (!pu.date || pu.date < cutStr) continue;             // เฉพาะ 30 วันล่าสุด
      if (selCat && catOf.get(pu.sku) !== selCat) continue;   // กรองตามหมวดที่เลือก
      const g = bySku.get(pu.sku) || { sku: pu.sku, name: pu.name || "", qty: 0, cost: 0, date: pu.date, suppliers: new Set(), pos: new Set() };
      g.qty  += pu.qty || 0;
      g.cost += (pu.qty || 0) * (pu.unitPrice || 0);
      if (pu.date > g.date) g.date = pu.date;                 // วันที่รับล่าสุดของ SKU นี้
      if (pu.name && !g.name) g.name = pu.name;
      if (pu.supplier) g.suppliers.add(pu.supplier);
      if (pu.poNum) g.pos.add(pu.poNum);
      bySku.set(pu.sku, g);
    }
    const items = [...bySku.values()]
      .map(g => ({ ...g, suppliers: [...g.suppliers], pos: [...g.pos] }))
      .sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0); // ใหม่สุดก่อน
    if (!items.length) return null;
    // ราคาต่อหน่วยใน PO ของ ZORT ว่างเกือบทุกแถว (ยืนยันแล้ว ส.ค. 2026 — ทุกฟิลด์ราคา
    // ที่ API คืนมาเป็น 0) ถ้าบวกแล้วโชว์เฉย ๆ จะได้ "฿1" ซึ่งดูเหมือนตัวเลขจริง
    // → นับ coverage ไว้ ให้ UI ตัดสินใจว่าจะโชว์ยอดรวมหรือบอกว่าข้อมูลไม่ครบ
    const nPriced = items.filter(g => g.cost > 0).length;
    return {
      items,
      nSku:    items.length,
      totQty:  items.reduce((s, g) => s + g.qty, 0),
      totCost: items.reduce((s, g) => s + g.cost, 0),
      nPriced,
      costComplete: nPriced === items.length,
    };
  }, [data, products, selCat]);
  // ISO yyyy-MM-dd → "24 ก.ค." (ปีเดียวไม่ต้องโชว์)
  const fmtIntakeDate = (iso) => {
    const p = String(iso || "").split("-");
    if (p.length !== 3) return iso || "";
    const mon = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];
    return `${parseInt(p[2])} ${mon[parseInt(p[1]) - 1] || ""}`;
  };

  const topSellers = uM(() =>
    sellable
      .filter(p => p.cat && p.cat !== "ไม่มีรหัสสินค้า")
      .map(p => { const v = periodInfo.perProduct(p); return { ...p, _pQty: v.qty, _pRev: v.rev }; })
      .filter(p => p._pRev > 0 || p._pQty > 0)
      .sort((a,b) => b._pRev - a._pRev)
      .slice(0, 10),
    [sellable, periodInfo]
  );

  // ── Movers: current vs previous month (MoM) ──────────────────────────
  // เทียบเฉพาะเดือนที่จบแล้ว — เดือนปัจจุบันยอดยังไม่ครบ จะโผล่เป็น "ยอดตก" ทุกตัว
  const momMovers = uM(() => {
    if (completeMonthsList.length < 2) return { risers: [], fallers: [], cur: null, prev: null };
    const cur = completeMonthsList[completeMonthsList.length-1], prev = completeMonthsList[completeMonthsList.length-2];
    const MIN = 300; // ตัด noise: ต้องมียอดอย่างน้อยเดือนใดเดือนหนึ่ง
    const rows = sellable.map(p => {
      const c  = (p.monthly||[]).find(x=>x.month===cur);
      const pr = (p.monthly||[]).find(x=>x.month===prev);
      const curRev = c?c.sales:0, prevRev = pr?pr.sales:0;
      const isNew = prevRev === 0 && curRev > 0;
      const pct = prevRev > 0 ? (curRev - prevRev)/prevRev : null;
      return { p, curRev, prevRev, curQty: c?c.qty:0, prevQty: pr?pr.qty:0,
               delta: curRev - prevRev, pct, isNew };
    }).filter(r => r.curRev >= MIN || r.prevRev >= MIN);
    const risers  = rows.filter(r => r.delta > 0).sort((a,b)=>b.delta-a.delta).slice(0,6);
    const fallers = rows.filter(r => r.delta < 0).sort((a,b)=>a.delta-b.delta).slice(0,6);
    return { risers, fallers, cur, prev };
  }, [sellable, completeMonthsList]);

  // ── Velocity: avg sales rate → days of stock left ────────────────────
  // เฉลี่ยจากเดือนที่จบแล้วเท่านั้น ไม่งั้นความเร็วขายต่ำกว่าจริง
  const velocity = uM(() => {
    const n = Math.max(1, Math.min(completeMonthsList.length, 3));
    const recent = completeMonthsList.slice(-n);
    const rows = sellable.map(p => {
      const qty = (p.monthly||[]).filter(x=>recent.includes(x.month)).reduce((s,x)=>s+x.qty,0);
      const perDay = qty / (n*30);
      const stock = stockQty(p);
      const daysLeft = perDay > 0 ? stock/perDay : Infinity;
      return { p, perDay, stock, daysLeft, qty };
    });
    const reorder   = rows.filter(r => r.perDay>0 && r.stock>0 && r.daysLeft < 21)
                          .sort((a,b)=>a.daysLeft-b.daysLeft).slice(0,10);
    const overstock = rows.filter(r => r.perDay>0 && r.daysLeft>120 && r.stock>10)
                          .sort((a,b)=>b.daysLeft-a.daysLeft).slice(0,10);
    return { reorder, overstock, n };
  }, [sellable, completeMonthsList]);

  // ── Dead stock: holding inventory but no recent sales ────────────────
  const deadStock = uM(() => {
    // คำนวณ 2 เดือนปฏิทินจริงล่าสุดที่เสร็จแล้ว (ไม่รวมเดือนปัจจุบัน)
    // (ไม่ใช่ 2 เดือนสุดท้ายในไฟล์ ซึ่งอาจเก่าถ้าไม่ sync)
    const now = new Date();
    const recent = [1, 2].map(offset => {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      return `${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
    }); // ["07/2026","06/2026"]
    // ถ้าไฟล์ข้อมูลไม่มีเดือนล่าสุดเลย → ไม่สามารถตัดสินได้
    const hasRecentData = recent.some(m => months.includes(m));
    if (!hasRecentData) return { list: [], count: 0, totalValue: 0 };
    const rows = sellable.filter(p =>
      // ใช้ qtyStore+qtyWH โดยตรง — ไม่ fallback ไป p.qty (ซึ่งอาจเป็นข้อมูลเก่าจาก sheet อื่น)
      ((p.qtyStore||0) + (p.qtyWH||0)) > 0
      // ต้องมีข้อมูลขายในไฟล์ มิฉะนั้นเป็น "ไม่มีข้อมูล" ไม่ใช่ "ไม่ขาย"
      && (p.monthly||[]).length > 0
    ).map(p => {
      const recentQty = p.monthly.filter(x=>recent.includes(x.month)).reduce((s,x)=>s+x.qty,0);
      const stock = (p.qtyStore||0) + (p.qtyWH||0);
      return { p, recentQty, stock, value: stock * (p.price||0) };
    }).filter(r => r.recentQty === 0);
    rows.sort((a,b)=>b.value-a.value);
    return { list: rows.slice(0,12), count: rows.length,
             totalValue: rows.reduce((s,r)=>s+r.value,0) };
  }, [sellable, months]);

  // ── ABC / Pareto classification by revenue ───────────────────────────
  const abc = uM(() => {
    const sorted = sellable.filter(p => (p.soldRev||0) > 0)
                           .sort((a,b)=>(b.soldRev||0)-(a.soldRev||0));
    const total = sorted.reduce((s,p)=>s+(p.soldRev||0),0);
    let cum = 0;
    const counts = { A:0, B:0, C:0 }, rev = { A:0, B:0, C:0 }, groups = { A:[], B:[], C:[] };
    sorted.forEach(p => {
      cum += p.soldRev||0;
      const cumPct = total>0 ? cum/total : 0;
      const cls = cumPct <= 0.8 ? 'A' : cumPct <= 0.95 ? 'B' : 'C';
      counts[cls]++; rev[cls] += p.soldRev||0;
      groups[cls].push(p);
    });
    return { total, counts, rev, groups, n: sorted.length };
  }, [sellable]);

  // Top sellers per category — period-aware (ตามช่วงเวลาที่เลือก)
  const topByCategory = uM(() => {
    const byCat = {};
    sellable.filter(p => p.cat && p.cat !== "ไม่มีรหัสสินค้า")
      .forEach(p => {
        const v = periodInfo.perProduct(p);
        if (v.rev <= 0 && v.qty <= 0) return;
        if (!byCat[p.cat]) byCat[p.cat] = [];
        byCat[p.cat].push({ ...p, _pQty: v.qty, _pRev: v.rev });
      });
    return Object.entries(byCat)
      .map(([cat, ps]) => ({
        cat,
        products: ps.sort((a,b) => b._pRev - a._pRev).slice(0, 10),
        totalRev: ps.reduce((s,p) => s+p._pRev, 0),
      }))
      .sort((a,b) => b.totalRev - a.totalRev);
  }, [sellable, periodInfo]);

  const [abcModalCls, setAbcModalCls] = uS(null);

  const [overviewModalP, setOverviewModalP] = uS(null);
  const [intakePdfOpen, setIntakePdfOpen] = uS(false);  // โมดัลบันทึก PDF ของเข้าใหม่
  const [exportProgress, setExportProgress] = uS(null); // null=hidden, {current,total,done}
  const [exportReady, setExportReady] = uS(null);       // {url,file} รูปพร้อมเซฟ → เปิด modal

  const exportTop10Images = uC(async () => {
    const cats = topByCategory;
    const total = cats.length;
    setExportProgress({ current: 0, total, done: false });
    try {
      const SCALE = 2;
      // 1) เรนเดอร์การ์ดแต่ละหมวด (หน้าตาเดิม กว้างเท่าเดิม)
      const canvases = [];
      for (let i = 0; i < cats.length; i++) {
        const g = cats[i];
        const cc = catColor(g.cat, allCats);
        const imgMap = {};
        await Promise.all(g.products.map(async p => {
          if (p.imageUrl) imgMap[p.sku] = await loadImgForCard(p.imageUrl);
        }));
        canvases.push(drawTop10CatCanvas(g, imgMap, cc, role, periodInfo.label));
        setExportProgress({ current: i + 1, total, done: false });
      }
      // 2) ต่อทุกหมวดเป็นรูปเดียว (คอลัมน์เดียว + หัวเรื่องด้านบน) → อ่านง่าย ตัวหนังสือขนาดเดิม
      const rawW = canvases.length ? canvases[0].width : 440 * SCALE;
      const TITLE_H = 46 * SCALE, GAP = 10 * SCALE, PAD = 10 * SCALE;
      const rawH = TITLE_H + canvases.reduce((s, cv) => s + cv.height + GAP, 0) + PAD;
      // กันรูปสูงเกินลิมิต canvas ของ iOS (~16.7M px / มิติสูงสุด) — ย่อสัดส่วนถ้าจำเป็น
      const f = rawH > 12000 ? 12000 / rawH : 1;
      const big = document.createElement('canvas');
      big.width = Math.round(rawW * f); big.height = Math.round(rawH * f);
      const ctx = big.getContext('2d');
      ctx.scale(f, f); // วาดด้วยพิกัดจริง แต่ output ถูกย่อ
      ctx.fillStyle = '#f7faf6'; ctx.fillRect(0, 0, rawW, rawH);
      ctx.fillStyle = '#196736'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      ctx.font = 'bold ' + (17 * SCALE) + "px 'Sarabun','Noto Sans Thai','Segoe UI',Arial,sans-serif";
      ctx.fillText('🏆 Top 10 ขายดี · ' + (periodInfo.tag || ''), 14 * SCALE, TITLE_H / 2);
      let y = TITLE_H;
      for (const cv of canvases) { ctx.drawImage(cv, 0, y); y += cv.height + GAP; }

      // 3) แปลงเป็นไฟล์แล้วเปิด modal ให้กด "บันทึกรูป" เอง (fresh gesture — กัน iOS ตัดสิทธิ์ share หลัง await)
      const blob = await new Promise(res => big.toBlob(res, 'image/png'));
      if (!blob) throw new Error('สร้างรูปไม่สำเร็จ (รูปอาจใหญ่เกินไป)');
      const file = new File([blob], 'top10-ขายดี.png', { type: 'image/png' });
      setExportProgress(null);
      setExportReady({ url: URL.createObjectURL(blob), file });
    } catch(e) {
      console.error('export top10', e);
      setExportProgress(null);
      alert('Export ไม่สำเร็จ: ' + (e.message || e));
    }
  }, [topByCategory, allCats, role, periodInfo]);

  // เซฟจากการกดปุ่มในmodal (gesture ใหม่ — share ทำงานชัวร์บน iOS)
  const saveTop10 = () => {
    if (!exportReady) return;
    const { file, url } = exportReady;
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: 'Top 10 ขายดี' }).catch(() => {});
    } else {
      const a = document.createElement('a');
      a.download = file.name; a.href = url; a.click();
    }
  };
  const closeExport = () => {
    if (exportReady) URL.revokeObjectURL(exportReady.url);
    setExportReady(null);
  };

  // ── Comparison chart data (multi-select months) ──────────────────
  const cmpData = uM(() => {
    const activeTargets = cmpSel.length > 0 ? cmpSel : months.slice(-Math.min(3, months.length));
    const topCatsForCmp = catShare.slice(0, 5).map(c => c.cat);
    const bars = activeTargets.map(m => {
      const cats = monthlyByCat[m] || {};
      const row = { label: monthLabel(m) };
      let total = 0, other = 0;
      for (const c of Object.keys(cats)) {
        total += cats[c].sales;
        if (topCatsForCmp.includes(c)) row[c] = Math.round(cats[c].sales);
        else other += cats[c].sales;
      }
      if (other > 0) row["อื่นๆ"] = Math.round(other);
      row.total = Math.round(total);
      return row;
    });
    return { bars, topCats: topCatsForCmp, activeTargets };
  }, [cmpSel, months, monthlyByCat, catShare]);

  // ── Forecast calculations (owner only) ──
  const forecast = uM(() => {
    const linReg = (vals) => {
      const n = vals.length;
      if (n < 2) return { slope: 0, intercept: vals[0] || 0, r2: 0 };
      const xMean = (n - 1) / 2;
      const yMean = vals.reduce((s, v) => s + v, 0) / n;
      let ssxx = 0, ssxy = 0, ssyy = 0;
      for (let i = 0; i < n; i++) {
        ssxx += (i - xMean) ** 2;
        ssxy += (i - xMean) * (vals[i] - yMean);
        ssyy += (vals[i] - yMean) ** 2;
      }
      const slope = ssxx === 0 ? 0 : ssxy / ssxx;
      const intercept = yMean - slope * xMean;
      const r2 = ssyy === 0 ? 1 : Math.min(1, Math.max(0, (ssxy * ssxy) / (ssxx * ssyy)));
      return { slope, intercept, r2 };
    };

    const useLast = 6;
    // ใช้เฉพาะเดือนที่จบแล้ว — เดือนปัจจุบันยอดยังไม่ครบ ถ้าปล่อยไว้จุดสุดท้ายจะเกือบ 0
    // แล้วกดเส้น regression ลงทั้งเส้น → พยากรณ์ต่ำกว่าจริงทุกต้นเดือน
    const mSlice = completeMonths(monthlySeries).slice(-useLast);
    if (mSlice.length < 2) return null;

    const revVals = mSlice.map(m => m.rev);
    const qtyVals = mSlice.map(m => m.qty);
    const revLR   = linReg(revVals);
    const qtyLR   = linReg(qtyVals);
    const nextIdx = mSlice.length;

    const nextMonthRev = Math.max(0, revLR.slope * nextIdx + revLR.intercept);
    const nextMonthQty = Math.max(0, qtyLR.slope * nextIdx + qtyLR.intercept);

    // MAE-based confidence range
    const revMAE = revVals.reduce((s, v, i) => s + Math.abs(v - (revLR.slope * i + revLR.intercept)), 0) / revVals.length;
    const qtyMAE = qtyVals.reduce((s, v, i) => s + Math.abs(v - (qtyLR.slope * i + qtyLR.intercept)), 0) / qtyVals.length;

    // เทียบกับ "เดือนเต็มล่าสุด" ไม่ใช่เดือนที่กำลังเดินอยู่ (ฐานไม่ครบ = % เว่อร์)
    const baseMonthRev = mSlice[mSlice.length - 1].rev;
    const revChangePct = baseMonthRev > 0 ? ((nextMonthRev - baseMonthRev) / baseMonthRev * 100) : 0;

    // Weekly forecast from daily data (last 8 weeks → project next 7 days)
    let weekly = null;
    if (dailySeries.length >= 14) {
      const weeksData = [];
      for (let i = dailySeries.length - 1; i >= 0 && weeksData.length < 8; ) {
        let wRev = 0, wQty = 0;
        for (let d = 0; d < 7 && i >= 0; d++, i--) {
          wRev += dailySeries[i].rev;
          wQty += dailySeries[i].qty;
        }
        weeksData.unshift({ rev: wRev, qty: wQty });
      }
      if (weeksData.length >= 2) {
        const wRevLR = linReg(weeksData.map(w => w.rev));
        const wQtyLR = linReg(weeksData.map(w => w.qty));
        const wNextIdx = weeksData.length;
        weekly = {
          rev: Math.max(0, wRevLR.slope * wNextIdx + wRevLR.intercept),
          qty: Math.max(0, wQtyLR.slope * wNextIdx + wQtyLR.intercept),
          changePct: weeksData[weeksData.length-1].rev > 0
            ? ((Math.max(0, wRevLR.slope * wNextIdx + wRevLR.intercept) - weeksData[weeksData.length-1].rev) / weeksData[weeksData.length-1].rev * 100)
            : 0,
          r2: wRevLR.r2,
        };
      }
    }

    // Chart: historical months + forecast point
    const chartData = mSlice.map((m, i) => ({
      label: m.label, actual: Math.round(m.rev),
      trend: Math.round(Math.max(0, revLR.slope * i + revLR.intercept)),
    }));
    // เดือนที่พยากรณ์ = เดือนถัดจาก "เดือนเต็มล่าสุด" — ซึ่งพอตัดเดือนที่ยังไม่จบออกแล้ว
    // มักกลายเป็น **เดือนปัจจุบัน** (ตอบว่า "เดือนนี้จะจบที่เท่าไร" ซึ่งใช้วางแผนได้จริงกว่า)
    // จึงต้องส่ง targetKey/isCurrentMonth ไปให้หัวการ์ดเขียนป้ายให้ตรง ไม่ใช่ทับว่า "เดือนหน้า" เสมอ
    const target = (() => {
      const last = mSlice[mSlice.length - 1].month;
      const [mo, yr] = String(last || "").split("/").map(Number);
      if (!mo || !yr) return { key: null, label: "ถัดไป" };
      const nm = mo === 12 ? 1 : mo + 1;
      const ny = mo === 12 ? yr + 1 : yr;
      return { key: `${String(nm).padStart(2,'0')}/${ny}`, label: `${nm}/${String(ny).slice(-2)}` };
    })();
    const now = new Date();
    const curKey = `${String(now.getMonth()+1).padStart(2,'0')}/${now.getFullYear()}`;
    chartData.push({ label: target.label, forecast: Math.round(nextMonthRev) });

    return {
      nextMonthRev, nextMonthQty,
      revChangePct, revMAE, qtyMAE,
      r2: revLR.r2,
      chartData,
      weekly,
      basedOn: mSlice.length,
      targetKey: target.key,
      isCurrentMonth: target.key === curKey,
      baseMonthKey: mSlice[mSlice.length - 1].month,
    };
  }, [monthlySeries, dailySeries]);

  // เทียบไตรมาสก่อนหน้า (QoQ) — ไตรมาส 1 เทียบ Q4 ปีก่อน, อื่นๆ เทียบไตรมาสก่อนหน้าปีเดียวกัน
  const quarterDelta = uM(() => {
    if (!selQuarter || !pickerYear) return null;
    const prevQ = selQuarter === 1 ? 4 : selQuarter - 1;
    const prevYear = selQuarter === 1 ? String(Number(pickerYear) - 1) : pickerYear;
    const prevMonthNums = OV_QUARTERS.find(q => q.n === prevQ).months;
    const prevRevSum = monthlySeries
      .filter(m => prevMonthNums.includes(Number(m.month.split("/")[0])) && m.month.split("/")[1] === prevYear)
      .reduce((s, m) => s + m.rev, 0);
    const curRevSum = filtered.reduce((s, m) => s + m.rev, 0);
    if (!prevRevSum) return null;
    return ((curRevSum - prevRevSum) / prevRevSum * 100).toFixed(1);
  }, [selQuarter, pickerYear, monthlySeries, filtered]);

  const deltaVal  = range === 'day' ? dailyDelta
    : range === 'month' ? momDelta
    : range === 'quarter' ? quarterDelta
    : null;
  const deltaDir  = deltaVal && parseFloat(deltaVal) < 0 ? 'down' : 'up';
  const subLabel  = range === 'day'
    ? (hasDailyData ? `${days.length} วัน (${dailySeries[0]?.label}–${dailySeries[dailySeries.length-1]?.label})` : "ยังไม่มีข้อมูลรายวัน")
    // เดือนที่ยังไม่จบต้องบอกให้ชัด ไม่งั้นเห็นยอดต่ำแล้วเข้าใจว่ายอดตก
    : range === 'month' ? (activeMonth ? monthLabel(activeMonth) + (momInfo.note ? ` · ${momInfo.note}` : "") : "เดือนล่าสุด")
    : range === 'quarter' ? (selQuarter ? `${OV_QUARTERS.find(q=>q.n===selQuarter).label} ปี ${pickerYear}` : "เลือกไตรมาส")
    : selYear ? `ปี ${selYear} · ${yearMonths.length} เดือน` : `${months.length} เดือนรวม`;

  // ── ตัวกรอง หมวด / ปี / เดือน — โชว์เป็น "ปุ่มกดครบทุกตัว ตกบรรทัดเอง" ไม่ใช้ dropdown
  //    และไม่ใช้ horizontal-scroll (ดูหมายเหตุที่ OvPillRow ด้านบน) ──────────────────
  // ── หมวด: ยุบเป็นปุ่มเดียว "🏷️ [หมวดที่เลือก] ▾" กดถึงกางลิสต์ — ไม่โชว์หมวดทุกอัน
  //    ตลอดเวลา (ร้านมีหลายหมวด โชว์ครบทุกครั้งลายตาเกินไป) ──────────────────────────
  const renderCatRow = () => (
    <div>
      <div className="ov-pillrow">
        <span className="ov-pillrow-label">🏷️ หมวด</span>
        <div className="ov-pillrow-wrap">
          <OvPill on={catOpen} onClick={()=>setCatOpen(v=>!v)}>
            {selCat || "ทุกหมวด"} <span className="ov-chevron">{catOpen ? "▴" : "▾"}</span>
          </OvPill>
        </div>
      </div>
      {catOpen && (
        <div className="ov-catlist">
          <OvPill on={!selCat} onClick={()=>{ setSelCat(""); setCatOpen(false); }}>ทุกหมวด</OvPill>
          {allCats.map(c => (
            <OvPill key={c} on={selCat===c} onClick={()=>{ setSelCat(selCat===c ? "" : c); setCatOpen(false); }}>{c}</OvPill>
          ))}
        </div>
      )}
    </div>
  );

  // ── มุมมอง: ทั้งปี / ไตรมาส / เดือน / รายวัน — คุม range ── แยกจากตัวเลือกย่อย
  //    (ไตรมาสไหน/เดือนไหน) ให้ไม่ปนกันเป็นแถวยาวแถวเดียวจนอ่านยาก
  const renderPeriodRows = () => (
    <>
      <OvPillRow icon="👁️" label="มุมมอง">
        <OvPill on={range==='year'} onClick={()=>setRange('year')}>ทั้งปี</OvPill>
        <OvPill on={range==='quarter'} onClick={()=>{ setRange('quarter'); if (!selQuarter) setSelQuarter(1); }}>ไตรมาส</OvPill>
        <OvPill on={range==='month'} onClick={()=>setRange('month')}>เดือน</OvPill>
        {hasDailyData && (
          <OvPill on={range==='day'} onClick={()=>setRange('day')}>รายวัน</OvPill>
        )}
      </OvPillRow>

      {availYears.length > 1 && (
        <OvPillRow icon="📅" label="ปี">
          {range === 'year' && (
            <OvPill on={!selYear} onClick={()=>setSelYear(null)}>ทุกปีรวม</OvPill>
          )}
          {availYears.slice().reverse().map(y => (
            <OvPill key={y} on={(range==='year' ? selYear : pickerYear)===y}
              onClick={()=>setSelYear(range==='year' && selYear===y ? null : y)}>ปี {y}</OvPill>
          ))}
        </OvPillRow>
      )}

      {range === 'quarter' && (
        <OvPillRow icon="🗓️" label="ไตรมาส">
          {OV_QUARTERS.map(q => (
            <OvPill key={q.n} on={selQuarter===q.n} onClick={()=>setSelQuarter(q.n)}>
              {q.label} <span style={{opacity:.7,fontWeight:500}}>({q.sub})</span>
            </OvPill>
          ))}
        </OvPillRow>
      )}

      {range === 'month' && (
        <OvPillRow icon="🗓️" label="เดือน">
          {pickerMonths.map(m => (
            <OvPill key={m.key} on={activeMonth===m.key} tone={!m.has ? "disabled" : null}
              onClick={()=>{ if (!m.has) return; setSelMonth(m.key); }}>
              {m.label}
            </OvPill>
          ))}
        </OvPillRow>
      )}

      {range === 'day' && !hasDailyData && (
        <div className="ov-pillrow-hint" style={{padding:"0 2px"}}>ยังไม่มีข้อมูลรายวัน — อัปโหลด dailySales ก่อน</div>
      )}
    </>
  );

  const renderFilters = () => (
    <div className="ov-filterbar">
      {renderCatRow()}
      {renderPeriodRows()}
    </div>
  );

  // ── หัวข้อทั้งหมดในหน้านี้ (สำหรับปุ่มลัดกระโดด ในโมดัลของ FAB) ──────────────────
  // หน้านี้ยาวมากบนมือถือ — เลื่อนหาหัวข้อเองไม่ไหว จึงมีปุ่มลัดกดไปได้ทันที
  // show ต้องตรงกับเงื่อนไข render ของแต่ละ section ข้างล่าง ไม่งั้นกดแล้วไม่มีที่ให้ไป
  const ovSections = uM(() => [
    { id:"ov-kpi",      label:"📊 ตัวเลขรวม",   show:true },
    { id:"ov-intake",   label:"📥 ของเข้าใหม่",  show: role==='owner' && !!recentIntake },
    { id:"ov-forecast", label:"📈 Forecast",    show: role==='owner' && !!forecast },
    { id:"ov-yoy",      label:"📅 เทียบปีต่อปี",  show: yoy.years.length >= 2 },
    { id:"ov-charts",   label:"📉 กราฟยอดขาย",  show:true },
    { id:"ov-cmp",      label:"🆚 เทียบรายเดือน", show: months.length >= 2 && role==='owner' },
    { id:"ov-mto",      label:"🎨 งานจัดพิเศษ",  show: !!(mtoGroups && mtoGroups.length > 0) },
    { id:"ov-top10",    label:"🏆 Top 10",      show:true },
    { id:"ov-topcat",   label:"🏆 Top ตามหมวด",  show:true },
    { id:"ov-movers",   label:"📊 มาแรง · ตก",   show: momMovers.risers.length > 0 || momMovers.fallers.length > 0 },
    { id:"ov-velocity", label:"⏱️ ความเร็วขาย",  show: velocity.reorder.length > 0 || velocity.overstock.length > 0 },
    { id:"ov-abc",      label:"🎯 ABC",         show: abc.n > 0 },
    { id:"ov-dead",     label:"🧊 สต๊อกตาย",     show: deadStock.count > 0 },
  ].filter(s => s.show), [role, recentIntake, forecast, yoy, months, mtoGroups, momMovers, velocity, abc, deadStock]);

  // ป้ายสรุปช่วงเวลาที่เลือกอยู่ — โชว์บนปุ่ม FAB
  const periodChip = range === 'day' ? "รายวัน"
    : range === 'month' ? (activeMonth ? monthLabel(activeMonth) : "รายเดือน")
    : range === 'quarter' ? (selQuarter ? `${OV_QUARTERS.find(q=>q.n===selQuarter).label} ปี ${pickerYear}` : "ไตรมาส")
    : (selYear ? `ปี ${selYear}` : "ทุกปีรวม");

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="page-title">ภาพรวมยอดขาย</div>
          <div className="page-sub" style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
            <span>
              {range === 'day' && hasDailyData
                ? `ข้อมูลรายวัน · ${days.length} วัน`
                : `ข้อมูล ${months.length} เดือน`}
            </span>
            <span className="chip">
              <span style={{width:6,height:6,borderRadius:"50%",background:"var(--g-500)"}}></span>
              Live
            </span>
            {range === 'day' && !hasDailyData && (
              <span className="chip warn">อัปโหลด dailySales ก่อนเพื่อดูข้อมูลรายวัน</span>
            )}
          </div>
        </div>
      </div>

      {/* ตัวกรองเต็ม (หมวด/ปี/เดือน) — ปุ่มตกบรรทัดเอง เห็นตัวเลือกครบไม่ต้องเลื่อนหา
          ใช้แบบเดียวกันทุกขนาดจอ/แนวจอ (ไม่มี layout พิเศษของมือถือ/iPad แยกกัน) */}
      {renderFilters()}
      {selCat && (
        <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:12,fontSize:12,color:"var(--g-700)",background:"var(--g-50)",border:"1px solid var(--g-200)",borderRadius:20,padding:"5px 12px",width:"fit-content"}}>
          <span>🏷️ กรองเฉพาะหมวด: <b>{selCat}</b> — ทุกตัวเลข/กราฟ/Top สินค้าด้านล่างเป็นของหมวดนี้</span>
          <button onClick={()=>setSelCat("")} style={{border:"none",background:"none",cursor:"pointer",color:"var(--g-700)",fontWeight:800,fontSize:14,fontFamily:"inherit"}}>×</button>
        </div>
      )}

      {/* ─── ปุ่มลอย (FAB) มุมล่างขวา — โชว์ตลอดเวลา (ไม่ผูกกับ scroll) ─────────────────
           เปิด modal เดียวที่รวม "ตัวกรอง" + "ไปที่หัวข้อ" — ใช้ modal กลางจอ เพราะ modal
           (fixed inset:0 + card กลางจอ + max-height + scroll ภายใน) ไม่ขึ้นกับความสูง/
           กว้างจอ ใช้ได้เหมือนกันทั้งมือถือแนวตั้ง (จอสูงแคบ), แนวนอน (จอเตี้ยกว้าง), iPad ─── */}
      <button type="button" className="ov-fab" onClick={()=>setFilterModalOpen(true)}>
        🔎 <span className="ov-fab-label">{periodChip}{selCat ? ` · ${selCat}` : ""}</span>
      </button>
      {filterModalOpen && (
        <div className="ov-modal-overlay" onClick={()=>setFilterModalOpen(false)}>
          <div className="ov-modal-card" onClick={e=>e.stopPropagation()}>
            <div className="ov-modal-header">
              <span>🔎 ตัวกรอง & ไปที่หัวข้อ</span>
              <button type="button" className="ov-modal-close" onClick={()=>setFilterModalOpen(false)}>×</button>
            </div>
            <div className="ov-modal-body">
              {renderFilters()}
              {ovSections.length > 0 && (
                <>
                  <div className="ov-modal-section-title">⚡ ไปที่หัวข้อ</div>
                  <div className="ov-jumplist">
                    {ovSections.map(s => (
                      <button key={s.id} type="button" className="ov-jumplist-item"
                        onClick={()=>{ setFilterModalOpen(false); setTimeout(()=>ovJumpTo(s.id), 50); }}>
                        {s.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <div id="ov-kpi" className={`row ${role==='employee'?'row-2':'row-3'}`} style={{marginBottom: 20}}>
        {role === 'owner' && (
          <KPI label="ยอดขายรวม" accent="#1f7f44"
               value={fmtB(sumRev)}
               sub={subLabel}
               delta={deltaVal ? `${Math.abs(parseFloat(deltaVal))}%` : null}
               deltaDir={deltaDir}
               icon={I.sales} />
        )}
        <KPI label="จำนวนชิ้นที่ขาย" accent="#4fb472"
             value={fmtN(sumQty)}
             sub={range === 'day' ? `${days.length} วันล่าสุด` : `${fmtN(nSoldPeriod)} SKU มียอดขาย`}
             icon={I.cart} />
        {role === 'owner' && (
          <KPI label="มูลค่าสต๊อกคงเหลือ" accent="#a07417"
               value={fmtB(stockAgg.val)}
               sub={
                 <span style={{display:'flex',flexDirection:'column',gap:1,lineHeight:1.35}}>
                   <span>🏭 คลัง {fmtB(stockAgg.valWH)}</span>
                   <span>🏬 หน้าร้าน {fmtB(stockAgg.valStore)}</span>
                   <span style={{opacity:.75}}>ราคาขายส่ง (ปลีก −{Math.round((1-whRatio)*100)}%)</span>
                 </span>
               }
               icon={I.package} />
        )}
        {/* KPI "ยอดขาย/ต้นทุนสต๊อก" ถูกถอดออก (ส.ค. 2026) — ไม่ใช่ inventory turnover จริง:
            เอายอดขายสะสมทั้งประวัติ ÷ มูลค่าสต๊อกวันนี้ที่ราคาขาย ไม่ใช่ราคาทุน
            จะทำใหม่ให้ถูกต้องได้ต้องมี COGS จริง ซึ่งต้องรอราคาต้นทุนใน PO ของ ZORT
            (Phase 0 ยืนยันแล้วว่าตอนนี้ ZORT คืนราคามาเป็น 0 เกือบทุกแถว) */}
      </div>

      <div id="ov-intake"/>
      {/* ─── ของเข้าใหม่ 30 วัน (จากรายการซื้อ) — owner only ─── */}
      {role === 'owner' && recentIntake && (
        <div style={{marginBottom:20}}>
          <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:12,flexWrap:"wrap"}}>
            <span style={{fontSize:15,fontWeight:800,color:"#1f6f8b"}}>📥 ของเข้าใหม่ 30 วัน</span>
            {/* บล็อกนี้ยึด "30 วันล่าสุด" เสมอ ไม่ขยับตามเดือนที่เลือกด้านบน — ต้องบอกให้ชัด
                ไม่งั้นกด มิ.ย./ก.ค. แล้วเห็นตัวเลขเท่าเดิมจะนึกว่าตัวกรองพัง (เคารพเฉพาะตัวกรองหมวด) */}
            <span style={{fontSize:11,color:"var(--muted)",fontWeight:500}}>
              จากรายการซื้อ (PO) · <b>30 วันล่าสุดเสมอ ไม่ขึ้นกับเดือนที่เลือก</b>
              {selCat ? ` · หมวด ${selCat}` : ""}
            </span>
            {/* บันทึก PDF — เลือกวันเอง แยกหน้าตามซัพพลายเออร์ (ใช้ purchases ทั้งชุด ไม่ผูก selCat) */}
            <button className="no-print btn ghost" onClick={() => setIntakePdfOpen(true)}
                    style={{marginLeft:"auto",padding:"6px 12px",fontSize:12.5,fontWeight:700,display:"flex",alignItems:"center",gap:5}}>
              🖨️ <span>บันทึก PDF</span>
            </button>
          </div>
          <div style={{borderRadius:14,border:"1.5px solid #cfe3f0",overflow:"hidden",background:"linear-gradient(135deg,#f2f9fd,#eef6fb)"}}>
            {/* สรุปรวม */}
            <div style={{display:"flex",gap:20,flexWrap:"wrap",padding:"14px 18px",borderBottom:"1px solid #dcecf5"}}>
              <div>
                <div style={{fontSize:22,fontWeight:800,color:"#1f6f8b",lineHeight:1.1}}>{fmtN(recentIntake.nSku)}</div>
                <div style={{fontSize:11,color:"var(--muted)",marginTop:2}}>รายการ (SKU)</div>
              </div>
              <div>
                <div style={{fontSize:22,fontWeight:800,color:"#1f6f8b",lineHeight:1.1}}>{fmtN(recentIntake.totQty)}</div>
                <div style={{fontSize:11,color:"var(--muted)",marginTop:2}}>จำนวนชิ้นรวม</div>
              </div>
              {/* มูลค่าซื้อรวม: โชว์ต่อเมื่อมีราคาครบทุกรายการ ไม่งั้นเลขจะดูเหมือนจริงแต่ต่ำกว่ามาก
                  (ก.ค. 2026: 38 จาก 39 รายการไม่มีราคาใน PO → เคยโชว์ "฿1") */}
              <div>
                {recentIntake.costComplete ? (
                  <>
                    <div style={{fontSize:22,fontWeight:800,color:"#1f6f8b",lineHeight:1.1}}>{fmtB(recentIntake.totCost)}</div>
                    <div style={{fontSize:11,color:"var(--muted)",marginTop:2}}>มูลค่าซื้อรวม</div>
                  </>
                ) : (
                  <>
                    <div style={{fontSize:22,fontWeight:800,color:"#b98900",lineHeight:1.1}}>—</div>
                    <div style={{fontSize:11,color:"#b98900",marginTop:2,fontWeight:600}}>
                      มูลค่าซื้อรวม · ไม่มีราคาใน PO {recentIntake.nPriced > 0 ? `(${recentIntake.nPriced}/${recentIntake.nSku} รายการเท่านั้นที่มี)` : ""}
                    </div>
                  </>
                )}
              </div>
            </div>
            {!recentIntake.costComplete && (
              <div style={{padding:"8px 18px",background:"#fff8e6",borderBottom:"1px solid #f0e2bd",
                           fontSize:11.5,color:"#7a5c00",lineHeight:1.5}}>
                💡 ราคาต่อหน่วยไม่ได้ถูกกรอกไว้ในใบสั่งซื้อ (PO) ฝั่ง ZORT — กรอกราคาใน ZORT
                แล้วยอดนี้จะขึ้นเองอัตโนมัติ
              </div>
            )}
            {/* รายการ (เลื่อนดูได้ · แตะเพื่อดูรูป+รายละเอียด) */}
            <div style={{maxHeight:360,overflowY:"auto"}}>
              {recentIntake.items.map((g, i) => {
                const prod = prodBySku.get(g.sku);
                const img = prod && prod.imageUrl;
                return (
                  <div key={g.sku} role="button" tabIndex={0}
                       onClick={() => prod && setOverviewModalP(prod)}
                       onKeyDown={e => { if (prod && (e.key==="Enter"||e.key===" ")) { e.preventDefault(); setOverviewModalP(prod); } }}
                       style={{display:"flex",alignItems:"center",gap:11,padding:"10px 18px",
                               borderTop:i===0?"none":"1px solid #e4eff6",
                               cursor: prod ? "pointer" : "default"}}>
                    {/* thumbnail */}
                    {img ? (
                      <div style={{width:44,height:44,borderRadius:9,flexShrink:0,border:"1px solid #dcecf5",
                                   backgroundImage:`url("${img}")`,backgroundSize:"cover",backgroundPosition:"center",backgroundColor:"#fafcf7"}}/>
                    ) : (
                      <div style={{width:44,height:44,borderRadius:9,flexShrink:0,border:"1px solid #dcecf5",
                                   background:"#eef4f8",display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,color:"#9db4c4"}}>📦</div>
                    )}
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontSize:13.5,fontWeight:700,color:"var(--text)",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{g.name || g.sku}</div>
                      <div style={{fontSize:11,color:"var(--muted)",display:"flex",gap:6,flexWrap:"wrap",marginTop:2}}>
                        <span style={{fontFamily:"monospace"}}>{g.sku}</span>
                        {g.suppliers.length > 0 && <span>· {g.suppliers.join(", ")}</span>}
                      </div>
                    </div>
                    <div style={{textAlign:"right",flexShrink:0}}>
                      <div style={{fontSize:14,fontWeight:800,color:"#1f7f44"}}>+{fmtN(g.qty)}</div>
                      <div style={{fontSize:10.5,color:"var(--muted)",marginTop:2}}>{fmtIntakeDate(g.date)}</div>
                    </div>
                    {prod && <span style={{flexShrink:0,color:"#9db4c4",fontSize:16,marginLeft:2}}>›</span>}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <div id="ov-forecast"/>
      {/* ─── Forecast Tool (owner only) ─── */}
      {role === 'owner' && forecast && (
        <div style={{marginBottom: 20}}>
          <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:12}}>
            <span style={{fontSize:15,fontWeight:800,color:"var(--g-700)"}}>📈 Forecast Tool</span>
            <span style={{fontSize:11,color:"var(--muted)",fontWeight:500}}>
              พยากรณ์จากข้อมูล {forecast.basedOn} เดือนเต็มล่าสุด · Linear Regression
            </span>
            <span style={{
              fontSize:10,fontWeight:700,padding:"2px 8px",borderRadius:20,
              background: forecast.r2 >= 0.7 ? "#e8f5e9" : forecast.r2 >= 0.4 ? "#fff8e1" : "#fdecea",
              color: forecast.r2 >= 0.7 ? "var(--g-700)" : forecast.r2 >= 0.4 ? "#a07417" : "var(--dang)",
            }}>
              R² {(forecast.r2 * 100).toFixed(0)}% {forecast.r2 >= 0.7 ? "✓ น่าเชื่อถือ" : forecast.r2 >= 0.4 ? "~ พอใช้" : "⚠ ข้อมูลน้อย"}
            </span>
          </div>

          <div className="row" style={{gridTemplateColumns:"1fr 1fr", gap:12, marginBottom:12}}>
            {/* Next Month card */}
            <div style={{
              borderRadius:14, padding:18,
              background:"linear-gradient(135deg,#f0f9f2,#e8f5e9)",
              border:"1.5px solid #a8d9b4",
            }}>
              <div style={{fontSize:11,fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:".06em",marginBottom:8}}>
                {forecast.isCurrentMonth
                  ? `ประมาณยอดขาย ${monthLabel(forecast.targetKey)} (ทั้งเดือน)`
                  : `ประมาณยอดขาย ${forecast.targetKey ? monthLabel(forecast.targetKey) : "เดือนหน้า"}`}
              </div>
              <div style={{display:"flex",alignItems:"flex-end",gap:12,flexWrap:"wrap"}}>
                <div>
                  <div style={{fontSize:26,fontWeight:800,color:"var(--g-700)",lineHeight:1.1}}>
                    {fmtB(forecast.nextMonthRev)}
                  </div>
                  <div style={{fontSize:11,color:"var(--muted)",marginTop:3}}>
                    ±{fmtB(forecast.revMAE)} จากเทรนด์
                  </div>
                </div>
                <div style={{
                  display:"flex",alignItems:"center",gap:4,
                  padding:"4px 10px",borderRadius:20,
                  background: forecast.revChangePct >= 0 ? "#c8e6c9" : "#ffcdd2",
                  color: forecast.revChangePct >= 0 ? "#1b5e20" : "#b71c1c",
                  fontSize:12,fontWeight:700,
                }}>
                  {forecast.revChangePct >= 0 ? "▲" : "▼"} {Math.abs(forecast.revChangePct).toFixed(1)}%
                  <span style={{fontWeight:400,fontSize:10,marginLeft:2}}>
                    vs {forecast.baseMonthKey ? monthLabel(forecast.baseMonthKey) : "เดือนก่อน"}
                  </span>
                </div>
              </div>
              <div style={{fontSize:12,color:"var(--muted)",marginTop:8}}>
                จำนวน ~{Math.round(forecast.nextMonthQty).toLocaleString()} ชิ้น
              </div>
            </div>

            {/* Next Week card */}
            {forecast.weekly ? (
              <div style={{
                borderRadius:14, padding:18,
                background:"linear-gradient(135deg,#f3f0f9,#ede8f5)",
                border:"1.5px solid #c5b8e0",
              }}>
                <div style={{fontSize:11,fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:".06em",marginBottom:8}}>
                  ประมาณยอดขาย 7 วันหน้า
                </div>
                <div style={{display:"flex",alignItems:"flex-end",gap:12,flexWrap:"wrap"}}>
                  <div>
                    <div style={{fontSize:26,fontWeight:800,color:"#5b3fa0",lineHeight:1.1}}>
                      {fmtB(forecast.weekly.rev)}
                    </div>
                    <div style={{fontSize:11,color:"var(--muted)",marginTop:3}}>
                      ~{Math.round(forecast.weekly.qty).toLocaleString()} ชิ้น
                    </div>
                  </div>
                  <div style={{
                    display:"flex",alignItems:"center",gap:4,
                    padding:"4px 10px",borderRadius:20,
                    background: forecast.weekly.changePct >= 0 ? "#e8eaf6" : "#ffcdd2",
                    color: forecast.weekly.changePct >= 0 ? "#283593" : "#b71c1c",
                    fontSize:12,fontWeight:700,
                  }}>
                    {forecast.weekly.changePct >= 0 ? "▲" : "▼"} {Math.abs(forecast.weekly.changePct).toFixed(1)}%
                    <span style={{fontWeight:400,fontSize:10,marginLeft:2}}>vs สัปดาห์นี้</span>
                  </div>
                </div>
                <div style={{fontSize:11,color:"var(--muted)",marginTop:8}}>
                  R² รายสัปดาห์ {(forecast.weekly.r2 * 100).toFixed(0)}%
                </div>
              </div>
            ) : (
              <div style={{
                borderRadius:14, padding:18,
                background:"#f8f8f8", border:"1.5px dashed var(--bdr)",
                display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",
                color:"var(--muted)", fontSize:12, gap:6,
              }}>
                <span style={{fontSize:22}}>📅</span>
                <span style={{fontWeight:600}}>ยังไม่มีข้อมูลรายวัน</span>
                <span style={{fontSize:11}}>อัปโหลด dailySales เพื่อดู Forecast รายสัปดาห์</span>
              </div>
            )}
          </div>

          {/* Trend chart: historical + forecast */}
          <Card title={`แนวโน้ม + Forecast ${forecast.targetKey ? monthLabel(forecast.targetKey) : "เดือนหน้า"}`}
                sub="เส้นประ = ค่าพยากรณ์ | เส้นทึบ = Trend Line · คิดจากเดือนที่จบแล้วเท่านั้น">
            {rechartsReady ? <ResponsiveContainer width="100%" height={220}>
              <LineChart data={forecast.chartData} margin={{top:6,right:16,bottom:6,left:0}}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2eadd" vertical={false}/>
                <XAxis dataKey="label" tick={{fontSize:11,fill:"#5b6b5e"}} tickLine={false} axisLine={false}/>
                <YAxis tick={{fontSize:10,fill:"#94a194"}} tickLine={false} axisLine={false}
                       tickFormatter={v => v>=1e6?`${(v/1e6).toFixed(1)}M`:v>=1e3?`${(v/1e3).toFixed(1)}K`:String(v)}/>
                <Tooltip formatter={(v,n) => [fmtB(v), n==="actual"?"ยอดจริง":n==="trend"?"Trend Line":"Forecast"]}/>
                <Line type="monotone" dataKey="actual" stroke="var(--g-500)" strokeWidth={2.5}
                      dot={{r:3,fill:"var(--g-500)"}} connectNulls={false} name="actual"/>
                <Line type="monotone" dataKey="trend" stroke="#94a3b8" strokeWidth={1.5}
                      dot={false} strokeDasharray="4 3" name="trend"/>
                <Line type="monotone" dataKey="forecast" stroke="#7c3aed" strokeWidth={2.5}
                      dot={{r:5,fill:"#7c3aed",strokeWidth:2,stroke:"#fff"}}
                      strokeDasharray="6 3" name="forecast"/>
              </LineChart>
            </ResponsiveContainer> : <ChartLoading height={220}/>}
          </Card>
        </div>
      )}

      <div id="ov-yoy"/>
      {/* ── เทียบปีต่อปี (YoY) — seasonality/เทศกาล ── */}
      {yoy.years.length >= 2 && (
        <Card title="📅 เทียบยอดขายปีต่อปี"
              sub="เดือนเดียวกัน แต่ละปีขายเท่าไร — ใช้วางแผนสั่งของก่อนเทศกาล (ตรุษจีน เช็งเม้ง วันแม่ ปีใหม่)"
              style={{marginBottom: 20}}>
          {yoySummary && (
            <div style={{display:"flex", gap:8, flexWrap:"wrap", marginBottom:12}}>
              <div style={{
                display:"flex", alignItems:"center", gap:6, padding:"7px 12px", borderRadius:10,
                background: yoySummary.pct == null ? "var(--g-50)"
                          : yoySummary.pct >= 0 ? "var(--g-50)" : "var(--dang-t)",
                border: "1px solid " + (yoySummary.pct == null ? "var(--bdr)"
                          : yoySummary.pct >= 0 ? "var(--g-200)" : "#f3c1b8"),
                fontSize:12.5,
              }}>
                <b>{yoySummary.monthTh} {yoySummary.cur}</b>
                <span>{fmtB(yoySummary.curRev)}</span>
                <span style={{color:"var(--muted)"}}>· ปีก่อน {yoySummary.prevRev != null ? fmtB(yoySummary.prevRev) : "—"}</span>
                {yoySummary.pct != null && (
                  <b style={{color: yoySummary.pct >= 0 ? "var(--g-600)" : "var(--dang)"}}>
                    {yoySummary.pct >= 0 ? "▲" : "▼"}{Math.abs(yoySummary.pct).toFixed(0)}%
                  </b>
                )}
              </div>
              {yoySummary.nextPrevRev != null && yoySummary.nextPrevRev > 0 && (
                <div style={{
                  display:"flex", alignItems:"center", gap:6, padding:"7px 12px", borderRadius:10,
                  background:"var(--info-t)", border:"1px solid #bcdce8", fontSize:12.5,
                }}>
                  <span>📦</span>
                  <span>เดือน<b>{yoySummary.nextMonthTh}</b> ปีที่แล้วขายได้ <b>{fmtB(yoySummary.nextPrevRev)}</b> — เตรียมสั่งของล่วงหน้า</span>
                </div>
              )}
            </div>
          )}
          {rechartsReady ? <ResponsiveContainer width="100%" height={260}>
            <LineChart data={yoy.rows} margin={{top:6,right:16,bottom:6,left:0}}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2eadd" vertical={false}/>
              <XAxis dataKey="label" tick={{fontSize:11,fill:"#5b6b5e"}} tickLine={false} axisLine={false}/>
              <YAxis tick={{fontSize:10,fill:"#94a194"}} tickLine={false} axisLine={false}
                     tickFormatter={v => v>=1e6?`${(v/1e6).toFixed(1)}M`:v>=1e3?`${(v/1e3).toFixed(1)}K`:String(v)}/>
              <Tooltip formatter={(v,n) => [fmtB(v), n]}/>
              <Legend wrapperStyle={{fontSize:11}} iconType="circle" iconSize={8}/>
              {yoy.years.slice(-3).map((y, i, arr) => (
                <Line key={y} type="monotone" dataKey={"y"+y} name={"ปี "+y}
                      stroke={i === arr.length-1 ? "var(--g-600)" : i === arr.length-2 ? "#a07417" : "#94a3b8"}
                      strokeWidth={i === arr.length-1 ? 2.5 : 1.8}
                      strokeDasharray={i === arr.length-1 ? undefined : "5 3"}
                      dot={{r:3}} connectNulls={false}/>
              ))}
            </LineChart>
          </ResponsiveContainer> : <ChartLoading height={260}/>}
        </Card>
      )}

      <div id="ov-charts" className="row row-12-5" style={{marginBottom: 20}}>
        <Card title={
          range === 'day' ? "ยอดขายรายวัน · แยกหมวด" :
          range === 'month' ? (hasDailyData && selMonthDailySeries.length > 0
            ? `ยอดขายรายวัน · ${activeMonth ? monthLabel(activeMonth) : ''}`
            : `ยอดขายรายเดือน · ${activeMonth ? monthLabel(activeMonth) : ''}`)
          : range === 'quarter' ? `ยอดขายรายเดือน · ${selQuarter ? OV_QUARTERS.find(q=>q.n===selQuarter).label : ''}`
          : "แนวโน้มยอดขายรายเดือน · แยกหมวด"}
              sub={range === 'month' && hasDailyData && selMonthDailySeries.length > 0
                ? `${selMonthDailySeries.length} วัน · แท่งซ้อน Top 6 หมวด`
                : 'แท่งซ้อน — Top 6 หมวด + อื่นๆ'}>
          {range === 'day' && !hasDailyData ? (
            <Empty icon={I.upload} title="ยังไม่มีข้อมูลรายวัน"
                   sub="อัปโหลด dailySales*.xlsx ในหน้าอัปโหลด แล้วกลับมาดูที่นี่"/>
          ) : (
            rechartsReady ? <ResponsiveContainer width="100%" height={300}>
              <BarChart data={stackedSeries} margin={{top:6,right:8,bottom:6,left:0}}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2eadd" vertical={false}/>
                <XAxis dataKey="label" tick={{fontSize:11, fill:"#5b6b5e"}} tickLine={false} axisLine={false}/>
                <YAxis tick={{fontSize:10, fill:"#94a194"}} tickLine={false} axisLine={false}
                       tickFormatter={v => v>=1e6?`${(v/1e6).toFixed(1)}M`:v>=1e3?`${(v/1e3).toFixed(1)}K`:v}/>
                <Tooltip formatter={(v,n) => [fmtB(v), n]}/>
                <Legend wrapperStyle={{fontSize:11}} iconType="circle" iconSize={8}/>
                {topCats.map((c) => (
                  <Bar key={c} dataKey={c} stackId="a" fill={catColor(c, allCats)} />
                ))}
                <Bar dataKey="อื่นๆ" stackId="a" fill="#c9d6bf" />
              </BarChart>
            </ResponsiveContainer> : <ChartLoading height={300}/>
          )}
        </Card>

        <Card title="สัดส่วนยอดขายตามหมวด"
              sub={`${catShare.length} หมวด · ` + (
                range==='year' ? (selYear ? `ปี ${selYear}` : "ทั้งปี")
                : range==='day' ? `${days.length} วันล่าสุด`
                : range==='quarter' ? (selQuarter ? `${OV_QUARTERS.find(q=>q.n===selQuarter).label} ปี ${pickerYear}` : "เลือกไตรมาส")
                : (activeMonth ? monthLabel(activeMonth) : "เดือนล่าสุด"))}>
          <div style={{display:"flex",alignItems:"center",gap:16}}>
            {rechartsReady ? <ResponsiveContainer width={160} height={200}>
              <PieChart>
                <Pie data={catPieData} dataKey="rev" nameKey="cat"
                     cx="50%" cy="50%" innerRadius={45} outerRadius={75} paddingAngle={1.5}>
                  {catPieData.map((c) => <Cell key={c.cat} fill={c.color}/>)}
                </Pie>
                <Tooltip formatter={(v,n) => [fmtB(v) + ` (${(v/(catTotalRev||1)*100).toFixed(1)}%)`, n]}/>
              </PieChart>
            </ResponsiveContainer> : <ChartLoading height={200}/>}
            <div style={{flex:1, overflowY:"auto", maxHeight:230}}>
              {catShare.map((c) => {
                const pct = (c.rev / (catTotalRev||1) * 100).toFixed(1);
                return (
                  <div key={c.cat} style={{display:"flex",alignItems:"center",gap:8,padding:"5px 0",fontSize:12}}>
                    <span style={{width:10,height:10,borderRadius:3,background:c.color,flexShrink:0}}/>
                    <span style={{flex:1, overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{c.cat}</span>
                    <span style={{color:"var(--light)",fontSize:11,whiteSpace:"nowrap"}}>{fmtB(c.rev)}</span>
                    <span style={{fontWeight:600, color:"var(--muted)",minWidth:42,textAlign:"right"}}>{pct}%</span>
                  </div>
                );
              })}
              {catShare.length === 0 && <div style={{fontSize:12,color:"var(--muted)",padding:"8px 0"}}>ไม่มีข้อมูล</div>}
            </div>
          </div>
        </Card>
      </div>

      <div id="ov-cmp"/>
      {/* ─── Monthly Comparison Chart ─── */}
      {months.length >= 2 && role === 'owner' && (
        <div style={{marginBottom:20}}>
          <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:10,flexWrap:'wrap'}}>
            <span style={{fontSize:15,fontWeight:800,color:'var(--g-700)'}}>📊 เทียบยอดขายรายเดือน</span>
            <span style={{fontSize:11,color:'var(--muted)'}}>เลือกเดือนที่ต้องการเปรียบเทียบ (สูงสุด 6)</span>
            <button onClick={() => setShowCmp(v => !v)}
              style={{marginLeft:'auto',fontSize:11,padding:'4px 12px',borderRadius:12,
                      border:'1.5px solid var(--bdr)',fontFamily:'inherit',cursor:'pointer',
                      background: showCmp ? '#1b5e20' : '#fff',
                      color: showCmp ? '#fff' : 'var(--g-700)',fontWeight:600}}>
              {showCmp ? '▲ ซ่อน' : '▼ แสดงกราฟ'}
            </button>
          </div>

          {showCmp && (
            <>
              {/* Month multi-select chips */}
              <div style={{display:'flex',flexWrap:'wrap',gap:6,marginBottom:14}}>
                {months.map(m => {
                  const activeTargets = cmpSel.length > 0 ? cmpSel : months.slice(-Math.min(3,months.length));
                  const sel = activeTargets.includes(m);
                  return (
                    <button key={m} onClick={() => {
                      const base = cmpSel.length > 0 ? cmpSel : months.slice(-Math.min(3,months.length));
                      const next = base.includes(m)
                        ? base.filter(x => x !== m)
                        : [...base, m].slice(-6);
                      setCmpSel(next);
                    }}
                    style={{
                      padding:'5px 13px', borderRadius:16, cursor:'pointer',
                      fontFamily:'inherit', fontSize:11, fontWeight:700,
                      border:'1.5px solid ' + (sel ? '#1b5e20' : 'var(--bdr)'),
                      background: sel ? '#e8f5e9' : '#fff',
                      color: sel ? '#1b5e20' : 'var(--muted)',
                      transition:'background .1s,color .1s,border-color .1s',
                    }}>
                      {sel ? '✓ ' : ''}{monthLabel(m)}
                    </button>
                  );
                })}
                {cmpSel.length > 0 && (
                  <button onClick={() => setCmpSel([])}
                    style={{padding:'5px 13px',borderRadius:16,fontSize:11,fontWeight:600,
                            border:'1.5px solid var(--bdr)',background:'#fff',color:'var(--muted)',
                            cursor:'pointer',fontFamily:'inherit'}}>
                    ↩ รีเซ็ต
                  </button>
                )}
              </div>

              {/* Stacked bar — selected months comparison */}
              <Card title="ยอดขายตามหมวด · เทียบรายเดือน"
                    sub={`${cmpData.activeTargets.length} เดือน · แท่งซ้อน Top 5 หมวด`}>
                {rechartsReady ? <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={cmpData.bars} margin={{top:6,right:8,bottom:6,left:0}}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2eadd" vertical={false}/>
                    <XAxis dataKey="label" tick={{fontSize:12,fill:"#5b6b5e"}} tickLine={false} axisLine={false}/>
                    <YAxis tick={{fontSize:10,fill:"#94a194"}} tickLine={false} axisLine={false}
                           tickFormatter={v => v>=1e6?`${(v/1e6).toFixed(1)}M`:v>=1e3?`${(v/1e3).toFixed(1)}K`:v}/>
                    <Tooltip formatter={(v,n) => [fmtB(v), n]}/>
                    <Legend wrapperStyle={{fontSize:11}} iconType="circle" iconSize={8}/>
                    {cmpData.topCats.map(c => (
                      <Bar key={c} dataKey={c} stackId="a" fill={catColor(c, allCats)}/>
                    ))}
                    <Bar dataKey="อื่นๆ" stackId="a" fill="#c9d6bf"/>
                  </BarChart>
                </ResponsiveContainer> : <ChartLoading height={280}/>}
              </Card>

              {/* Line chart — total revenue trend across selected months */}
              <Card title="ยอดขายรวม · เส้นแนวโน้ม" sub="เปรียบเทียบ total revenue รายเดือน" style={{marginTop:12}}>
                {rechartsReady ? <ResponsiveContainer width="100%" height={200}>
                  <LineChart data={cmpData.bars} margin={{top:6,right:16,bottom:6,left:0}}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2eadd" vertical={false}/>
                    <XAxis dataKey="label" tick={{fontSize:11,fill:"#5b6b5e"}} tickLine={false} axisLine={false}/>
                    <YAxis tick={{fontSize:10,fill:"#94a194"}} tickLine={false} axisLine={false}
                           tickFormatter={v => v>=1e6?`${(v/1e6).toFixed(1)}M`:v>=1e3?`${(v/1e3).toFixed(1)}K`:v}/>
                    <Tooltip formatter={v => [fmtB(v), 'ยอดขายรวม']}/>
                    <Line type="monotone" dataKey="total"
                      stroke="var(--g-500)" strokeWidth={2.5}
                      dot={{r:5,fill:"var(--g-500)",stroke:"#fff",strokeWidth:2}}
                      name="ยอดรวม"/>
                  </LineChart>
                </ResponsiveContainer> : <ChartLoading height={200}/>}
              </Card>
            </>
          )}
        </div>
      )}

      <div id="ov-mto"/>
      {/* MTO Section */}
      {mtoGroups && mtoGroups.length > 0 && (
        <Card title="🎨 งานจัดพิเศษ (Made to Order)" sub={`${mtoGroups.length} ประเภท · ไม่นับสต๊อก`} style={{marginBottom: 20}}>
          <div className="row" style={{gridTemplateColumns:"repeat(auto-fill, minmax(220px, 1fr))"}}>
            {mtoGroups.map(g => (
              <div key={g.base} style={{
                padding:14, borderRadius:12,
                background:"linear-gradient(180deg, #f3eef9, #fff)",
                border:"1px solid #d8c8e8"
              }}>
                <div style={{fontSize:10,fontWeight:700,color:"#705d96",textTransform:"uppercase",letterSpacing:".06em"}}>MTO</div>
                <div style={{fontSize:14,fontWeight:700,marginTop:4,marginBottom:8,lineHeight:1.3}}>{g.base}</div>
                <div style={{display:"flex",alignItems:"flex-end",justifyContent:"space-between"}}>
                  <div>
                    <div style={{fontSize:10,color:"var(--muted)"}}>{g.variants.length} แบบ · {fmtN(g.totalQty)} ชิ้น</div>
                  </div>
                  {role === "owner" && <div style={{fontSize:16,fontWeight:800,color:"#705d96"}}>{fmtB(g.totalRev)}</div>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div id="ov-top10"/>
      <Card title={`Top 10 สินค้าขายดี · ${periodInfo.tag} (ไม่รวม MTO)`}
            sub={`เรียงตามรายได้ · ${periodInfo.label}`}
            action={null}>
        <div style={{overflowX:"auto"}}>
          <table className="t">
            <thead><tr>
              <th style={{width:42}}>#</th>
              <th>สินค้า</th>
              {!mobile && <th style={{width:100}}>หมวด</th>}
              <th className="num" style={{width:mobile?58:90}}>ขาย</th>
              {role === "owner" && <th className="num" style={{width:mobile?72:110}}>รายได้</th>}
              <th className="num" style={{width:mobile?56:80}}>คงเหลือ</th>
              {!mobile && <th style={{width:120}}>แนวโน้ม 5 เดือน</th>}
            </tr></thead>
            <tbody>
              {topSellers.map((p, i) => (
                <tr key={p.sku} style={{cursor:"pointer"}} onClick={() => setOverviewModalP(p)}>
                  <td style={{color:"var(--light)",fontWeight:700}}>{i+1}</td>
                  <td>
                    <div style={{display:"flex",alignItems:"center",gap:10}}>
                      <div style={{position:"relative",flexShrink:0}}>
                        {p.imageUrl ? (
                          <div style={{width:36,height:36,borderRadius:6,
                                       backgroundImage:`url("${p.imageUrl}")`,
                                       backgroundSize:"contain",backgroundPosition:"center",
                                       backgroundRepeat:"no-repeat",backgroundColor:"#fff",
                                       border:"1px solid var(--bdr)"}}/>
                        ) : (
                          <div style={{width:36,height:36,borderRadius:6,
                                       background:p.color?p.color.hex+"33":"var(--g-50)",
                                       border:p.color?`2px solid ${p.color.hex}`:"1px solid var(--bdr)"}}/>
                        )}
                        {p.imageUrl && p.color && (
                          <span style={{position:"absolute",bottom:2,right:2,width:9,height:9,
                                        borderRadius:"50%",background:p.color.hex,
                                        border:"1.5px solid #fff",boxShadow:"0 1px 3px rgba(0,0,0,.3)"}}/>
                        )}
                      </div>
                      <div>
                        <span className="skucode" style={{fontSize:10}}>{p.sku}</span>
                        <div style={{fontWeight:500,marginTop:2}}>{p.name}</div>
                      </div>
                    </div>
                  </td>
                  {!mobile && (
                    <td>
                      <span style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:11.5,color:"var(--muted)"}}>
                        <span style={{width:7,height:7,borderRadius:"50%",background:catColor(p.cat, allCats)}}/>
                        {p.cat || "—"}
                      </span>
                    </td>
                  )}
                  <td className="num" style={{fontWeight:600}}>{fmtN(p._pQty)}</td>
                  {role === "owner" && <td className="num" style={{fontWeight:700,color:"var(--g-700)"}}>{fmtB(p._pRev)}</td>}
                  <td className="num" style={{color:stockQty(p)<=36?"var(--dang)":"var(--muted)"}}>{fmtN(stockQty(p))}</td>
                  {!mobile && (
                    <td style={{padding:"4px 10px"}}>
                      <div style={{width:100}}>
                        <Sparkline values={(p.monthly||[]).map(m=>m.sales)}
                                   color={catColor(p.cat, allCats)} height={22}/>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div id="ov-topcat"/>
      {/* Top sellers per category */}
      <Card title={`🏆 Top 10 ขายดี · แยกตามหมวด · ${periodInfo.tag}`}
            sub={`ขายดีในช่วง ${periodInfo.label} · กดที่สินค้าเพื่อดูรายละเอียด`}
            style={{marginTop:20}}
            action={
              <button onClick={exportTop10Images} disabled={!!exportProgress}
                      style={{fontSize:12,padding:"6px 12px",borderRadius:8,
                              background:exportProgress?"var(--g-100)":"var(--g-700)",
                              color:exportProgress?"var(--muted)":"#fff",
                              border:"none",cursor:exportProgress?"default":"pointer",
                              fontFamily:"inherit",fontWeight:600,whiteSpace:"nowrap"}}>
                {exportProgress ? "⏳ กำลัง Export..." : "📥 Export รูป"}
              </button>
            }>
        <div className="row" style={{gridTemplateColumns:"repeat(auto-fill, minmax(320px, 1fr))"}}>
          {topByCategory.map((g, i) => {
            const cc = catColor(g.cat, allCats);
            return (
              <div key={g.cat} id={`top10-cat-${i}`} style={{
                border:"1px solid var(--bdr)", borderRadius:12,
                background:"#fafcf7", overflow:"hidden",
              }}>
                <div style={{
                  display:"flex",alignItems:"center",gap:8,
                  padding:"10px 14px",
                  background:cc+"15", borderBottom:`2px solid ${cc}`,
                }}>
                  <span style={{width:10,height:10,borderRadius:"50%",background:cc}}/>
                  <span style={{flex:1, fontSize:13, fontWeight:700}}>{g.cat}</span>
                  {role === "owner" && <span style={{fontSize:11, fontWeight:600, color:cc}}>{fmtB(g.totalRev)}</span>}
                </div>
                <div data-top10scroll="">
                  {g.products.map((p, i) => (
                    <button key={p.sku} onClick={() => setOverviewModalP(p)}
                            style={{
                              display:"flex",alignItems:"center",gap:8,
                              width:"100%", padding:"5px 10px",
                              background:"transparent", border:"none",
                              borderBottom:"1px solid var(--bdr)",
                              cursor:"pointer", textAlign:"left",
                              fontFamily:"inherit",
                              transition:"background .12s",
                            }}
                            onMouseEnter={e=>e.currentTarget.style.background="#fff"}
                            onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                      <span style={{
                        width:18, fontSize:11, fontWeight:800, flexShrink:0, textAlign:"center",
                        color: i<3 ? cc : "var(--light)",
                      }}>
                        {i===0?"🥇":i===1?"🥈":i===2?"🥉":`#${i+1}`}
                      </span>
                      <div style={{position:"relative",flexShrink:0}}>
                        {p.imageUrl ? (
                          <div style={{width:30,height:30,borderRadius:6,
                                       backgroundImage:`url("${p.imageUrl}")`,
                                       backgroundSize:"contain",backgroundPosition:"center",
                                       backgroundRepeat:"no-repeat",backgroundColor:"#fff",
                                       border:"1px solid var(--bdr)"}}/>
                        ) : (
                          <div style={{width:30,height:30,borderRadius:6,
                                       background: p.color ? p.color.hex+"33" : "var(--g-50)",
                                       border: p.color ? `2px solid ${p.color.hex}` : "1px solid var(--bdr)"}}/>
                        )}
                        {p.imageUrl && p.color && (
                          <span style={{position:"absolute",bottom:1,right:1,width:8,height:8,
                                        borderRadius:"50%",background:p.color.hex,
                                        border:"1.5px solid #fff",boxShadow:"0 1px 3px rgba(0,0,0,.3)"}}/>
                        )}
                      </div>
                      <div style={{flex:1, minWidth:0}}>
                        <div style={{fontSize:11.5, fontWeight:600,
                                     overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}>
                          {p.name}
                        </div>
                        <div style={{fontSize:9.5, color:"var(--muted)"}}>
                          {fmtN(p._pQty)} ชิ้น · คงเหลือ {fmtN(stockQty(p))}
                        </div>
                      </div>
                      {role === "owner" && <div style={{fontSize:11.5, fontWeight:700, color:"var(--g-700)", flexShrink:0}}>
                        {fmtB(p._pRev)}
                      </div>}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <div id="ov-movers"/>
      {/* ── Movers: มาแรง / ตก (เดือนล่าสุด vs เดือนก่อน) ── */}
      {(momMovers.risers.length > 0 || momMovers.fallers.length > 0) && (
        <Card title="📊 สินค้ามาแรง · ตก"
              sub={momMovers.cur ? `เทียบ ${monthLabel(momMovers.cur)} กับ ${monthLabel(momMovers.prev)}` : ""}
              style={{marginTop:20}}>
          <div className="row" style={{gridTemplateColumns:"repeat(auto-fit, minmax(300px, 1fr))"}}>
            {[{ title:"📈 มาแรง", list:momMovers.risers, cc:"#1f7f44" },
              { title:"📉 ตกลง",  list:momMovers.fallers, cc:"#c0392b" }].map(col => (
              <div key={col.title} style={{border:"1px solid var(--bdr)",borderRadius:12,overflow:"hidden",background:"#fff"}}>
                <div style={{padding:"10px 14px",fontWeight:700,fontSize:13,
                             background:col.cc+"12",borderBottom:`2px solid ${col.cc}`}}>{col.title}</div>
                <div>
                  {col.list.length === 0
                    ? <div style={{padding:"16px",fontSize:12,color:"var(--muted)"}}>—</div>
                    : col.list.map(r => (
                        <MiniRow key={r.p.sku} p={r.p} allCats={allCats}
                          onClick={()=>setOverviewModalP(r.p)}
                          secondary={`${fmtN(r.prevQty)} → ${fmtN(r.curQty)} ชิ้น`}
                          right={<DeltaBadge pct={r.pct} isNew={r.isNew}/>}
                          primary={role==="owner" ? `${r.delta>0?"+":""}${fmtB(r.delta)}` : null}/>
                      ))}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div id="ov-velocity"/>
      {/* ── Velocity: สต๊อกพอขายกี่วัน ── */}
      {(velocity.reorder.length > 0 || velocity.overstock.length > 0) && (
        <Card title="⏱️ ความเร็วการขาย · สต๊อกพอกี่วัน"
              sub={`อิงยอดขายเฉลี่ย ${velocity.n} เดือนล่าสุด`}
              style={{marginTop:20}}>
          <div className="row" style={{gridTemplateColumns:"repeat(auto-fit, minmax(300px, 1fr))"}}>
            {[{ title:"🔴 ควรสั่งเพิ่ม (< 21 วัน)", list:velocity.reorder, cc:"#c0392b", warn:true },
              { title:"🟡 สต๊อกค้างนาน (> 120 วัน)", list:velocity.overstock, cc:"#a07417", warn:false }].map(col => (
              <div key={col.title} style={{border:"1px solid var(--bdr)",borderRadius:12,overflow:"hidden",background:"#fff"}}>
                <div style={{padding:"10px 14px",fontWeight:700,fontSize:13,
                             background:col.cc+"12",borderBottom:`2px solid ${col.cc}`}}>{col.title}</div>
                <div style={{maxHeight:360,overflowY:"auto"}}>
                  {col.list.length === 0
                    ? <div style={{padding:"16px",fontSize:12,color:"var(--muted)"}}>—</div>
                    : col.list.map(r => (
                        <MiniRow key={r.p.sku} p={r.p} allCats={allCats}
                          onClick={()=>setOverviewModalP(r.p)}
                          secondary={`คงเหลือ ${fmtN(r.stock)} · ขาย ~${r.perDay>=1?Math.round(r.perDay):r.perDay.toFixed(1)}/วัน`}
                          right={<span style={{fontSize:12,fontWeight:800,color:col.cc}}>
                                   {isFinite(r.daysLeft) ? `${Math.round(r.daysLeft)} วัน` : "—"}
                                 </span>}
                          primary={null}/>
                      ))}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div id="ov-abc"/>
      {/* ── ABC / Pareto ── */}
      {abc.n > 0 && (
        <Card title="🎯 ABC · สินค้ากลุ่มไหนทำรายได้หลัก"
              sub="A = 80% แรกของรายได้ · B = 80–95% · C = ที่เหลือ · กดที่กลุ่มเพื่อดูรายการสินค้า"
              style={{marginTop:20}}>
          <div className="row" style={{gridTemplateColumns:"repeat(auto-fit, minmax(180px, 1fr))"}}>
            {[{ cls:"A", label:"กลุ่ม A · ดาวเด่น", cc:"#1f7f44", desc:"โฟกัส อย่าให้ขาด" },
              { cls:"B", label:"กลุ่ม B · รอง",     cc:"#a07417", desc:"เฝ้าดูแนวโน้ม" },
              { cls:"C", label:"กลุ่ม C · หาง",     cc:"#9aa0a6", desc:"ทบทวน/ลดสต๊อก" }].map(g => {
              const share = abc.total>0 ? abc.rev[g.cls]/abc.total : 0;
              return (
                <button key={g.cls} onClick={()=>setAbcModalCls(g.cls)}
                        style={{border:`1px solid ${g.cc}44`,borderRadius:12,padding:14,textAlign:"left",
                                cursor:"pointer",fontFamily:"inherit",
                                background:`linear-gradient(180deg, ${g.cc}10, #fff)`}}>
                  <div style={{display:"flex",alignItems:"center",gap:8}}>
                    <span style={{width:30,height:30,borderRadius:8,background:g.cc,color:"#fff",
                                  display:"flex",alignItems:"center",justifyContent:"center",
                                  fontWeight:800,fontSize:15}}>{g.cls}</span>
                    <div style={{fontSize:12,fontWeight:700,flex:1}}>{g.label}</div>
                    <span style={{fontSize:11,color:g.cc,fontWeight:700}}>ดู ›</span>
                  </div>
                  <div style={{display:"flex",alignItems:"baseline",gap:6,marginTop:10}}>
                    <span style={{fontSize:24,fontWeight:800,color:g.cc}}>{abc.counts[g.cls]}</span>
                    <span style={{fontSize:11,color:"var(--muted)"}}>รายการ</span>
                  </div>
                  <div style={{height:6,borderRadius:4,background:g.cc+"22",marginTop:8,overflow:"hidden"}}>
                    <div style={{height:"100%",width:`${Math.round(share*100)}%`,background:g.cc}}/>
                  </div>
                  <div style={{fontSize:10.5,color:"var(--muted)",marginTop:6}}>
                    {role==="owner" ? `${fmtB(abc.rev[g.cls])} · ` : ""}{Math.round(share*100)}% ของรายได้
                  </div>
                  <div style={{fontSize:10.5,color:g.cc,fontWeight:600,marginTop:4}}>{g.desc}</div>
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {/* ── ABC drilldown modal: รายการสินค้าในกลุ่ม ── */}
      {abcModalCls && (() => {
        const meta = { A:{label:"กลุ่ม A · ดาวเด่น",cc:"#1f7f44"},
                       B:{label:"กลุ่ม B · รอง",cc:"#a07417"},
                       C:{label:"กลุ่ม C · หาง",cc:"#9aa0a6"} }[abcModalCls];
        const list = abc.groups[abcModalCls] || [];
        return (
          <div onClick={()=>setAbcModalCls(null)}
               style={{position:"fixed",inset:0,background:"rgba(0,0,0,.45)",zIndex:1000,
                       display:"flex",alignItems:"flex-end",justifyContent:"center"}}>
            <div onClick={e=>e.stopPropagation()}
                 style={{background:"#fff",borderRadius:"16px 16px 0 0",width:"100%",maxWidth:640,
                         maxHeight:"82vh",display:"flex",flexDirection:"column",overflow:"hidden"}}>
              <div style={{padding:"14px 18px",borderBottom:`2px solid ${meta.cc}`,
                           display:"flex",alignItems:"center",gap:10}}>
                <span style={{width:30,height:30,borderRadius:8,background:meta.cc,color:"#fff",
                              display:"flex",alignItems:"center",justifyContent:"center",
                              fontWeight:800}}>{abcModalCls}</span>
                <div style={{flex:1}}>
                  <div style={{fontWeight:800,fontSize:14}}>{meta.label}</div>
                  <div style={{fontSize:11,color:"var(--muted)"}}>{list.length} รายการ · เรียงตามรายได้ทั้งปี</div>
                </div>
                <button onClick={()=>setAbcModalCls(null)}
                        style={{border:"none",background:"var(--g-50)",borderRadius:8,
                                width:32,height:32,cursor:"pointer",fontSize:16}}>✕</button>
              </div>
              <div style={{overflowY:"auto"}}>
                {list.map((p,i) => (
                  <MiniRow key={p.sku} p={p} allCats={allCats}
                    onClick={()=>{ setAbcModalCls(null); setOverviewModalP(p); }}
                    secondary={`${p.cat || "—"} · ขายรวม ${fmtN(p.soldQty)} ชิ้น`}
                    right={role==="owner"
                      ? <span style={{fontSize:12,fontWeight:700,color:meta.cc}}>{fmtB(p.soldRev)}</span>
                      : <span style={{fontSize:11,color:"var(--muted)"}}>#{i+1}</span>}
                    primary={`#${i+1}`}/>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      <div id="ov-dead"/>
      {/* ── Dead stock ── */}
      {deadStock.count > 0 && (
        <Card title="🧊 สต๊อกตาย · มีของแต่ไม่ขายเลย 2 เดือน"
              sub={`${deadStock.count} รายการ${role==="owner" ? ` · เงินจม ~${fmtB(deadStock.totalValue)}` : ""}`}
              style={{marginTop:20}}>
          <div style={{border:"1px solid var(--bdr)",borderRadius:12,overflow:"hidden",background:"#fff",maxHeight:420,overflowY:"auto"}}>
            {deadStock.list.map(r => (
              <MiniRow key={r.p.sku} p={r.p} allCats={allCats}
                onClick={()=>setOverviewModalP(r.p)}
                secondary={`${r.p.cat || "—"} · คงเหลือ ${fmtN(r.stock)} ชิ้น`}
                right={role==="owner"
                  ? <span style={{fontSize:12,fontWeight:700,color:"#1f6f8b"}}>{fmtB(r.value)}</span>
                  : <span style={{fontSize:11,color:"var(--muted)"}}>{fmtN(r.stock)} ชิ้น</span>}
                primary={null}/>
            ))}
          </div>
        </Card>
      )}

      {overviewModalP && <ProductModal p={overviewModalP} onClose={() => setOverviewModalP(null)} allCats={allCats}/>}
      {intakePdfOpen && <IntakePdfModal purchases={(data && data.purchases) || []} prodBySku={prodBySku} onClose={() => setIntakePdfOpen(false)}/>}
      {exportProgress && <ExportProgressOverlay {...exportProgress}/>}
      {exportReady && (
        <div onClick={closeExport} style={{position:'fixed',inset:0,zIndex:9999,background:'rgba(0,0,0,0.6)',display:'flex',alignItems:'center',justifyContent:'center',padding:16}}>
          <div onClick={e=>e.stopPropagation()} style={{background:'#fff',borderRadius:16,padding:16,maxWidth:440,width:'100%',maxHeight:'92vh',display:'flex',flexDirection:'column',gap:10}}>
            <div style={{fontSize:15,fontWeight:800,color:'var(--g-700)'}}>รูปพร้อมแล้ว 🎉</div>
            <div style={{fontSize:12,color:'var(--muted)',marginTop:-4}}>กด <b>บันทึกรูป</b> → แตะ "บันทึกรูปภาพ" · หรือ<b>กดค้างที่รูป</b>เพื่อเซฟเข้าเครื่อง</div>
            <div style={{overflowY:'auto',border:'1px solid var(--bdr)',borderRadius:10,background:'#f7faf6'}}>
              <img src={exportReady.url} alt="Top 10 ขายดี" style={{width:'100%',display:'block'}}/>
            </div>
            <div style={{display:'flex',gap:10}}>
              <button onClick={closeExport} style={{flex:'0 0 auto',padding:'12px 18px',borderRadius:10,border:'1px solid var(--bdr)',background:'#fff',color:'var(--muted)',fontWeight:700,fontFamily:'inherit',cursor:'pointer'}}>ปิด</button>
              <button onClick={saveTop10} style={{flex:1,padding:'12px 18px',borderRadius:10,border:'none',background:'var(--g-700)',color:'#fff',fontWeight:800,fontFamily:'inherit',cursor:'pointer',fontSize:15}}>💾 บันทึกรูป</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// CATEGORIES — All products + sort + gallery
// ─────────────────────────────────────────────────────────────────────
const SORT_OPTIONS = [
  { value: "sku",        label: "รหัสสินค้า (SKU)" },
  { value: "bestseller", label: "ขายดี" },
  { value: "revenue",    label: "รายได้สูง" },
  { value: "price-high", label: "ราคาแพง → ถูก" },
  { value: "price-low",  label: "ราคาถูก → แพง" },
  { value: "vendor",     label: "ตามร้าน (Supplier)" },
  { value: "color",      label: "ตามสี" },
  { value: "stock-low",  label: "สต๊อกน้อย → มาก" },
  { value: "stock-high", label: "สต๊อกมาก → น้อย" },
  { value: "name",       label: "ชื่อ A→Z" },
];

// Compare SKUs naturally: letters prefix → numeric color part → numeric sequence part
// e.g. RT09050 → ["RT", 9, 50]  so RT09050 < RT09100 < RT10001
function compareSku(a, b) {
  const parse = (sku) => {
    if (!sku) return ["", 9999, 9999];
    const m = String(sku).match(/^([A-Za-z]+)(\d{2})(\d+)$/);
    if (m) return [m[1].toUpperCase(), parseInt(m[2], 10), parseInt(m[3], 10)];
    return [String(sku).toUpperCase(), 9999, 9999];
  };
  const [pa, ca, sa] = parse(a.sku);
  const [pb, cb, sb] = parse(b.sku);
  return pa.localeCompare(pb) || ca - cb || sa - sb;
}

const COLOR_ORDER = ["แดง","ส้ม","เหลือง","เขียว","ฟ้า","น้ำเงิน","ม่วง","ชมพู","ขาว","ครีม","น้ำตาล","ทอง","เงิน","ดำ","บานเย็น","มิ้นต์","พีช","เบจ"];

const CAT_EMOJI = {
  "Realtouch":                 "🌷",
  "ดอกไม้":                   "🌸",
  "บูช":                      "💐",
  "ไม้แซม":                   "🌾",
  "ดอกหญ้า":                  "🌼",
  "ใบ":                       "🍃",
  "ใบบูช":                    "🌿",
  "ใบไม้แขวน":                "🍂",
  "กิ่งไม้":                  "🪵",
  "กุหลาบหิน":                "🌵",
  "ต้นไม้":                   "🌳",
  "แจกันแก้ว":                "🏺",
  "เรซิ่น":                   "🎨",
  "Made to Order จัดแบบพิเศษ":"🎁",
};

// ⭐ หมวดที่ "ใช้ร่วมกันทั้งร้าน" — ไม่มีใครเป็นเจ้าภาพคนเดียว
// เครื่องมือมอบหมายดาวฝั่ง GAS ข้ามหมวดที่มีคนอ้างสิทธิ์เกิน 1 คนทั้งหมวด (1 สินค้า = 1 คนดูแล)
// → หมวดพวกนี้จะไม่มี SKU ไหนถูกกดดาวเลย ทั้งที่ทุกคนต้องหยิบ/สั่งของพวกนี้อยู่ทุกวัน
// ⚠️ ถ้าไม่ยกเว้นไว้ โหมด "⭐ ของฉัน" จะกลืนหมวดพวกนี้หายไปทั้งดุ้น = พนักงานที่เปิดโหมดนี้ค้างไว้
//    เข้าไม่ถึงของใช้ร่วมกันเลยโดยไม่มีอะไรบอกว่าทำไมหาไม่เจอ
// ⚠️ เทียบแบบตัดช่องว่าง/ตัวพิมพ์/zero-width ก่อนเสมอ (หลักเดียวกับ productOwnerNormKey_ ฝั่ง .gs)
//    ชื่อหมวดในชีตเว้นวรรคไม่คงที่ — เทียบตรงตัวแล้วพลาดคือหมวดหายจากเมนูเงียบ ๆ ไม่มี error ให้เห็น
const SHARED_CATS = ["อุปกรณ์สำนักงาน", "ของตกแต่ง"];
const sharedCatKey_ = (c) => String(c == null ? "" : c).replace(/[\s\u200B-\u200D\uFEFF]/g, "").toLowerCase();
const SHARED_CAT_KEYS = SHARED_CATS.map(sharedCatKey_);
const isSharedCat = (c) => SHARED_CAT_KEYS.indexOf(sharedCatKey_(c)) >= 0;

const COLOR_MAP = {
  // ── base ──────────────────────────────────────────────────────────────────
  "บานเย็น":     { name:"บานเย็น",    hex:"#a82a6a", en:"Magenta" },
  "มิ้นต์":      { name:"มิ้นต์",     hex:"#9adcc1", en:"Mint" },
  "พีช":         { name:"พีช",        hex:"#e8b4a0", en:"Peach" },
  "ครีม":        { name:"ครีม",       hex:"#f0e2c0", en:"Cream" },
  "เบจ":         { name:"เบจ",        hex:"#d4bc94", en:"Beige" },
  "ทอง":         { name:"ทอง",        hex:"#c89030", en:"Gold" },
  "เงิน":        { name:"เงิน",       hex:"#bcbcbc", en:"Silver" },
  "ขาว":         { name:"ขาว",        hex:"#f4f4f4", en:"White" },
  "ดำ":          { name:"ดำ",         hex:"#2a2a2a", en:"Black" },
  // ── น้ำเงิน ────────────────────────────────────────────────────────────────
  "น้ำเงินเข้ม": { name:"น้ำเงินเข้ม", hex:"#1c3060", en:"NavyDark" },
  "น้ำเงินอ่อน": { name:"น้ำเงินอ่อน", hex:"#7096d0", en:"NavyLight" },
  "น้ำเงิน":     { name:"น้ำเงิน",    hex:"#2e4d8f", en:"Navy" },
  // ── น้ำตาล ────────────────────────────────────────────────────────────────
  "น้ำตาลเข้ม": { name:"น้ำตาลเข้ม", hex:"#4a2810", en:"BrownDark" },
  "น้ำตาลอ่อน": { name:"น้ำตาลอ่อน", hex:"#c9a070", en:"BrownLight" },
  "น้ำตาล":     { name:"น้ำตาล",    hex:"#7a4e2a", en:"Brown" },
  // ── เหลือง ────────────────────────────────────────────────────────────────
  "เหลืองเข้ม": { name:"เหลืองเข้ม", hex:"#c89010", en:"YellowDark" },
  "เหลืองอ่อน": { name:"เหลืองอ่อน", hex:"#fde98c", en:"YellowLight" },
  "เหลือง":     { name:"เหลือง",    hex:"#f4c220", en:"Yellow" },
  // ── เขียว ─────────────────────────────────────────────────────────────────
  "เขียวเข้ม":  { name:"เขียวเข้ม",  hex:"#1e5c1e", en:"GreenDark" },
  "เขียวอ่อน":  { name:"เขียวอ่อน",  hex:"#80c880", en:"GreenLight" },
  "เขียว":      { name:"เขียว",     hex:"#3a8f3a", en:"Green" },
  // ── ชมพู ──────────────────────────────────────────────────────────────────
  "ชมพูเข้ม":   { name:"ชมพูเข้ม",   hex:"#d43878", en:"PinkDark" },
  "ชมพูอ่อน":   { name:"ชมพูอ่อน",   hex:"#f5c6d8", en:"PinkLight" },
  "ชมพู":       { name:"ชมพู",      hex:"#e88aa6", en:"Pink" },
  // ── ฟ้า ───────────────────────────────────────────────────────────────────
  "ฟ้าเข้ม":    { name:"ฟ้าเข้ม",    hex:"#2878b8", en:"SkyDark" },
  "ฟ้าอ่อน":    { name:"ฟ้าอ่อน",    hex:"#b0d8f5", en:"SkyLight" },
  "ฟ้า":        { name:"ฟ้า",       hex:"#5aa3d6", en:"Sky" },
  // ── แดง ───────────────────────────────────────────────────────────────────
  "แดงเข้ม":    { name:"แดงเข้ม",    hex:"#880000", en:"RedDark" },
  "แดงอ่อน":    { name:"แดงอ่อน",    hex:"#e87070", en:"RedLight" },
  "แดง":        { name:"แดง",       hex:"#c5352a", en:"Red" },
  // ── ส้ม ───────────────────────────────────────────────────────────────────
  "ส้มเข้ม":    { name:"ส้มเข้ม",    hex:"#c85010", en:"OrangeDark" },
  "ส้มอ่อน":    { name:"ส้มอ่อน",    hex:"#f5c080", en:"OrangeLight" },
  "ส้ม":        { name:"ส้ม",       hex:"#e6862a", en:"Orange" },
  // ── ม่วง ──────────────────────────────────────────────────────────────────
  "ม่วงเข้ม":   { name:"ม่วงเข้ม",   hex:"#501878", en:"PurpleDark" },
  "ม่วงอ่อน":   { name:"ม่วงอ่อน",   hex:"#c0a0e0", en:"PurpleLight" },
  "ม่วง":       { name:"ม่วง",      hex:"#7c4ea8", en:"Purple" },
  // ── เทา ───────────────────────────────────────────────────────────────────
  "เทาเข้ม":    { name:"เทาเข้ม",    hex:"#505050", en:"GrayDark" },
  "เทาอ่อน":    { name:"เทาอ่อน",    hex:"#cccccc", en:"GrayLight" },
  "เทา":        { name:"เทา",       hex:"#909090", en:"Gray" },
};
// Longer/compound first → "เขียวเข้ม" matches before "เขียว", "น้ำเงิน" before "เงิน"
const COLOR_KEYS = [
  "บานเย็น",
  "น้ำเงินเข้ม","น้ำเงินอ่อน","น้ำเงิน",
  "น้ำตาลเข้ม","น้ำตาลอ่อน","น้ำตาล",
  "มิ้นต์","พีช","ครีม","เบจ","ทอง","เงิน",
  "เหลืองเข้ม","เหลืองอ่อน","เหลือง",
  "เขียวเข้ม","เขียวอ่อน","เขียว",
  "ชมพูเข้ม","ชมพูอ่อน","ชมพู",
  "ฟ้าเข้ม","ฟ้าอ่อน","ฟ้า",
  "แดงเข้ม","แดงอ่อน","แดง",
  "ส้มเข้ม","ส้มอ่อน","ส้ม",
  "ม่วงเข้ม","ม่วงอ่อน","ม่วง",
  "เทาเข้ม","เทาอ่อน","เทา",
  "ขาว","ดำ",
];
function detectColor(text) {
  if (!text) return null;
  const s = String(text);
  for (const k of COLOR_KEYS) if (s.indexOf(k) >= 0) return COLOR_MAP[k];
  return null;
}

// Consistent stock quantity: prefer qtyStore+qtyWH when those fields exist,
// fall back to p.qty (Zort grand-total which may include other branches).
// Used everywhere a "current stock" number is needed.
function stockQty(p) {
  return (p.qtyStore > 0 || p.qtyWH > 0)
    ? (p.qtyStore || 0) + (p.qtyWH || 0)
    : (p.qty || 0);
}

// Warehouse-only qty: warehouseQty (from Sheet) → qtyWH (from Zort upload) → qty fallback.
// Used in StockCount/Storage views where we want warehouse stock only (not store+WH combined).
function whQty(p) {
  if (!p) return 0;
  if (p.warehouseQty != null) return p.warehouseQty;
  if (p.qtyWH        != null) return p.qtyWH;
  return p.qty != null ? p.qty : 0;
}

// ── suggestNextSku: แนะนำ SKU ถัดไปจากสินค้าที่มีในหมวดเดียวกัน ──
// รูปแบบ SKU = ตัวอักษร/เลขนำ + เลข running ต่อท้าย (เช่น HL003005)
// วิธี: กรอง SKU ในหมวดนั้น → แยกเป็น base (ส่วนหน้า) + เลขท้าย → จับกลุ่มตาม base
//   → เลือก base ที่มีสมาชิกมากสุด → เอาเลขท้าย max +1 (pad ความกว้างเดิม, carry ขึ้นหลักได้เอง)
//   หมวดว่าง/SKU ไม่เข้ารูป: คืน "" (ให้ผู้ใช้พิมพ์เอง)
// เช่น ของตกแต่ง HL003001..HL003005 → HL003006 · HL003099 → HL003100
// pure function — มี copy ใน tests/helpers.js
function suggestNextSku(category, products) {
  const valid = (products || [])
    .filter(p => p && p.category === category)
    .map(p => String(p.sku || "").trim().toUpperCase())
    .filter(s => /^[A-Za-z]+\d+$/.test(s));
  if (!valid.length) return "";

  // จับกลุ่มตาม base (ตัวหน้าก่อนเลข running ท้ายสุด) — non-greedy ให้ base สั้นสุด
  const groups = {};
  for (const s of valid) {
    const m = s.match(/^(.*?)(\d+)$/);
    if (!m) continue;
    (groups[m[1]] = groups[m[1]] || []).push({ num: parseInt(m[2], 10), width: m[2].length });
  }
  // เลือก base ที่มีสมาชิกมากสุด (เสมอ → base ยาวกว่าชนะ)
  let base = "", bestCount = -1;
  for (const b of Object.keys(groups)) {
    const c = groups[b].length;
    if (c > bestCount || (c === bestCount && b.length > base.length)) { bestCount = c; base = b; }
  }
  let maxNum = -1, width = 1;
  for (const it of groups[base]) {
    if (it.num > maxNum) { maxNum = it.num; width = it.width; }
  }
  return base + String(maxNum + 1).padStart(width, "0");
}

// ── ตารางรหัสสีมาตรฐานของบริษัท (source of truth) — Variant Code 2 หลักสำหรับหมวดที่ใช้สี ──
// ดู business rule เต็มใน CLAUDE.md · รหัส (code) ไม่ซ้ำ แต่ชื่อสี (name) ซ้ำได้ (เช่น "ชมพูเข้ม" = 03 และ 24)
// ห้ามสร้างรหัสสีใหม่เอง — สีที่ไม่อยู่ในตารางต้องถามผู้ใช้ก่อน · pure data — มี copy ใน tests/helpers.js
const VARIANT_COLOR_CODES = [
  {code:"01",name:"แดง"},{code:"02",name:"แดงอมม่วง"},{code:"03",name:"ชมพูเข้ม"},{code:"04",name:"ชมพู"},
  {code:"05",name:"ชมพูอ่อน"},{code:"06",name:"ชมพูขาว"},{code:"07",name:"กะปิ"},{code:"08",name:"โอลด์โรส"},
  {code:"09",name:"ส้ม"},{code:"10",name:"เหลือง"},{code:"11",name:"เหลืองอ่อน"},{code:"12",name:"ฟ้า"},
  {code:"13",name:"ม่วง"},{code:"14",name:"ม่วงอ่อน"},{code:"15",name:"ม่วงบานเย็น"},{code:"16",name:"ม่วงแซงเกรีย"},
  {code:"17",name:"น้ำตาล"},{code:"18",name:"ดำ"},{code:"19",name:"ขาว"},{code:"20",name:"น้ำเงิน"},
  {code:"21",name:"ครีม"},{code:"22",name:"ครีมชมพู"},{code:"23",name:"พีช"},{code:"24",name:"ชมพูเข้ม"},
  {code:"25",name:"ชมพู"},{code:"26",name:"พีชชมพู"},{code:"27",name:"ชมพูเขียว"},{code:"28",name:"ม่วงแดง"},
  {code:"29",name:"ชมพูพาสเทล"},{code:"30",name:"ชมพูแสด"},{code:"31",name:"เขียว"},{code:"32",name:"โอวัลติน"},
  {code:"33",name:"ชมพูบานเย็น"},{code:"34",name:"ชมพูโรสวูด"},{code:"35",name:"ครีมส้ม"},{code:"36",name:"ขาวครีม"},
  {code:"37",name:"แดงอ่อน"},{code:"38",name:"ขาวชมพู"},{code:"39",name:"เขียวชมพู"},{code:"40",name:"เขียวแก่"},
  {code:"41",name:"แดงขาว"},{code:"42",name:"พีชแดง"},{code:"43",name:"ชมพูอมม่วง"},{code:"44",name:"ขาวหม่น"},
  {code:"45",name:"แดงไวน์"},{code:"46",name:"แดงเข้ม"},{code:"47",name:"ขาวลินิน"},{code:"48",name:"เฮเซลนัท"},
  {code:"49",name:"ชมพูเลโมเนด"},{code:"50",name:"หมอก"},{code:"51",name:"ฟ้าโทนเทาอมน้ำเงิน"},{code:"52",name:"เหลืองทอง"},
  {code:"53",name:"ชมพูสตรอเบอร์รี่"},{code:"54",name:"ไม้เฮเซลนัท"},{code:"55",name:"ม่วงพลัม"},{code:"56",name:"ขาวไส้ชมพู"},
  {code:"57",name:"ส้มแดง"},{code:"58",name:"ชมพูอ่อนแซมขาว"},{code:"59",name:"ชมพูอ่อนแซมชมพู"},{code:"60",name:"เขียวอ่อน"},
  {code:"61",name:"ขาวไส้ม่วง"},{code:"62",name:"ขาวไส้เหลือง"},{code:"63",name:"ขาวไส้ส้ม"},{code:"64",name:"เหลืองไส้เหลือง"},
  {code:"65",name:"เหลืองอ่อนไส้เหลือง"},{code:"66",name:"น้ำตาลเข้ม"},{code:"67",name:"เทา"},{code:"68",name:"เขียวฟ้า"},
  {code:"69",name:"เบจ"},{code:"70",name:"ม่วงเขียวอ่อน"},{code:"71",name:"เหลืองไส้เข้ม"},{code:"72",name:"เขียวขุ่น"},
  {code:"73",name:"เขียวขอบขาว"},{code:"74",name:"ขาวแซมเขียว"},{code:"75",name:"ขาวแซมเขียวแดง"},{code:"76",name:"เขียวแซมม่วง"},
  {code:"77",name:"เขียวไล่สี"},{code:"78",name:"เขียวเข้มผสมอ่อน"},{code:"79",name:"เขียวเข้ม"},{code:"80",name:"ม่วงครีม"},
  {code:"81",name:"ม่วงลายจุด"},{code:"82",name:"ขาวลายจุด"},{code:"83",name:"เขียวเหลือง"},{code:"84",name:"น้ำเงินม่วง"},
  {code:"85",name:"เหลือง,ม่วง"},{code:"86",name:"น้ำตาลเหลือง"},{code:"87",name:"เขียวครีม"},{code:"88",name:"น้ำเงินเข้ม"},
  {code:"89",name:"น้ำเงินอ่อน"},{code:"90",name:"ม่วงอมชมพู"},{code:"91",name:"ขาวอมเหลือง"},{code:"92",name:"เหลืองไส้ส้ม"},
  {code:"93",name:"ขาวไส้ม่วงอ่อน"},{code:"94",name:"ชมพูม่วงอ่อน"},{code:"95",name:"ม่วงฟ้า"},{code:"96",name:"ไวโอเล็ต"},
  {code:"97",name:"ม่วงขาว"},{code:"98",name:"ขาวอมเขียว"},{code:"99",name:"แดงชมพู"},
];
// code → ชื่อสี (unique) สำหรับแสดงกำกับ Variant Code
const VARIANT_CODE_TO_NAME = VARIANT_COLOR_CODES.reduce((m, c) => { m[c.code] = c.name; return m; }, {});

// ── parseSkuParts: แยก SKU เป็น { prefix, variant, model } ตามโครงสร้างมาตรฐาน ──
// [Prefix 1–3 ตัวอักษร][Variant Code 2 หลัก][Model Number 3 หลัก] เช่น "OL19001" → OL/19/001
// คืน null ถ้าไม่เข้ารูปแบบมาตรฐาน · pure function — มี copy ใน tests/helpers.js
function parseSkuParts(sku) {
  const m = String(sku || "").trim().toUpperCase().match(/^([A-Z]{1,3})(\d{2})(\d{3})$/);
  if (!m) return null;
  return { prefix: m[1], variant: m[2], model: m[3] };
}

// ── nextModelForPrefix: หาเลข Model Number (3 หลัก) ถัดไปของ prefix นั้น ──
// Model = running ของ "แบบสินค้า" — รวบ model ทุกตัวที่ prefix นี้ใช้แล้ว → max+1 (pad 3 หลัก)
// prefix ที่ยังไม่มีสินค้ามาตรฐาน → เริ่ม "001" · pure function — มี copy ใน tests/helpers.js
function nextModelForPrefix(prefix, products) {
  const pfx = String(prefix || "").trim().toUpperCase();
  if (!pfx) return "";
  let max = 0;
  (products || []).forEach(p => {
    const parts = parseSkuParts(p && p.sku);
    if (parts && parts.prefix === pfx) {
      const n = parseInt(parts.model, 10);
      if (n > max) max = n;
    }
  });
  return String(max + 1).padStart(3, "0");
}

// Strip "#1", "#10", trailing numbers, etc. from MTO product names
// "แจกันชุด#1" → "แจกันชุด", "แจกันชุด 5 อะไร" → "แจกันชุด"
function mtoBase(name) {
  if (!name) return 'งานพิเศษ';
  return String(name)
    .replace(/\s*#\s*\d+.*$/, '')
    .replace(/\s+\d+\s*$/, '')
    .trim() || 'งานพิเศษ';
}

// ── checkMatchTerms: แปลงข้อความค้นชื่อสินค้า (ปุ่มลอย 📤 ส่งคำขอเช็คสต็อก แท็บ 🔍 ค้นชื่อ) ──
// → รายการเทอม แต่ละเทอมเป็น array ของ token (multi-token AND ระหว่าง token — คอนเวนชันเดิมทั้งแอป)
// ขึ้นบรรทัดใหม่ / "," / "/" = OR ระหว่างเทอม (คนละอย่างที่ต้องการ) — ตัดเทอมว่างทิ้ง
// pure function — ตั้งใจไม่ lowercase/normalize ในนี้ (ใช้ทั้งแสดงผล term ตามที่พิมพ์จริง และจับคู่
// ที่จุดเรียก) ดู docs/PLAN-STOCKCHECK-KEYWORD-SELECT.md §3 Phase 1 ข้อ 3
// "เบอร์รี่แดง / สน\nโบตั๋น" → [["เบอร์รี่แดง"],["สน"],["โบตั๋น"]] · "ฟาแลน 148" → [["ฟาแลน","148"]]
function checkMatchTerms(text) {
  return String(text || "")
    .split(/[\n,\/]+/)
    .map(term => term.trim())
    .filter(Boolean)
    .map(term => term.split(/\s+/).filter(Boolean));
}

// จับคู่คำค้นกับ SKU/ชื่อสินค้า — ใช้ร่วมกันทั้งแท็บค้นชื่อเดิมและทางลัดวางข้อความ
// exact tier มาก่อน substring และค่อยผ่อนการสะกดเมื่อ strict ไม่เจอ เหมือน behavior เดิมทุกประการ
function matchStockCheckTerms(text, base) {
  return checkMatchTerms(text).map(tokens => {
    const lowerTokens = tokens.map(t => t.toLowerCase());
    const termJoined = lowerTokens.join(" ");
    const strictSkus = base.filter(p => {
      const hay = ((p.sku||"") + " " + (p.name||"")).toLowerCase();
      return lowerTokens.every(t => hay.includes(t));
    }).map(p => p.sku);
    const exactSkus = base.filter(p => {
      const nameNorm = (p.name || "").trim().toLowerCase();
      const skuNorm = (p.sku || "").trim().toLowerCase();
      return nameNorm === termJoined || skuNorm === termJoined;
    }).map(p => p.sku);
    if (exactSkus.length && exactSkus.length < strictSkus.length) {
      return { term: tokens.join(" "), skus: exactSkus, loose: false, exact: true,
               broaderSkus: strictSkus.filter(sku => exactSkus.indexOf(sku) === -1) };
    }
    if (strictSkus.length) return { term: tokens.join(" "), skus: strictSkus, loose: false };
    const normTokens = lowerTokens.map(t => dmjThaiKey(t));
    if (normTokens.some(t => t.length < 2)) return { term: tokens.join(" "), skus: [], loose: false };
    const looseSkus = base.filter(p => {
      const hayNorm = dmjThaiKey((p.sku||"") + " " + (p.name||""));
      return normTokens.every(t => hayNorm.includes(t));
    }).map(p => p.sku);
    return { term: tokens.join(" "), skus: looseSkus, loose: looseSkus.length > 0 };
  });
}

// แปลงข้อความงาน เช่น "@All ขอยอดสต๊อก ทับทิม K JX2513 ด้วยค่ะ" เป็น Supplier/SKU/ชื่อสินค้า
// แบบ conservative: คำจะถูกจัดเป็น Supplier/SKU ต่อเมื่อ match รหัสจริงแบบเต็มคำเท่านั้น
// ถ้ารหัสเดียวกันเป็นทั้ง Supplier และ SKU จะไม่เดา แต่ส่งไปอยู่ ambiguous ให้ผู้ใช้ตรวจเอง
function parseStockCheckPaste(text, base, supplierList) {
  const supplierByKey = new Map();
  (supplierList || []).forEach(s => {
    const name = typeof s === "string" ? s : s && s.name;
    if (name) supplierByKey.set(String(name).trim().toUpperCase(), String(name).trim());
  });
  const skuByKey = new Map();
  (base || []).forEach(p => {
    if (p && p.sku) skuByKey.set(String(p.sku).trim().toUpperCase(), String(p.sku).trim());
  });

  const suppliers = new Set(), skus = new Set(), ambiguous = new Set(), terms = [];
  String(text || "")
    .replace(/@all\b/gi, " ")
    .replace(/ขอ(?:เช[็๊]?ค)?ยอด\s*สต[๊็]อก/gi, " ")
    .replace(/ขอเช[็๊]?ค\s*สต[๊็]อก/gi, " ")
    .replace(/ขอยอด/gi, " ")
    .replace(/(?:ด้วย|หน่อย)(?:ค่ะ|ครับ|คะ)?/gi, " ")
    .replace(/(?:ค่ะ|ครับ|คะ)\s*$/gi, " ")
    .split(/[\n,\/;]+/)
    .forEach(segment => {
      let pending = [];
      const flush = () => {
        const term = pending.join(" ").trim();
        if (term) terms.push(term);
        pending = [];
      };
      segment.trim().split(/\s+/).filter(Boolean).forEach(raw => {
        const clean = raw.replace(/^["'`()\[\]{}]+|["'`()\[\]{}.!?]+$/g, "");
        const key = clean.toUpperCase();
        const supplier = supplierByKey.get(key);
        const sku = skuByKey.get(key);
        if (supplier || sku) {
          flush();
          if (supplier && sku) ambiguous.add(clean);
          else if (supplier) suppliers.add(supplier);
          else skus.add(sku);
        } else if (clean) pending.push(clean);
      });
      flush();
    });
  return { suppliers: [...suppliers], skus: [...skus], terms, ambiguous: [...ambiguous] };
}

// Catalog-only rules. Keep scan, checkout and quotation matching unchanged.
const dmjTraits = {
  "ชนิด": [
    "กุหลาบหิน|succulent rose","กุหลาบ|rose|roses","ไฮเดรนเยีย|ไฮเดนเยีย|ไฮเดรนเจีย|hydrangea",
    "ฟาแลนด์|ฟาแลนนอปซิส|ฟาแลน|phalaenopsis","กล้วยไม้|orchid","แวนด้า|vanda",
    "ยูคาลิปตัส|ยูคา|eucalyptus","ยิปโซ|ยิปโซฟิลลา|gypsophila|baby's breath",
    "โบตั๋น|พีโอนี|พีโอนี่|peony","รานังคูลัส|รานัน|ranunculus","ทิวลิป|tulip",
    "ลิลลี่|ลิลลิ|lily","เบญจมาศ|มัม|chrysanthemum","ซากุระ|cherry blossom",
    "เยอบีร่า|เยอบีรา|gerbera","คอสมอส|cosmos","ทานตะวัน|sunflower","เดซี่|daisy",
    "เฟิร์น|fern","ไอวี่|ไอวี|ivy","มอนสเตอร่า|มอนสเตร่า|มอนสเตอรา|monstera","ลาเวนเดอร์|lavender",
    "บอนไซ|bonsai","อะมาริลลิส|amaryllis","สาวน้อยเริงระบำ|oncidium","ซิมบีเดียม|cymbidium",
    "แจกันชุด|ชุดแจกัน","แจกันแก้ว|glass vase","กระถาง|planter","กระเช้า|basket",
    "มอส|moss","ไทร|ficus","ปาล์ม|palm","แมกโนเลีย|แมคโนเลีย|magnolia",
    "เบิร์ดออฟพาราไดซ์|bird of paradise|bop","แบงค์เซีย|banksia","เถาวัลย์|vine",
    "การ์เดเนีย|gardenia","เฮลิโคเนีย|heliconia","กิ่งไม้|branch","แผงใบไม้|แผ่นใบไม้"
  ],
  "สี": ["ขาว|white","ครีม|cream","ชมพู|pink","แดง|red","บานเย็น|fuchsia","พีช|peach",
    "ส้ม|orange","เหลือง|yellow","เขียว|green","ฟ้า|sky blue","น้ำเงิน|blue","ม่วง|purple|violet",
    "น้ำตาล|brown","เทา|grey|gray","ดำ|black","ทอง|gold","เงิน|silver"],
  "ลักษณะ": ["บูช|บุช|bush","ช่อ|ดอกช่อ|bouquet","ตูม|ดอกตูม|bud","กลีบซ้อน|ดอกซ้อน",
    "กิ่งเดี่ยว|ก้านเดี่ยว|single stem","พุ่ม|พุ่มไม้","แขวน|ไม้แขวน|hanging","เลื้อย",
    "ทรงกลม|ดอกกลม|กลม","ก้านยาว|กิ่งยาว","ทรงกระบอก","ทรงเหลี่ยม|ทรงสี่เหลี่ยม","ไม้แซม|ดอกแซม"],
  "วัสดุ": ["Real Touch|realtouch|rt|เหมือนจริง","เรซิ่น|เรซิน|resin","เซรามิก|เซรามิค|ceramic","พลาสติก|plastic"]
};
const dmjTraitAliases = new Map(), dmjTraitGroup = new Map();
for (const [name,group] of Object.entries(dmjTraits)) {
  for (const entry of group) {
    const [label,...others] = entry.split("|");
    dmjTraitGroup.set(label,name);
    for (const term of [label,...others]) dmjTraitAliases.set(term.toLowerCase(),label);
  }
}
// Prefer the longest form, e.g. น้ำเงิน before เงิน and กุหลาบหิน before กุหลาบ.
const dmjTraitPattern = new RegExp([...dmjTraitAliases.keys()].sort((a,b)=>b.length-a.length)
  .map(word => /^[a-z]/.test(word) ? word+"(?![a-z])" : word).join("|"), "gi");
function dmjParseTraits(text) {
  const tags = new Set();
  const rest = String(text).toLowerCase().replace(/\s+/g," ").replace(dmjTraitPattern, (term,index,input) => {
    if (/^[a-z]/.test(term) && index && /[a-z]/.test(input[index-1])) return term;
    tags.add(dmjTraitAliases.get(term));
    return " ";
  });
  return {tags,rest};
}
const dmjProfileCache = new WeakMap();
function dmjProfile(p) {
  const color = typeof p.color === "string" ? p.color : p.color?.name;
  const source = [p.name,p.cat||p.category,color,p.aliases,p.size].join(" ");
  const cached = dmjProfileCache.get(p);
  if (cached?.source === source) return cached;
  // Exclude plant names that contain a color or another species by coincidence.
  const {tags} = dmjParseTraits(source
    .replace(/เงินไหลมา|ถุงเงิน|ใบเงินใบทอง|ออมเงิน|กวักเงินล้าน|กวนอิมเงิน|ราชินีเงิน|เข็มเงิน|lenten rose|ช่อง/gi," ")
    .replace(/เฟิร์นเงินแคระ/g,"เฟิร์น"));
  if (["ฟาแลนด์","แวนด้า","ซิมบีเดียม","สาวน้อยเริงระบำ"].some(t=>tags.has(t))) tags.add("กล้วยไม้");
  const profile = {tags,source,text:source.toLowerCase()};
  dmjProfileCache.set(p,profile);
  return profile;
}
function dmjCatalogSearch(list,query,role) {
  const full = query.trim().replace(/[！-～]/g,c=>c.normalize("NFKC")).toLowerCase();
  if (!full) return list;
  const budget = role === "owner" && full.match(/(?:ราคา)?ไม่เกิน\s*(\d+(?:\.\d+)?)\s*(?:บาท)?$/);
  const phrase = budget ? full.slice(0,budget.index).trim() : full;
  const candidates = budget ? list.filter(p=>p.price != null && String(p.price).trim() && Number(p.price)<=Number(budget[1])) : list;
  if (!phrase) return candidates;
  const stock = /(?:มีของพร้อมขาย|พร้อมขาย|มีสต๊อก|มีสต็อก|มีของในร้าน|มีของ)$/.exec(phrase);
  const pool = stock ? candidates.filter(p=>p.qtyStore>0 || (stock[0]!=="มีของในร้าน" && p.qtyWH>0)) : candidates;
  const text = stock ? phrase.slice(0,stock.index).trim() : phrase;
  if (!text) return pool;
  const {tags,rest} = dmjParseTraits(text);
  if (!tags.size) return rankProductSearch(pool,text);
  const extra = rest.split(/\s+/).filter(w=>w && !["สี","ดอก","ดอกไม้","แบบ","โทน","และ","ๆ"].includes(w));
  const required = [...tags];
  const exact = [], direct = [], matches = [];
  for (const p of pool) {
    const sku = String(p.sku||"").toLowerCase(), barcode = String(p.barcode||"").toLowerCase();
    if (sku===text || barcode===text || sku.startsWith(text) || barcode.startsWith(text)) { exact.push(p); continue; }
    const profile = dmjProfile(p);
    if (!required.every(t=>profile.tags.has(t))) continue;
    if (text.includes("ดอกกลม") && !/ดอก|บูช|real ?touch|ไม้แซม/i.test(p.cat||p.category||"")) continue;
    if (!extra.every(w=>profile.text.includes(w) || sku.includes(w) || barcode.includes(w))) continue;
    (profile.text.includes(text) ? direct : matches).push(p);
  }
  if (!exact.length && !direct.length && !matches.length && extra.length) return rankProductSearch(pool,text);
  return [...rankProductSearch(exact,text),...direct,...matches];
}

function DmjTraitPicker({products,onApply}) {
  const [open,setOpen] = uS(false);
  const [selection,setSelection] = uS({});
  const counts = uM(()=>{
    const totals = new Map();
    const selected = Object.entries(selection).filter(([,t])=>t);
    if (open) for (const p of products) {
      const tags = dmjProfile(p).tags;
      for (const tag of tags) {
        const group = dmjTraitGroup.get(tag);
        if (selected.every(([g,t])=>g===group || tags.has(t))) totals.set(tag,(totals.get(tag)||0)+1);
      }
    }
    return totals;
  },[products,selection,open]);
  const query = Object.values(selection).filter(Boolean).join(" ");
  return <details style={{marginTop:10}} open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary style={{cursor:"pointer",color:"var(--g-700)",fontWeight:600}}>ค้นหาจากลักษณะสินค้า</summary>
    {open && <div style={{padding:"10px 0"}}>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(125px,1fr))",gap:10}}>
        {Object.entries(dmjTraits).map(([group,entries])=><label key={group}>{group}
          <select aria-label={group} value={selection[group]||""} style={{width:"100%",minHeight:44,fontSize:16}}
            onChange={e=>setSelection({...selection,[group]:e.target.value})}>
            <option value="">ทั้งหมด</option>
            {entries.map(s=>s.split("|")[0]).filter(t=>counts.has(t)||selection[group]===t).map(t=>
              <option key={t} value={t}>{t} ({counts.get(t)||0})</option>)}
          </select>
        </label>)}
      </div>
      <p style={{fontSize:13}}>จำนวนในหมวดก่อนใช้ตัวกรองอื่น · พิมพ์เพิ่มได้ เช่น ฟาแลน ขาว มีของ</p>
      <button className="btn primary" disabled={!query} onClick={()=>{onApply(query);setOpen(false);}}>ใช้คำค้น{query && " · "+query}</button>{" "}
      <button className="btn ghost" onClick={()=>setSelection({})}>ล้างตัวเลือก</button>
    </div>}
  </details>;
}

// Only load the runtime and MobileNet weights after a user chooses a photo.
let photoModelPromise;
async function getPhotoModel() {
  if (!photoModelPromise) {
    const base = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304";
    photoModelPromise = import(base + "/vision_bundle.mjs").then(async vision => {
      const files = await vision.FilesetResolver.forVisionTasks(base + "/wasm");
      return vision.ImageEmbedder.createFromOptions(files, {
        baseOptions: {modelAssetPath:"https://storage.googleapis.com/mediapipe-models/image_embedder/mobilenet_v3_small/float32/1/mobilenet_v3_small.tflite"},
        runningMode:"IMAGE", l2Normalize:true, quantize:false
      });
    }).catch(e => { photoModelPromise = null; throw e; });
  }
  return photoModelPromise;
}

function photoVector(model, img) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 224;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0,0,224,224);
  const k = 224 / Math.max(img.naturalWidth,img.naturalHeight);
  const w = img.naturalWidth*k, h = img.naturalHeight*k;
  ctx.drawImage(img,(224-w)/2,(224-h)/2,w,h);
  return Array.from(model.embed(canvas).embeddings[0].floatEmbedding);
}

// Photo index format DMJ1: dimension (uint32 LE), then records containing
// the first 16 bytes of SHA-256(image URL) and one signed byte per dimension.
// The index has no names, SKUs or raw URLs. Join only against this user's catalog.
let dmjPhotoIndexPromise;
const dmjLiveVectors = new Map();
const dmjPhotoKeys = new Map();
function dmjPhotoIndex(buffer, dimension) {
  if (buffer.byteLength<8 || new DataView(buffer).getUint32(0)!==0x444d4a31 ||
      new DataView(buffer).getUint32(4,true)!==dimension || (buffer.byteLength-8)%(16+dimension)) {
    throw Error("Invalid DMJ photo index");
  }
  const index = new Map();
  for(let offset=8;offset<buffer.byteLength;offset+=16+dimension) {
    const key = String.fromCharCode(...new Uint8Array(buffer,offset,16));
    index.set(key,new Int8Array(buffer,offset+16,dimension));
  }
  if (!index.size) throw Error("Empty DMJ photo index");
  return index;
}
function dmjLoadPhotoIndex(dimension) {
  if (!dmjPhotoIndexPromise) {
    dmjPhotoIndexPromise = fetch("photo-index-v1.bin").then(async response=>{
      if (!response.ok) throw Error("Photo index unavailable");
      return dmjPhotoIndex(await response.arrayBuffer(),dimension);
    }).catch(error=>{dmjPhotoIndexPromise=null;throw error;});
  }
  return dmjPhotoIndexPromise;
}
function dmjPhotoScore(query, vector) {
  if (!vector || vector.length!==query.length) return null;
  let dot=0, norm=0;
  for(let i=0;i<vector.length;i++) {
    dot+=query[i]*vector[i];
    norm+=vector[i]*vector[i];
  }
  const similarity=dot/Math.sqrt(norm);
  return Number.isFinite(similarity) ? similarity : null;
}
async function dmjMatchPhotos(items,query,index,current) {
  const scores=new Map(), missing=[];
  const urls=[...new Set(items.map(p=>p.imageUrl.trim()))];
  const encoder=new TextEncoder();
  // Limit concurrent WebCrypto jobs and allow the user to close the panel.
  for(let i=0;i<urls.length && current();i+=128) {
    const batch=urls.slice(i,i+128);
    await Promise.all(batch.map(async url=>{
      if (!dmjPhotoKeys.has(url)) {
        const hash=await crypto.subtle.digest("SHA-256",encoder.encode(url));
        dmjPhotoKeys.set(url,String.fromCharCode(...new Uint8Array(hash,0,16)));
      }
    }));
    for(const url of batch) {
      const score=dmjPhotoScore(query,index.get(dmjPhotoKeys.get(url)) || dmjLiveVectors.get(url));
      if (score===null) missing.push(url);
      else scores.set(url,score);
    }
  }
  return {scores,missing};
}
function dmjRankPhotos(items,scores) {
  return items.filter(p=>scores.has(p.imageUrl.trim())).map(p=>({
    sku:p.sku,score:scores.get(p.imageUrl.trim())
  })).sort((a,b)=>b.score-a.score);
}

function CatalogPhotoSearch({products,onSelect}) {
  const catalog = uM(()=>products.filter(p=>p.sku),[products]);
  const items = uM(()=>catalog.filter(p=>p.imageUrl?.trim()),[catalog]);
  const bySku = uM(()=>new Map(items.map(p=>[p.sku,p])),[items]);
  const [more,setMore] = uS(null);
  const [keyword,setKeyword] = uS("");
  const [photoCategory,setPhotoCategory] = uS("");
  const categories = uM(()=>[...new Set(items.map(p=>p.cat || "ยังไม่ระบุหมวด"))]
    .sort((a,b)=>a.localeCompare(b,"th")),[items]);
  const [open,setOpen] = uS(false);
  const [checkSku,setCheckSku] = uS("");
  const [finished,setFinished] = uS(false);
  const [preview,setPreview] = uS("");
  const [message,setMessage] = uS("");
  const [hits,setHits] = uS([]);
  const [stock,setStock] = uS(false);
  const [limit,setLimit] = uS(5);
  const run = React.useRef(0);
  const camera = React.useRef(null), gallery = React.useRef(null);
  uE(() => () => { ++run.current; }, []);
  uE(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  function close() {
    ++run.current;
    setMore(null); setKeyword(""); setPhotoCategory(""); setFinished(false);
    setCheckSku(""); setOpen(false); setPreview(""); setMessage(""); setHits([]); setStock(false);
  }
  useBackHandler(open ? close : null);

  async function search(event) {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = "";
    const id = ++run.current;
    const current = () => id === run.current;
    setMore(null); setKeyword(""); setPhotoCategory(""); setStock(false);
    setFinished(false); setHits([]); setLimit(5); setPreview("");
    if (!file.type.startsWith("image/") || file.size > 20*1024*1024) {
      setMessage("เลือกรูปภาพขนาดไม่เกิน 20 MB"); return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    setMessage("กำลังเตรียมตัวค้นหา ครั้งแรกอาจใช้เวลาสักครู่…");
    const img = new Image();
    img.src = url;
    try { await img.decode(); }
    catch { if (current()) { setPreview(""); setMessage("อ่านรูปไม่ได้ ลองใช้ JPG หรือ PNG"); } return; }
    if (!current()) return;
    try {
      const model = await getPhotoModel();
      if (!current()) return;
      const query = photoVector(model,img);
      setMessage("กำลังเทียบกับรูปสินค้าทุกหมวด…");
      let index;
      try { index=await dmjLoadPhotoIndex(query.length); }
      catch {
        if (current()) setMessage("โหลดดัชนีรูปไม่ได้ ตรวจอินเทอร์เน็ตแล้วเลือกรูปอีกครั้ง");
        return;
      }
      if (!current()) return;
      const {scores,missing}=await dmjMatchPhotos(items,query,index,current);
      if (!current()) return;
      function update() {
        const ranked=dmjRankPhotos(items,scores);
        setHits(ranked);
        setMessage('เทียบได้ '+ranked.length+' จาก '+items.length+' รายการที่มีรูป · ตรวจรหัสก่อนขาย');
      }
      update();
      // New URLs since the last build. Never send thousands of requests to Apps Script.
      const remaining=new Set(missing);
      async function supplement() {
        setMore(null);
        setFinished(false);
        const batch=Array.from(remaining).slice(0,8);
        let cursor=0;
        async function worker() {
          while(current() && cursor<batch.length) {
            const src=batch[cursor++];
            remaining.delete(src);
            const ref=await loadImgForCard(src,1);
            if(!current()) return;
            try {
              if(!ref) continue;
              const vector=photoVector(model,ref);
              const score=dmjPhotoScore(query,vector);
              if(score!==null) {
                dmjLiveVectors.set(src,vector);
                scores.set(src,score);
              }
            } catch { /* Unreadable image. Coverage below includes the failure. */ }
          }
        }
        setMessage('เทียบแล้ว '+scores.size+' รูป · กำลังเพิ่มรูปใหม่ '+batch.length+' รูป');
        await Promise.all([worker(),worker()]);
        if(!current()) return;
        update();
        setFinished(true);
        if(remaining.size) setMore({count:remaining.size,load:supplement});
      }
      if (missing.length) await supplement();
      else setFinished(true);
    } catch {
      if (current()) setMessage("เปิดตัวค้นหาไม่ได้ ตรวจอินเทอร์เน็ตแล้วเลือกรูปอีกครั้ง");
    }
  }
  if (!items.length) return null;
  if (!open) return <button className="btn ghost" style={{marginBottom:12}} onClick={()=>setOpen(true)}>📷 ค้นหาด้วยรูป · ทุกหมวด</button>;
  const expected = checkSku.trim().toUpperCase();
  const target = expected && products.find(p=>String(p.sku).toUpperCase()===expected);
  const position = target ? hits.findIndex(h=>h.sku===target.sku)+1 : 0;
  const diagnostic = !target ? "ไม่พบรหัสนี้ในข้อมูลสินค้า"
    : !target.imageUrl?.trim() ? "รหัสนี้ยังไม่มีรูปอ้างอิง ค้นหาด้วยชื่อหรือรหัสได้"
    : !finished ? "มีรูปอ้างอิง รอผลเทียบภาพ"
    : !position ? "ยังไม่ได้เทียบรหัสนี้ รูปอาจอยู่ในคิวหรือโหลดไม่สำเร็จ"
    : "อันดับ "+position+" จาก "+hits.length+" ก่อนใช้ตัวกรอง"+(position>5 ? " · ไม่ติด 5 อันดับแรก" : " · ติด 5 อันดับแรก");
  const ranked = hits.map(h=>bySku.get(h.sku)).filter(p=>p &&
    (!photoCategory || (p.cat || "ยังไม่ระบุหมวด")===photoCategory));
  const matches = keyword.trim() ? new Set(dmjCatalogSearch(ranked,keyword)) : null;
  const visible = ranked.filter(p=>(!matches || matches.has(p)) && (!stock || p.qtyStore>0 || p.qtyWH>0));
  return <section style={{padding:14,border:"1px solid var(--bdr)",borderRadius:14,marginBottom:14}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
      <strong>ค้นหาด้วยรูป · ทุกหมวด</strong>
      <button className="btn ghost" onClick={close}>ปิด</button>
    </div>
    <p style={{fontSize:13}}>ค้นทุกหมวดที่มีรูป {items.length} จาก {catalog.length} รหัส · อีก {catalog.length-items.length} รหัสยังไม่มีรูป ใช้ชื่อหรือรหัสค้นหาได้</p>
    <details style={{marginBottom:10}}>
      <summary>ตรวจรหัสที่ต้องการหา</summary>
      <input aria-label="ตรวจรหัสสินค้าในแคตตาล็อก" placeholder="เช่น V00001" value={checkSku}
        onChange={e=>setCheckSku(e.target.value)} style={{width:"100%",fontSize:16,marginTop:8,boxSizing:"border-box"}}/>
      {expected && <p aria-live="polite">{diagnostic}</p>}
      {target && <button className="btn ghost" onClick={()=>{close();onSelect(target.sku);}}>เปิด {target.sku} · {target.name}</button>}
    </details>
    <p style={{fontSize:13}}>ถ่ายให้เห็นทั้งชิ้นบนพื้นเรียบ รูปที่เลือกจะประมวลผลในเครื่องเท่านั้น</p>
    <input hidden ref={camera} type="file" accept="image/*" capture="environment" onChange={search}/>
    <input hidden ref={gallery} type="file" accept="image/*" onChange={search}/>
    <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
      {preview && <img src={preview} width="48" height="48" style={{objectFit:"contain"}} alt="รูปที่เลือก"/>}
      <button className="btn primary" onClick={()=>camera.current.click()}>ถ่ายรูป</button>
      <button className="btn ghost" onClick={()=>gallery.current.click()}>เลือกรูป</button>
    </div>
    <p role="status" style={{fontSize:13}}>{message}</p>
    {finished && hits.length<items.length && <p style={{fontSize:13}}>เทียบไม่ครบ ขาด {items.length-hits.length} รายการ {more ? "มีรูปใหม่รอโหลด" : "เลือกรูปเดิมเพื่อลองโหลดซ้ำ"}</p>}
    {more && <button className="btn ghost" onClick={more.load}>โหลดรูปใหม่อีก {Math.min(8,more.count)} รูป</button>}
    {!!hits.length && <select aria-label="หมวดในผลเทียบรูป" value={photoCategory}
      style={{width:"100%",fontSize:16,minHeight:42,marginBottom:8}} onChange={e=>{setPhotoCategory(e.target.value);setLimit(5);}}>
      <option value="">ทุกหมวด</option>
      {categories.map(cat=><option key={cat} value={cat}>{cat}</option>)}
    </select>}
    {!!hits.length && <input type="search" aria-label="กรองผลเทียบรูป" placeholder="กรองด้วยชื่อ ชนิด หรือสี เช่น กุหลาบ ขาว"
      style={{width:"100%",boxSizing:"border-box",fontSize:16,marginBottom:10}} value={keyword}
      onChange={e=>{setKeyword(e.target.value);setLimit(5);}}/>}
    {!!hits.length && <label style={{display:"block",marginBottom:10}}><input type="checkbox" checked={stock} onChange={e=>{setStock(e.target.checked);setLimit(5);}}/> เฉพาะที่มีสต๊อก</label>}
    {!!hits.length && !visible.length && <p>ไม่พบสินค้าตามตัวกรอง <button className="btn ghost" onClick={()=>{setPhotoCategory("");setKeyword("");setStock(false);setLimit(5);}}>ล้างตัวกรองรูป</button></p>}
    {visible.slice(0,limit).map(p => <button key={p.sku} className="photo-hit" onClick={()=>{close();onSelect(p.sku);}}
      style={{display:"flex",alignItems:"center",gap:10,width:"100%",background:"transparent",color:"inherit",font:"inherit",cursor:"pointer",textAlign:"left",border:0,borderTop:"1px solid var(--bdr)",padding:"10px 0"}}>
      <img src={p.imageUrl} alt="" width="58" height="58" style={{objectFit:"contain"}}/>
      <span style={{flex:1,overflowWrap:"anywhere"}}><b>{p.sku}</b> {p.name}<br/><small>หน้าร้าน {p.qtyStore ?? "–"} · คลัง {p.qtyWH ?? "–"}</small></span>›
    </button>)}
    {visible.length>limit && <button className="btn ghost" onClick={()=>setLimit(limit+5)}>ดูเพิ่ม</button>}
  </section>;
}

function CategoryView({ data, role, onNav }) {
  const { products } = data;
  const allCats = uM(() => {
    const s = new Set();
    products.forEach(p => p.cat && p.cat !== "ไม่มีรหัสสินค้า" && s.add(p.cat));
    // Custom sort order
    const CAT_ORDER = [
      "Realtouch",
      "ดอกไม้",
      "บูช",
      "ไม้แซม",
      "ดอกหญ้า",
      "ใบ",
      "ใบบูช",
      "ใบไม้แขวน",
      "กิ่งไม้",
      "กุหลาบหิน",
      "ต้นไม้",
      "แจกันแก้ว",
      "เรซิ่น",
    ];
    return [...s].sort((a, b) => {
      const idxA = CAT_ORDER.indexOf(a);
      const idxB = CAT_ORDER.indexOf(b);
      if (idxA >= 0 && idxB >= 0) return idxA - idxB;
      if (idxA >= 0) return -1;
      if (idxB >= 0) return 1;
      return a.localeCompare(b, "th");
    });
  }, [products]);
  const [active, setActive] = uS(""); // "" = ทั้งหมด (default)
  const [globalSearch, setGlobalSearch] = useProductSearchQuery("catalog");
  const [availableOnly, setAvailableOnly] = uS(false);
  const [minSearchPrice, setMinSearchPrice] = uS("");
  const [maxSearchPrice, setMaxSearchPrice] = uS("");
  const [reorderFilter, setReorderFilter] = uS(false); // 🛒 ควรสั่ง (หน้าร้าน ≤12 && คลังมีของ)
  // ⭐ "ของฉัน" — เป็น filter เสริมเหมือน reorderFilter ไม่ใช่ "หมวด" เพื่อไม่ต้องไปแตะ
  // logic ป้ายชื่อหมวด/สถิติ/ตัวกรองสี-ร้าน-ของใหม่ ที่อ่านค่า active อยู่หลายสิบจุด
  // (dropdown แค่ map ค่า "__MINE__" มาเป็น setMineOnly(true) + active="" ให้ผู้ใช้รู้สึกว่าเป็นหมวดหนึ่ง)
  const [mineOnly, setMineOnly] = uS(false);
  // (เลื่อนจอหลังกดการ์ด "สินค้าที่ฉันดูแล" ใช้ listTopRef ตัวเดิมที่ประกาศด้านล่าง —
  //  มันชี้ที่หัวรายการสินค้าอยู่แล้ว ห้ามประกาศตัวใหม่/ผูก ref ซ้ำ เดี๋ยว scroll ของ pagination พัง)
  const [sortBy, setSortBy] = uS("sku");
  const [page, setPage] = uS(1); // pagination (20/หน้า)
  const listTopRef = React.useRef(null);
  const [colorFilter, setColorFilter] = uS(null);
  const [supplierFilter, setSupplierFilter] = uS(null);
  const [deadFilter, setDeadFilter] = uS(null); // เกณฑ์ "สินค้าจมเกิน N เดือน" (null = ไม่กรอง)
  const [newStockFilter, setNewStockFilter] = uS(false);
  const [purchasePlanMode, setPurchasePlanMode] = uS(role === "owner");
  const [supplierPage, setSupplierPage] = uS(0);
  const [checkToast, showCheckToast, hideCheckToast] = useToast();
  // ⭐ ผู้ดูแลสินค้า — หน้านี้เป็นที่สั่งของบ่อยสุด จึงโชว์ป้ายด้วย (ป้ายบอกเฉย ๆ ไม่จำกัดสิทธิ์)
  const prodOwner = useProductOwners(showCheckToast);
  const mySkus = uM(() => {
    const s = new Set();
    if (!prodOwner.me) return s;
    Object.keys(prodOwner.owners || {}).forEach(sku => {
      if (String(prodOwner.owners[sku].staffId) === String(prodOwner.me)) s.add(sku);
    });
    return s;
  }, [prodOwner.owners, prodOwner.me]);
  const showMineUI = !prodOwner.off && mySkus.size > 0;   // ยังไม่กดดาวเลย = ไม่ต้องมีให้งง
  // รายชื่อหมวดที่โชว์ใน "เมนูหมวด" (dropdown มือถือ + sidebar จอใหญ่)
  // โหมด ⭐ ของฉัน → เหลือเฉพาะหมวดที่มีของที่เราดูแล + หมวดที่ใช้ร่วมกัน
  // ⚠️ ห้ามไปตัด `allCats` แทน — `catColor()` แจกสีตาม "ตำแหน่งใน allCats"
  //    ตัดรายการทิ้งเมื่อไหร่ สีของทุกหมวดทั้งหน้าจะสลับกันตอนเปิด/ปิดโหมดนี้
  const navCats = uM(() => {
    if (!mineOnly) return allCats;
    const mine = new Set();
    products.forEach(p => { if (p.cat && mySkus.has(p.sku)) mine.add(p.cat); });
    return allCats.filter(c => mine.has(c) || isSharedCat(c));
  }, [allCats, products, mineOnly, mySkus]);
  // จำนวนที่โชว์ท้ายชื่อหมวดต้องเป็นจำนวนที่ "กดเข้าไปแล้วเห็นจริง" ไม่งั้นเมนูบอก 250
  // แต่กดเข้าไปเจอ 3 (หมวดที่ใช้ร่วมกันเห็นครบทุกตัว จึงไม่ถูกหักตาม mySkus)
  const catCount = uC((c) => products.filter(p =>
    p.cat === c && (!mineOnly || isSharedCat(c) || mySkus.has(p.sku))
  ).length, [products, mineOnly, mySkus]);
  const [sendingCheck, setSendingCheck] = uS(false);
  const [checkSendOpen, setCheckSendOpen] = uS(false);       // floating button → modal
  // ⭐ ปุ่มลอย 📤 "ส่งคำขอเช็คสต็อก" — เดิมมีเฉพาะ owner/dev (viewRole ยุบ dev→owner มาแล้ว)
  // เจ้าของสั่ง (ส.ค. 2026): "saler ยังไม่มีปุ่มให้กดเลย" ชี้ไปที่ปุ่มนี้ที่เหมือน owner/dev
  // → เปิดให้ saler/storedevice ด้วย (ทั้งคู่ยืนหน้าร้าน สั่งเช็คสต็อกร้านที่ตัวเองดูแลได้)
  // ⚠️ backend: `createStockCheck` ยังไม่อยู่ใน IMMEDIATE_GATE + REQUIRE_LOGIN ปิดอยู่ → ทำงานได้
  //    ทันทีไม่ต้องรอ deploy · แต่เติมใน ROLE_ACTIONS_ ของ saler ไว้ให้ตารางถูกต้องเผื่อเปิด gate
  const canSendCheck = role === "owner" || role === "saler" || role === "storedevice";
  const [checkSuppliers, setCheckSuppliers] = uS(new Set()); // ชื่อ supplier ที่เลือก
  const [checkSearch, setCheckSearch] = uS("");              // ช่องค้นหา supplier ใน modal
  // ⭐ วิธีเลือกสินค้าเพิ่มเติมนอกจากร้านค้า (Option B — Union, ดู docs/PLAN-STOCKCHECK-KEYWORD-SELECT.md §2)
  // แท็บ 🏭 ร้านค้า (checkSuppliers ด้านบน) กับตะกร้าด้านล่างนี้เป็นคนละแหล่งเด็ดขาด ไม่ผสมกัน
  // รวมกันแค่ตอนคำนวณ checkFinalSkus (union) ตอนจะส่งเท่านั้น
  const [checkMode, setCheckMode] = uS("supplier");          // 'supplier'|'keyword'|'category'|'color'|'paste'
  const [checkKeyword, setCheckKeyword] = uS("");             // ข้อความค้นชื่อสินค้า (แท็บ 🔍 — คนละช่องกับ checkSearch ที่กรองชิปร้านค้า)
  const [checkPasteText, setCheckPasteText] = uS("");         // ข้อความงานดิบจาก LINE/แชต — แยกก่อนเพิ่ม ไม่ส่งอัตโนมัติ
  const [checkPicked, setCheckPicked] = uS(new Set());        // SKU จาก 🔍/🏷️/🎨/📋 (ห้ามมี SKU จาก live supplier selection ปนมา)
  const [checkExcluded, setCheckExcluded] = uS(new Set());    // SKU ที่ผู้ใช้ติ๊กออกจากรายการที่จะส่ง — ตัดจาก union ไม่สนแหล่งที่มา
  const [checkShowAll, setCheckShowAll] = uS(false);          // เพดาน render ของ "รายการที่จะส่ง" ถูกกดเปิดดูทั้งหมดหรือยัง
  // ⭐ กรองต่อด้วยสี (เจ้าของขอ ส.ค. 2026) — ใช้ได้เฉพาะแท็บ 🔍/🏷️ เพื่อ "เลือกชื่อ/หมวดก่อน
  // แล้วกรองซ้ำด้วยสี" ไม่ใช่แหล่งเพิ่ม SKU แหล่งใหม่ (แท็บ 🎨 เดี่ยว ๆ ยังทำงานแบบเดิมทุกประการ)
  const [checkColorFilter, setCheckColorFilter] = uS(null);
  // เทอมค้นชื่อที่ผู้ใช้กด "รวมของที่สะกดคล้ายกัน" แล้ว (เก็บด้วย term string เพราะ index ขยับ
  // ได้ทุกครั้งที่แก้ข้อความในกล่อง) — ดู checkKeywordResult ข้างล่าง (exact-match tier)
  const [checkKeywordExpand, setCheckKeywordExpand] = uS(new Set());
  const [orderProduct, setOrderProduct] = uS(null);
  const [localPendingOrders, setLocalPendingOrders] = uS([]); // optimistic update หลังสั่งสำเร็จ
  const [globalVendor, setGlobalVendor] = uS(null); // global supplier filter (all categories)
  // Android back: ถ้ากำลังดู supplier view → กด back = ล้าง supplier filter
  useBackHandler(globalVendor ? () => { setGlobalVendor(null); setPage(1); } : null);
  const [viewMode, setViewMode] = uS('grid');
  const [dlGroup, setDlGroup] = uS(null); // ชื่อ group ที่กำลังสร้าง PDF (null = ไม่มี)
  const [dlProg, setDlProg]   = uS('');   // ข้อความคืบหน้า เช่น "โหลดรูป 20/59" (โหลดรูป 59 ใบผ่าน proxy ช้า ต้องบอกผู้ใช้)
  // ── floating button drag refs ──
  const floatRef = React.useRef(null);
  const dragRef  = React.useRef({ active: false, sx: 0, sy: 0, ox: 0, oy: 0, moved: false });
  function startDrag(cx, cy) {
    var el = floatRef.current; if (!el) return;
    var r = el.getBoundingClientRect();
    dragRef.current = { active: true, sx: cx, sy: cy, ox: r.left, oy: r.top, moved: false };
  }
  function moveDrag(cx, cy) {
    if (!dragRef.current.active) return;
    var el = floatRef.current; if (!el) return;
    var dx = cx - dragRef.current.sx, dy = cy - dragRef.current.sy;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragRef.current.moved = true;
    el.style.left   = (dragRef.current.ox + dx) + 'px';
    el.style.top    = (dragRef.current.oy + dy) + 'px';
    el.style.right  = 'auto';
    el.style.bottom = 'auto';
  }
  function endDrag() { dragRef.current.active = false; }
  // ── helper: parse DD/MM/YYYY → Date ──
  const parseStockDate = (str) => {
    if (!str) return null;
    const p = str.split("/");
    if (p.length !== 3) return null;
    return new Date(parseInt(p[2]), parseInt(p[1])-1, parseInt(p[0]));
  };
  const isNew45 = (dateStr) => {
    const d = parseStockDate(dateStr);
    if (!d || isNaN(d)) return false;
    return (new Date() - d) / (1000*60*60*24) <= 45;
  };

  const isMtoCat = active === "Made to Order จัดแบบพิเศษ";

  // map SKU → จำนวนรวมที่สั่งค้างอยู่ (ใช้แสดง badge "สั่งแล้ว" บนการ์ดสินค้า)
  // รวม localPendingOrders เพื่อ optimistic update หลังสั่งสำเร็จทันที
  //
  // ⚠️ ต้องตัด optimistic entry ที่ "ชุดจากชีตตามมาทันแล้ว" ออก ไม่งั้นนับซ้ำ 2 เด้ง
  //    (สั่ง 48 → เห็น "สั่งแล้ว 96") · เทียบ ts ของ entry กับ data.ordersFetchedAt:
  //    ดึงข้อมูลหลังจากที่สั่งไป = ชุดนั้นมีออเดอร์ใบนี้อยู่แล้ว → ทิ้ง entry ท้องถิ่นได้
  const pendingOrderQtyMap = uM(() => {
    const fetchedAt = data.ordersFetchedAt || 0;
    const freshLocal = localPendingOrders.filter(o => !o.ts || o.ts > fetchedAt);
    const orders = [...(data.orders || []), ...freshLocal];
    const m = {};
    orders.forEach(o => {
      if (!o.sku) return;
      const isPending = !o.status || o.status === "รอ" || o.status === "pending";
      if (isPending && (o.orderQty || 0) > 0) {
        const key = (o.sku || "").trim().toUpperCase();
        m[key] = (m[key] || 0) + (o.orderQty || 0);
      }
    });
    return m;
  }, [data.orders, data.ordersFetchedAt, localPendingOrders]);

  // map SKU → รายชื่อคนที่สั่งค้างไว้ (ไม่ซ้ำ) — โชว์ใน OrderModal ให้ไปถามคนนั้นก่อนสั่งซ้ำ
  // แถวเก่าที่ยังไม่มีชื่อผู้สั่งจะถูกข้าม (ไม่โชว์ชื่อว่าง)
  const pendingOrderByMap = uM(() => {
    const m = {};
    (data.orders || []).forEach(o => {
      if (!o.sku || !o.orderedBy) return;
      const isPending = !o.status || o.status === "รอ" || o.status === "pending";
      if (!isPending) return;
      const key = (o.sku || "").trim().toUpperCase();
      if (!m[key]) m[key] = [];
      if (m[key].indexOf(o.orderedBy) < 0) m[key].push(o.orderedBy);
    });
    return m;
  }, [data.orders]);

  // map SKU → รายการออเดอร์ที่คลังจัดของเสร็จแล้ว (status "สำเร็จ") แต่ยังไม่ถูกส่งออกเป็น
  // shipment (ยังไม่ขึ้นรถ) — ใช้แสดง badge "จัดของแล้ว" ต่อจาก "สั่งแล้ว" กันพนักงานเข้าใจผิด
  // ว่ายังไม่มีใครจัดของให้ ทั้งที่คลังจัดเสร็จรอส่งอยู่
  const whReadyMap = uM(() => {
    const orders = data.orders || [];
    const m = {};
    orders.forEach(o => {
      if (!o.sku) return;
      if (o.status === "สำเร็จ" && (o.preparedQty || 0) > 0) {
        const key = (o.sku || "").trim().toUpperCase();
        (m[key] = m[key] || []).push(o);
      }
    });
    return m;
  }, [data.orders]);

  const sortFn = uC((a, b) => {
    switch (sortBy) {
      case "sku":        return compareSku(a, b);
      case "bestseller": return (b.soldQty - a.soldQty) || compareSku(a, b);
      case "revenue":    return (b.soldRev - a.soldRev) || compareSku(a, b);
      case "price-high": return ((b.price||0) - (a.price||0)) || compareSku(a, b);
      case "price-low":  return ((a.price||0) - (b.price||0)) || compareSku(a, b);
      case "vendor":     return (a.vendor||"zzz").localeCompare(b.vendor||"zzz") || compareSku(a, b);
      case "color": {
        const ao = a.color ? COLOR_ORDER.indexOf(a.color.name) : 99;
        const bo = b.color ? COLOR_ORDER.indexOf(b.color.name) : 99;
        return ((ao===-1?99:ao) - (bo===-1?99:bo)) || compareSku(a, b);
      }
      case "stock-low":  return (a.qty - b.qty) || compareSku(a, b);
      case "stock-high": return (b.qty - a.qty) || compareSku(a, b);
      case "name":       return a.name.localeCompare(b.name) || compareSku(a, b);
      default: return compareSku(a, b);
    }
  }, [sortBy]);

  const isGlobalSearch = globalSearch.trim().length > 0;
  const isGlobalVendor = !!globalVendor;

  // All vendors across every category (for the supplier picker)
  const allVendors = uM(() => {
    const m = {};
    products.forEach(p => {
      const v = p.vendor;
      if (!v) return;
      if (!m[v]) m[v] = { code: v, count: 0, totalQty: 0 };
      m[v].count++;
      m[v].totalQty += stockQty(p);
    });
    return Object.values(m).sort((a, b) => b.count - a.count);
  }, [products]);

  // ควรสั่ง = หน้าร้านเหลือ ≤12 && คลังยังมีของ (ไม่นับ MTO)
  const needsReorder = uC((p) => {
    if (p.isMTO) return false;
    return (p.qtyStore||0) <= 12 && (p.qtyWH||0) > 0;
  }, []);

  const filtered = uM(() => {
    const gq = globalSearch.trim();
    const applyCommon = (arr) => {
      let f = arr;
      if (gq && availableOnly) f = f.filter(p => Number(p.qtyStore) > 0 || Number(p.qtyWH) > 0);
      if (gq && role === "owner" && minSearchPrice !== "") f = f.filter(p => p.price !== "" && p.price != null && Number(p.price) >= Number(minSearchPrice));
      if (gq && role === "owner" && maxSearchPrice !== "") f = f.filter(p => p.price !== "" && p.price != null && Number(p.price) <= Number(maxSearchPrice));
      if (reorderFilter) f = f.filter(needsReorder);
      // ⭐ ของฉัน — อยู่ใน applyCommon จึงมีผลทุกโหมด (ค้นหาทั้งระบบ/เลือกร้าน/เลือกหมวด)
      // หมวดที่ใช้ร่วมกัน (อุปกรณ์สำนักงาน/ของตกแต่ง) ผ่านเสมอ — ดูเหตุผลที่ SHARED_CATS
      if (mineOnly) f = f.filter(p => mySkus.has(p.sku) || isSharedCat(p.cat));
      return f;
    };
    const purchaseSort = (a, b) => (a.qtyStore||0) - (b.qtyStore||0);
    const finalSort = purchasePlanMode ? purchaseSort : sortFn;
    // ── Global vendor mode ──────────────────────────────────────────
    const finish = list => dmjCatalogSearch([...list].sort(finalSort), gq, role);
    if (globalVendor) {
      let f = products.filter(p => p.cat && p.cat !== "ไม่มีรหัสสินค้า" && p.vendor === globalVendor);
      f = applyCommon(f);
      return finish(f);
    }
    if (gq && !active) {
      // Global: search across all categories (no category selected)
      // ยังกรอง สี/ร้าน/สินค้าจม/ของใหม่ ต่อได้ (ให้ค้นหาแล้วเลือกฟิลเตอร์ทีหลังได้)
      let f = products.filter(p => p.sku || (p.cat && p.cat !== "ไม่มีรหัสสินค้า"));
      f = applyCommon(f);
      if (colorFilter)    f = f.filter(p => p.color && p.color.name === colorFilter);
      if (supplierFilter) f = f.filter(p => (p.vendor || p.lastSupplier) === supplierFilter);
      if (deadFilter)     f = f.filter(p => p.deadMonths === null || p.deadMonths >= deadFilter);
      if (newStockFilter) f = f.filter(p => isNew45(p.lastStockInDate));
      return finish(f);
    }
    // Normal: filter by active category ("" = ทั้งหมด)
    let f = active === ""
      ? products.filter(p => p.cat && p.cat !== "ไม่มีรหัสสินค้า")
      : products.filter(p => p.cat === active);
    f = applyCommon(f);
    if (colorFilter) f = f.filter(p => p.color && p.color.name === colorFilter);
    if (supplierFilter) f = f.filter(p => (p.vendor || p.lastSupplier) === supplierFilter);
    if (deadFilter)     f = f.filter(p => p.deadMonths === null || p.deadMonths >= deadFilter);
    if (newStockFilter) f = f.filter(p => isNew45(p.lastStockInDate));
    return finish(f);
  }, [products, active, globalSearch, availableOnly, minSearchPrice, maxSearchPrice, globalVendor, colorFilter, supplierFilter, deadFilter, newStockFilter, reorderFilter, needsReorder, sortFn, purchasePlanMode, mineOnly, mySkus, role]);

  // reset page เมื่อ filter/category/search เปลี่ยน
  uE(() => { setPage(1); }, [active, globalSearch, availableOnly, minSearchPrice, maxSearchPrice, globalVendor, colorFilter, supplierFilter, deadFilter, newStockFilter, reorderFilter, sortBy, purchasePlanMode, mineOnly]);

  // เปิดโหมด ⭐ ของฉัน ขณะที่ค้างอยู่ในหมวดที่ไม่ใช่ของเรา → เด้งกลับ "ทั้งหมด"
  // ไม่ทำ = ค้างอยู่ในหมวดที่หายไปจากเมนูแล้ว เห็นรายการว่างเปล่าโดยกดเปลี่ยนหมวดกลับไม่ได้
  uE(() => {
    if (mineOnly && active && navCats.indexOf(active) < 0) setActive("");
  }, [mineOnly, active, navCats]);

  // กดแจ้งเตือน "ของหมดหน้าร้าน — คลังยังมี" → เปิดหน้านี้ในตัวกรอง "🛒 ควรสั่ง" ให้เลย
  // ⚠️ ต้องล้างตัวกรองอื่นที่ "ซ่อนของ" ออกให้หมดก่อน — คนที่ค้างไว้ที่หมวดใดหมวดหนึ่ง /
  //    โหมด ⭐ ของฉัน / คำค้น / ตัวกรองสี-ร้าน จะเห็นรายการว่างเปล่าทั้งที่ของอยู่ครบ
  //    แล้วแยกไม่ออกจาก "แอปพัง" (หลักเดียวกับที่ useSkuFocus ของแท็บ orders ดึง filter
  //    กลับเป็น "ทั้งหมด" ก่อนเสมอ) · ตัวกรองปลายทางคุมด้วย needsReorder ตัวเดียวพอ
  useViewIntent("categories", (v) => {
    if (v !== "reorder") return;
    setActive(""); setMineOnly(false); setGlobalSearch("");
    setGlobalVendor(null); setColorFilter(null); setSupplierFilter(null);
    setDeadFilter(null); setNewStockFilter(false);
    setReorderFilter(true);
  });

  // pagination — 20 รายการต่อหน้า
  const PAGE_SIZE = 20;
  const visible = filtered.slice((page-1)*PAGE_SIZE, page*PAGE_SIZE);


  // ── จัดกลุ่มตามร้าน (group filtered set by supplier) ──
  // ใช้ชื่อร้านที่อ่านง่าย: lastSupplier (ชื่อ) ก่อน แล้วค่อย vendor (รหัส)
  const supplierGroups = uM(() => {
    if (viewMode !== 'supplier') return [];
    const m = {};
    const NONE = "ไม่ระบุร้าน";
    filtered.forEach(p => {
      const key = p.lastSupplier || p.vendor || NONE;
      if (!m[key]) m[key] = { name: key, items: [], out: 0, low: 0 };
      m[key].items.push(p);
      if (!p.isMTO) {
        const q = stockQty(p);
        if (q <= 0) m[key].out++;
        else if (q <= 36) m[key].low++;
      }
    });
    return Object.values(m).sort((a, b) => {
      if (a.name === NONE) return 1;
      if (b.name === NONE) return -1;
      // ร้านที่มีของหมดก่อน แล้วเรียงตามชื่อ
      if ((a.out > 0) !== (b.out > 0)) return a.out > 0 ? -1 : 1;
      return a.name.localeCompare(b.name, "th");
    });
  }, [filtered, viewMode]);

  // ── จัดกลุ่มตาม supplier สำหรับ purchase plan mode ──
  const purchaseGroups = uM(function() {
    if (!purchasePlanMode) return [];
    var m = {};
    filtered.forEach(function(p) {
      if (p.isMTO) return;
      var sup = (p.lastSupplier || p.vendor || "ไม่ระบุร้าน").trim();
      if (!m[sup]) m[sup] = [];
      m[sup].push(p);
    });
    return Object.keys(m)
      .map(function(name) {
        var items = m[name];
        var hasOOS   = items.some(function(p){ return (p.qtyWH||0) <= 0; });
        var hasLow   = items.some(function(p){ return (p.qtyWH||0) <= 10; });
        var urgency  = hasOOS ? "urgent" : hasLow ? "warn" : "good";
        var lowCount = items.filter(function(p){ return (p.qtyWH||0) <= 10; }).length;
        var totalRev = items.reduce(function(s,p){ return s + (p.soldRev||0); }, 0);
        return { name: name, items: items, urgency: urgency, lowCount: lowCount, totalRev: totalRev };
      })
      .sort(function(a,b) {
        var rank = { urgent:0, warn:1, good:2 };
        if (rank[a.urgency] !== rank[b.urgency]) return rank[a.urgency] - rank[b.urgency];
        return b.totalRev - a.totalRev;
      });
  }, [purchasePlanMode, filtered]);

  // reset supplierPage เมื่อ filter/mode/category เปลี่ยน
  uE(function() { setSupplierPage(0); }, [purchasePlanMode, active, globalSearch, colorFilter, supplierFilter, deadFilter, newStockFilter, reorderFilter]);

  // handleSendStockCheck ย้ายไปอยู่ใน floating button modal แล้ว

  // Compute reason tags per product (within this category sort)
  const totalCatRev = filtered.reduce((s,p) => s + p.soldRev, 0);
  const reasonMap = uM(() => {
    const map = {};
    filtered.forEach((p, idx) => {
      const tags = [];
      // ตัดเดือนปัจจุบันออก — ครึ่งหลังจะถูกเดือนที่เพิ่งเริ่ม (ยอดเกือบ 0) ถ่วงจนป้าย
      // "กำลังมาแรง" หายไปจากสินค้าที่มาแรงจริงทุกต้นเดือน
      const m = completeMonths(p.monthly || []);
      // Rising trend: late half avg > early half avg × 1.4
      if (m.length >= 4) {
        const half = Math.floor(m.length / 2);
        const early = m.slice(0, half).reduce((s,x) => s + x.qty, 0) / half;
        const late  = m.slice(half).reduce((s,x) => s + x.qty, 0) / (m.length - half);
        if (early > 0 && late >= early * 1.4) tags.push({ text:"กำลังมาแรง 📈", color:"#2a9b56" });
      }
      // Consistent: sold in 3+ months
      const soldMonths = m.filter(x => x.qty > 0).length;
      if (soldMonths >= 3 && idx > 0) tags.push({ text:"ขายสม่ำเสมอ", color:"#1f6f8b" });
      // High turnover: soldQty > stock
      if (stockQty(p) > 0 && p.soldQty > stockQty(p) * 2) tags.push({ text:"ขายเร็ว ⚡", color:"#c2570a" });
      // Top revenue contributor in cat
      if (totalCatRev > 0 && p.soldRev / totalCatRev > 0.15 && idx > 0)
        tags.push({ text:`${(p.soldRev/totalCatRev*100).toFixed(0)}% รายได้หมวด`, color:"#a07417" });
      // New arrival
      if (p.lastStockInISO) {
        const daysAgo = (Date.now() - new Date(p.lastStockInISO).getTime()) / 86400000;
        if (daysAgo <= 30) tags.push({ text:"สินค้าใหม่ 🆕", color:"#705d96" });
      }
      map[p.sku] = tags.slice(0, 2);
    });
    return map;
  }, [filtered, totalCatRev]);

  // base list ของหมวดที่เลือก ("" = ทั้งหมด) — คำนวณครั้งเดียว ใช้ร่วม catStats/supplierList/colorChips
  // เดิม 3 memo นี้ต่าง filter products ซ้ำกันคนละรอบ (O(n)×3) — รวมเป็นรอบเดียว
  // Include uncategorized SKUs in search without changing the default category totals.
  const searchBase = uM(() => active ? products.filter(p=>p.cat===active) :
    products.filter(p=>p.sku || (p.cat && p.cat!=="ไม่มีรหัสสินค้า")), [products,active]);
  const categoryBase = uM(() =>
    active === ""
      ? products.filter(p => p.cat && p.cat !== "ไม่มีรหัสสินค้า")
      : products.filter(p => p.cat === active)
  , [products, active]);

  // base สำหรับชิปตัวกรอง สี/ร้าน — เคารพหมวด + คำค้นหา (แต่ไม่รวม color/supplier เอง กัน loop)
  // → ค้นหาแล้ว ชิปร้าน/สีจะเหลือเฉพาะที่เกี่ยวกับผลค้นหา ไม่ใช่ทั้งคลัง
  const refineBase = uM(() => dmjCatalogSearch(globalSearch.trim() ? searchBase : categoryBase, globalSearch, role), [categoryBase, searchBase, globalSearch, role]);

  const catStats = uM(() => {
    const f = categoryBase;
    return {
      n: f.length,
      stock: f.reduce((s,p)=>s+stockQty(p),0),
      sold: f.reduce((s,p)=>s+p.soldQty,0),
      rev: f.reduce((s,p)=>s+p.soldRev,0),
      stockValue: f.reduce((s,p)=>s+(stockQty(p)*p.price),0),
    };
  }, [categoryBase]);

  // Supplier list for this category (ใช้สำหรับ dropdown filter)
  const supplierList = uM(() => {
    const m = {};
    const base = refineBase;
    base.forEach(p => {
      const s = p.vendor || p.lastSupplier;
      // กรองชื่อขยะ: array รั่วจาก GAS ("[Ljava.lang.Object;@...") / ว่าง
      if (s && typeof s === "string" && !s.startsWith("[L")) m[s] = (m[s] || 0) + 1;
    });
    return Object.entries(m).map(([name, count]) => ({ name, count }))
      .sort((a,b) => b.count - a.count);
  }, [refineBase]);

  // ── ปุ่มลอย 📤 ส่งคำขอเช็คสต็อก: ฐานสินค้า + union ของ 2 แหล่ง (Option B) ──────────────
  // ฐานสินค้าของโมดัลนี้ = ทั้งคลังเสมอ ไม่ผูกกับหมวด/คำค้นหน้าหลักที่เปิดค้างอยู่ (ต่างจาก
  // refineBase ด้านบนโดยตั้งใจ — ปุ่มลอยเป็น action ระดับร้าน ไม่ใช่ของหมวดที่กำลังดูอยู่)
  const checkBase = uM(() =>
    products.filter(p => p.cat && p.cat !== "ไม่มีรหัสสินค้า")
  , [products]);

  const checkSupplierList = uM(() => {
    const m = {};
    checkBase.forEach(p => {
      const s = p.vendor || p.lastSupplier;
      // กรองชื่อขยะ: array รั่วจาก GAS ("[Ljava.lang.Object;@...") / ว่าง
      if (s && typeof s === "string" && !s.startsWith("[L")) m[s] = (m[s] || 0) + 1;
    });
    return Object.entries(m).map(([name, count]) => ({ name, count }))
      .sort((a,b) => b.count - a.count);
  }, [checkBase]);

  // กรอง supplier ตามช่องค้นหาใน modal (multi-token AND-match)
  // ⚠️ อิง checkSupplierList (ทั้งคลัง) ไม่ใช่ supplierList (ผูกหมวด/คำค้นหน้าหลักที่เปิดค้างไว้)
  // ไม่งั้นชิปในโมดัลส่งคำขอเช็คสต็อกจะโชว์ไม่ตรงกับของที่กดส่งจริง (ดู Plan §0 ข้อ 5-7)
  const checkSupplierFiltered = uM(() => {
    const q = checkSearch.trim().toLowerCase();
    if (!q) return checkSupplierList;
    const tokens = q.split(/\s+/);
    return checkSupplierList.filter(s => {
      const hay = s.name.toLowerCase();
      return tokens.every(t => hay.includes(t));
    });
  }, [checkSupplierList, checkSearch]);

  // ผลค้นชื่อสินค้าต่อเทอม (แท็บ 🔍) — แยกผลรายเทอมไว้ (ไม่รวมเป็นก้อนเดียว) เพื่อบอกได้ว่า
  // เทอมไหน "ไม่เจอ" — ห้ามเงียบ (เจ้าของพิมพ์ 5 คำแล้วเข้าระบบ 4 คำต้องรู้ตัว ไม่ใช่เดาว่าครบ)
  // ⚠️ ชั้นสำรอง (Phase 2) ทำงานเฉพาะเมื่อค้นตรง ๆ ได้ 0 ผลลัพธ์**ทั้งเทอม** — ไม่ใช่ทำเสมอ
  // (เช่น "เบอร์รี่แดง" spelled ต่างจาก catalog แค่คำเดียว "แดง" ที่สะกดถูกอยู่แล้วยัง match ได้
  // ตามปกติหลัง normalize ทั้งคู่ ไม่ต้องแยก logic ระดับ token — ดู Plan §3 Phase 2 ข้อ 2)
  const checkKeywordResult = uM(() => matchStockCheckTerms(checkKeyword, checkBase), [checkKeyword, checkBase]);

  // ทางลัดวางข้อความงาน — วิเคราะห์ให้ดูก่อน และยังไม่แตะ selection จริงจนกด "เพิ่มเข้ารายการ"
  const checkPasteParsed = uM(() =>
    parseStockCheckPaste(checkPasteText, checkBase, checkSupplierList)
  , [checkPasteText, checkBase, checkSupplierList]);
  const checkPasteKeywordResult = uM(() =>
    matchStockCheckTerms(checkPasteParsed.terms.join("\n"), checkBase)
  , [checkPasteParsed, checkBase]);
  const checkPasteCandidateSkus = uM(() => {
    const out = new Set(checkPasteParsed.skus);
    const sups = new Set(checkPasteParsed.suppliers);
    checkBase.forEach(p => { if (sups.has(p.vendor || p.lastSupplier)) out.add(p.sku); });
    checkPasteKeywordResult.forEach(r => r.skus.forEach(sku => out.add(sku)));
    return out;
  }, [checkPasteParsed, checkPasteKeywordResult, checkBase]);

  // ── แท็บ 🏷️ หมวด (Phase 3) — ใช้ allCats (รายชื่อ+ลำดับหมวดที่มีอยู่แล้วในไฟล์นี้) เก็บ SKU
  // ต่อหมวดจาก checkBase ไว้ในตัวเลย (ทั้งคลังเสมอ เหมือน checkSupplierList) กันการ filter
  // checkBase ซ้ำต่อชิปตอน render · ไม่ใช้ navCats เพราะนั่นถูกกรองด้วยโหมด ⭐ ของฉันแล้ว
  const checkCategoryChips = uM(() => {
    const m = {};
    checkBase.forEach(p => { if (p.cat) (m[p.cat] || (m[p.cat] = [])).push(p.sku); });
    return allCats.map(c => ({ name: c, skus: m[c] || [] }));
  }, [allCats, checkBase]);

  // ── แท็บ 🎨 สี (Phase 3) — pattern เดียวกับ colorChips ที่มีอยู่แล้ว แต่อิง checkBase
  // (ทั้งคลัง) แทน refineBase (ผูกหมวด/คำค้นหน้าหลัก) ตามกฎเดียวกับ checkSupplierList
  const checkColorChips = uM(() => {
    const m = {};
    checkBase.forEach(p => {
      if (p.color) { if (!m[p.color.name]) m[p.color.name] = { skus: [], hex: p.color.hex }; m[p.color.name].skus.push(p.sku); }
    });
    return Object.entries(m).map(([name, v]) => ({ name, hex: v.hex, skus: v.skus }))
      .sort((a,b) => (COLOR_ORDER.indexOf(a.name)===-1?99:COLOR_ORDER.indexOf(a.name)) -
                     (COLOR_ORDER.indexOf(b.name)===-1?99:COLOR_ORDER.indexOf(b.name)));
  }, [checkBase]);

  // sku → ชื่อสี (เฉพาะที่มีสี) — ใช้กรองต่อจากแท็บ 🔍/🏷️ ด้วย checkColorFilter เท่านั้น
  // (แท็บ 🎨 เองใช้ checkColorChips ตรง ๆ ไม่ต้องผ่าน map นี้)
  const checkSkuColorMap = uM(() => {
    const m = {};
    checkBase.forEach(p => { if (p.color) m[p.sku] = p.color.name; });
    return m;
  }, [checkBase]);

  // ── SKU "จริง" ของแท็บ 🔍/🏷️ หลังกรองด้วย checkColorFilter + toggle รวมของสะกดคล้ายกัน
  // (checkKeywordExpand) — ใช้จุดเดียวทั้งตอน render ปุ่ม/นับจำนวน และตอนคำนวณ checkSourceLabel
  // กันสองที่คำนวณคนละสูตรแล้วไม่ตรงกัน (ไม่ใช่ uM เพราะแค่ filter อาร์เรย์สั้น ๆ ตอนถูกเรียก
  // ไม่คุ้มจะ memo แยก — reference ค่าจาก closure ของ render รอบปัจจุบันเสมอ)
  function checkKeywordEffSkus(r) {
    const base = (r.exact && checkKeywordExpand.has(r.term)) ? r.skus.concat(r.broaderSkus || []) : r.skus;
    return checkColorFilter ? base.filter(function(sku){ return checkSkuColorMap[sku] === checkColorFilter; }) : base;
  }
  function checkCategoryEffSkus(c) {
    return checkColorFilter ? c.skus.filter(function(sku){ return checkSkuColorMap[sku] === checkColorFilter; }) : c.skus;
  }

  // SKU ที่ derive สดจากแท็บ 🏭 ร้านค้า (เหมือนของเดิมทุกประการ — ไม่แตะ checkSuppliers เลย)
  const checkSupplierSkus = uM(() =>
    checkBase.filter(p => checkSuppliers.has(p.vendor || p.lastSupplier))
  , [checkBase, checkSuppliers]);

  // ⚠️ จุดรวม union เดียวของทั้งระบบ (กฎเหล็ก Plan §2 ข้อ 3) — badge/พรีวิว/ปุ่มส่งอ่านจากตัวนี้
  // ที่เดียว ห้ามมี products.filter(...) ซ้ำที่ไหนอีก · checkSuppliers (🏭) กับ checkPicked (🔍)
  // เป็นคนละแหล่งเด็ดขาด ไม่ผูกกัน — ถอนชิปร้านค้าจึงไม่กระทบ SKU ที่มาจากแท็บค้นชื่อเลย
  const checkFinalSkus = uM(() => {
    const merged = new Set(checkSupplierSkus.map(p => p.sku));
    checkPicked.forEach(sku => merged.add(sku));
    checkExcluded.forEach(sku => merged.delete(sku));
    return merged;
  }, [checkSupplierSkus, checkPicked, checkExcluded]);

  const checkFinalProducts = uM(() => {
    if (!checkFinalSkus.size) return [];
    const bySku = {};
    checkBase.forEach(p => { bySku[p.sku] = p; });
    return Array.from(checkFinalSkus).map(sku => bySku[sku]).filter(Boolean);
  }, [checkFinalSkus, checkBase]);

  // ── sourceLabel (Phase 4) — ข้อความสรุป "เลือกด้วยวิธีไหน" ให้แจ้งเตือน/การ์ดติดตามคำขอ ──────
  // ประกอบจาก "ทุกแท็บที่มีส่วนร่วมจริง" ไม่ใช่แค่แท็บที่เปิดอยู่ตอนกดส่ง — Option B สะสมข้ามแท็บ
  // ได้ (เลือกร้าน DS ในแท็บ 🏭 แล้วสลับไปพิมพ์ค้น "โบตั๋น" ในแท็บ 🔍 ต้องเห็นทั้งคู่ในแจ้งเตือน
  // ไม่ใช่แค่แท็บสุดท้าย — ดู docs/PLAN-STOCKCHECK-KEYWORD-SELECT.md Phase 4 ข้อ 6)
  // ⚠️ ไม่ใช่ provenance tracking จริง — Option B ไม่เก็บว่า SKU ไหนมาจากแท็บไหน (กฎเหล็ก Plan §2
  // ข้อ 5) ที่นี่ใช้วิธีเดียวกับที่ชิปโชว์ "✓ เพิ่มแล้ว" อยู่แล้ว: เทอม/หมวด/สีใดที่ "ทุก SKU ของมัน
  // อยู่ใน checkPicked ครบ" ถือว่าเป็นแหล่งที่มีส่วนร่วม (สอดคล้องกับสิ่งที่ผู้ใช้เห็นบนจอ)
  // ⚠️ ใช้ checkKeywordEffSkus/checkCategoryEffSkus ตัวเดียวกับที่ render ปุ่ม/นับจำนวน — ไม่งั้น
  // เลือกด้วย "ชื่อ/หมวด + กรองสี" (checkColorFilter) แล้ว sourceLabel จะไม่เห็นว่ามีส่วนร่วมเลย
  // (เช็ค c.skus/r.skus แบบเดิมที่ไม่ผ่านสีจะไม่มีวัน "ครบทุกตัวใน checkPicked" เพราะเราเพิ่ม
  // แค่ SKU ที่ตรงสีเข้าไป ไม่ใช่ทั้งกลุ่ม) — เป็นคลาสบั๊กเดียวกับที่ Plan เตือนไว้ตลอดทั้งไฟล์นี้
  const checkSourceLabel = uM(() => {
    const segments = [];
    if (checkSuppliers.size) segments.push("🏭 " + Array.from(checkSuppliers).join(", "));
    const terms = checkKeywordResult
      .filter(r => { const eff = checkKeywordEffSkus(r); return eff.length > 0 && eff.every(sku => checkPicked.has(sku)); })
      .map(r => r.term);
    if (terms.length) segments.push("🔍 " + terms.join(", ") + (checkColorFilter ? " (สี" + checkColorFilter + ")" : ""));
    const cats = checkCategoryChips
      .filter(c => { const eff = checkCategoryEffSkus(c); return eff.length > 0 && eff.every(sku => checkPicked.has(sku)); })
      .map(c => c.name);
    if (cats.length) segments.push("🏷️ " + cats.join(", ") + (checkColorFilter ? " (สี" + checkColorFilter + ")" : ""));
    const colors = checkColorChips
      .filter(c => c.skus.length > 0 && c.skus.every(sku => checkPicked.has(sku)))
      .map(c => c.name);
    if (colors.length) segments.push("🎨 " + colors.join(", "));
    return segments.join(" · ");
  }, [checkSuppliers, checkKeywordResult, checkCategoryChips, checkColorChips, checkPicked, checkColorFilter, checkKeywordExpand, checkSkuColorMap]);

  // เพดาน render ของบล็อก "รายการที่จะส่ง" — เลือกทั้งหมวด/หลายร้านพร้อมกันอาจได้เป็นร้อย SKU
  // render การ์ดรูปทุกใบพร้อมกันเสี่ยงจอค้างบนมือถือเครื่องพนักงาน (ดู Plan §3 Phase 1 ข้อ 7)
  const CHECK_PREVIEW_CAP = 30;
  const checkPreviewShown = checkShowAll ? checkFinalProducts : checkFinalProducts.slice(0, CHECK_PREVIEW_CAP);

  // ปิดโมดัล/ส่งสำเร็จ — reset ตะกร้าใหม่ (checkMode/checkKeyword/checkPicked/checkExcluded/
  // checkShowAll/checkColorFilter/checkKeywordExpand) ทั้งชุดเสมอ กัน SKU/ตัวกรองจากคำขอก่อนหน้า
  // ค้างมาปนกับคำขอครั้งใหม่โดยไม่มีใครสังเกต
  // ⚠️ ไม่แตะ checkSuppliers/checkSearch — ของเดิมค้างได้ตามพฤติกรรมเดิม (ดู Plan §3 Phase 1 ข้อ 9)
  function resetCheckPicker() {
    setCheckMode("supplier");
    setCheckKeyword("");
    setCheckPasteText("");
    setCheckPicked(new Set());
    setCheckExcluded(new Set());
    setCheckShowAll(false);
    setCheckColorFilter(null);
    setCheckKeywordExpand(new Set());
  }

  // Colors in this category for filter chips
  const colorChips = uM(() => {
    const m = {};
    refineBase.forEach(p => {
      if (p.color) { if (!m[p.color.name]) m[p.color.name] = { count: 0, hex: p.color.hex }; m[p.color.name].count++; }
    });
    return Object.entries(m).map(([name, v]) => ({ name, ...v }))
      .sort((a,b) => (COLOR_ORDER.indexOf(a.name)===-1?99:COLOR_ORDER.indexOf(a.name)) -
                     (COLOR_ORDER.indexOf(b.name)===-1?99:COLOR_ORDER.indexOf(b.name)));
  }, [refineBase]);

  const color = catColor(active, allCats);

  return (
    <div style={{width:"100%",minWidth:0,boxSizing:"border-box",overflowX:"hidden"}}>
      <div className="page-head">
        <div>
          <div className="page-title">{t("หมวดหมู่สินค้า")}</div>
          <div className="page-sub">{purchasePlanMode ? `เรียงจากสต็อกหน้าร้านน้อยสุด · ${filtered.length} รายการ` : "ดูสินค้าทุกตัวในแต่ละหมวด · เรียงตามขายดี / ราคา / Supplier / สี"}</div>
        </div>
        {role === "owner" && (
          <div style={{display:"flex",gap:8,alignItems:"center",flexShrink:0}}>
            <div style={{display:"flex",gap:4,border:"1px solid #e5e7eb",borderRadius:8,overflow:"hidden"}}>
              <button onClick={() => setPurchasePlanMode(false)}
                style={{padding:"6px 14px",fontSize:13,border:"none",fontFamily:"inherit",cursor:"pointer",
                        background:!purchasePlanMode?"#2563eb":"#f9fafb",
                        color:!purchasePlanMode?"#fff":"#374151"}}>
                🛍️ ดูสินค้า
              </button>
              <button onClick={() => setPurchasePlanMode(true)}
                style={{padding:"6px 14px",fontSize:13,border:"none",fontFamily:"inherit",cursor:"pointer",
                        background:purchasePlanMode?"#2563eb":"#f9fafb",
                        color:purchasePlanMode?"#fff":"#374151"}}>
                📋 จัดซื้อ
              </button>
            </div>
          </div>
        )}
      </div>

      {/* งานที่มอบหมายให้คนที่ล็อกอินอยู่ (MTO) — วางบนสุดเพราะ role ส่วนใหญ่ลงมาเจอแท็บนี้ก่อน
          ไม่ได้ล็อกอิน/ไม่มีงานค้าง → MyJobsCard คืน null เอง ไม่กินที่ */}
      <MyJobsCard data={data} onNav={onNav} />

      {/* ⭐ สินค้าที่ฉันดูแล — การ์ดทางลัด วางคู่กับ "งานของฉัน" ให้เป็นชุดเดียวกัน
          (คนที่ไม่ถนัดเทคโนโลยีจำ "การ์ดสีเหลืองบนสุด" ได้ง่ายกว่าเมนู)
          ยังไม่กดดาวไว้เลย → ไม่โชว์ ไม่กินที่ · หลักเดียวกับ MyJobsCard */}
      {showMineUI && (
        <button onClick={() => {
                  setMineOnly(v => !v);
                  if (!mineOnly && listTopRef.current) {
                    setTimeout(() => listTopRef.current &&
                      listTopRef.current.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
                  }
                }}
          style={{ width:"100%", textAlign:"left", cursor:"pointer", fontFamily:"inherit",
                   background: mineOnly ? "#fef3c7" : "#fff8e1",
                   border: `1.5px solid ${mineOnly ? "#b45309" : "#f59e0b"}`,
                   borderRadius:14, padding:"14px 16px", marginBottom:16,
                   display:"flex", alignItems:"center", gap:10 }}>
          <span style={{fontSize:20}}>⭐</span>
          <div style={{flex:1, minWidth:0}}>
            <div style={{fontSize:15, fontWeight:800, color:"#a07417"}}>
              สินค้าที่ฉันดูแล — {fmtN(mySkus.size)} รายการ
            </div>
            <div style={{fontSize:12, color:"var(--muted)", marginTop:2}}>
              {mineOnly
                ? t("กำลังดูของฉัน + ของใช้ร่วมกัน (อุปกรณ์สำนักงาน/ของตกแต่ง) · แตะเพื่อดูทั้งหมด")
                : t("แตะเพื่อดูเฉพาะของฉัน")}
            </div>
          </div>
          <span style={{fontSize:18, color:"var(--g-600)", flexShrink:0}}>{mineOnly ? "✕" : "›"}</span>
        </button>
      )}

      <CatalogPhotoSearch products={products} onSelect={sku => {
        setActive(""); setMineOnly(false); setGlobalVendor(null);
        setColorFilter(null); setSupplierFilter(null); setDeadFilter(null);
        setNewStockFilter(false); setReorderFilter(false); setAvailableOnly(false);
        setMinSearchPrice(""); setMaxSearchPrice(""); setPurchasePlanMode(false);
        setViewMode("grid"); setPage(1); setGlobalSearch(sku);
      }}/>

      {/* ── Global Search Bar ── */}
      <div style={{marginBottom:14}}>
        <div style={{display:"flex",gap:8,alignItems:"center"}}>
        <div style={{position:"relative",flex:1}}>
          <span style={{position:"absolute",left:12,top:"50%",transform:"translateY(-50%)",
                        color:"var(--muted)",pointerEvents:"none",display:"flex"}}>
            <Icon d={["M11 19 A8 8 0 1 0 11 3 a8 8 0 0 0 0 16 Z","M21 21 L16.65 16.65"]} size={17}/>
          </span>
          <input
            value={globalSearch}
            onChange={e => setGlobalSearch(e.target.value)}
            placeholder={t("ค้นหาสินค้าทั้งหมด (SKU / ชื่อ)...")}
            style={{
              width:"100%", padding:"11px 40px 11px 38px",
              borderRadius:12, fontSize:15, fontFamily:"inherit",
              border: isGlobalSearch ? "2px solid var(--g-500)" : "1.5px solid var(--bdr)",
              background: isGlobalSearch ? "#f0fdf4" : "#fafcf7",
              boxSizing:"border-box", outline:"none",
              transition:"border-color .15s, background .15s",
            }}/>
          {isGlobalSearch && (
            <button onClick={() => setGlobalSearch("")}
              style={{
                position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",
                background:"none",border:"none",cursor:"pointer",
                color:"var(--muted)",fontSize:18,lineHeight:1,padding:"4px",
              }}>✕</button>
          )}
        </div>
        <ScanButton size={44} onScan={sku => setGlobalSearch(sku)}
          style={{borderRadius:12,border:"1.5px solid var(--bdr)",background:"#fafcf7"}}/>
        </div>
        <DmjTraitPicker products={searchBase} onApply={setGlobalSearch}/>
        {isGlobalSearch && (
          <details style={{marginTop: 8}}>
            <summary>{t("ตัวกรองการค้นหา")}</summary>
            <div className="product-search-filters">
              <label><input type="checkbox" checked={availableOnly} onChange={event => setAvailableOnly(event.target.checked)}/> มีของในร้านหรือคลัง</label>
              {role === "owner" && <>
                <label>ราคาต่ำสุด <input type="number" min="0" value={minSearchPrice} onChange={event => setMinSearchPrice(event.target.value)}/></label>
                <label>ราคาสูงสุด <input type="number" min="0" value={maxSearchPrice} onChange={event => setMaxSearchPrice(event.target.value)}/></label>
              </>}
            </div>
          </details>
        )}
        {isGlobalSearch && (
          <div style={{
            marginTop:6, fontSize:12.5, color:"var(--g-700)", fontWeight:600,
            display:"flex", alignItems:"center", gap:6,
          }}>
            <span style={{width:8,height:8,borderRadius:"50%",background:"var(--g-500)",display:"inline-block"}}/>
            พบ {filtered.length} รายการ {active ? `ในหมวด: ${active}` : (mineOnly ? "จากสินค้าที่ฉันดูแล" : "จากทุกหมวดหมู่")}
            {mineOnly && active && !isSharedCat(active) && <span style={{color:"#a07417"}}>· {t("เฉพาะของฉัน")}</span>}
            {filtered.length === 0 && <span style={{color:"var(--muted)",fontWeight:400}}>— {t("ลองค้นหาด้วยคำอื่น")}</span>}
          </div>
        )}

        {/* ── Supplier input ── */}
        {allVendors.length > 0 && !isGlobalSearch && (
          <div style={{marginTop:10, position:"relative"}}>
            <datalist id="vendor-list">
              {allVendors.map(v => <option key={v.code} value={v.code}/>)}
            </datalist>
            <input
              list="vendor-list"
              placeholder={`🏭 ${t("พิมพ์ชื่อ Supplier...")}`}
              value={globalVendor || ""}
              onChange={e => {
                const val = e.target.value.trim();
                const match = allVendors.find(v => v.code.toUpperCase() === val.toUpperCase());
                const newVendor = match ? match.code : (val === "" ? null : val || null);
                setGlobalVendor(newVendor);
                if (newVendor) setReorderFilter(false);
                setPage(1);
              }}
              style={{
                width:"100%", padding:"11px 40px 11px 14px",
                borderRadius:10, fontSize:14, fontFamily:"monospace",
                fontWeight:700,
                border: globalVendor ? "2px solid var(--g-500)" : "1.5px solid var(--bdr)",
                background: globalVendor ? "#f0fdf4" : "#fff",
                boxSizing:"border-box", outline:"none",
              }}
            />
            {globalVendor && (
              <button onClick={() => { setGlobalVendor(null); setPage(1); }}
                style={{position:"absolute", right:10, top:"50%", transform:"translateY(-50%)",
                        background:"none", border:"none", cursor:"pointer",
                        fontSize:18, color:"var(--muted)", lineHeight:1, padding:"4px"}}>
                ✕
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Category Dropdown (mobile) / removed pill nav ── */}
      {!isGlobalVendor && (
        <div style={{marginBottom:14}}>
          <select
            value={mineOnly && !active ? "__MINE__" : active}
            onChange={e => {
              const v = e.target.value;
              // "__MINE__" ไม่ใช่หมวดจริง — แปลงเป็น filter เสริม + active="" (ดูคอมเมนต์ที่ state)
              // เลือก "หมวด" ระหว่างอยู่ในโหมดของฉัน = เจาะดูหมวดนั้นเฉพาะของฉัน (คงโหมดไว้)
              // ทางออกจากโหมดคือ "📋 ทั้งหมด" กับการ์ดเหลืองด้านบน — ไม่งั้นเมนูที่เพิ่งกรองให้
              // จะไร้ความหมาย เพราะกดอันไหนก็เด้งกลับไปเห็นของทุกคน
              if (v === "__MINE__") { setMineOnly(true); setActive(""); }
              else if (v === "")    { setMineOnly(false); setActive(""); }
              else                  { setActive(v); }
              setColorFilter(null); setSupplierFilter(null); setDeadFilter(null); setNewStockFilter(false); setPage(1);
            }}
            style={{
              width:"100%", padding:"10px 14px", borderRadius:12,
              border:"1.5px solid var(--bdr)", background:"#fafcf7",
              fontSize:14, fontWeight:600, fontFamily:"inherit",
              cursor:"pointer", boxSizing:"border-box",
              color:"var(--text)", outline:"none",
            }}>
            {showMineUI && <option value="__MINE__">⭐ {t("ของฉัน")} ({mySkus.size})</option>}
            <option value="">📋 {t("ทั้งหมด")} ({products.filter(p => p.cat && p.cat !== "ไม่มีรหัสสินค้า").length})</option>
            {navCats.map(c => (
              <option key={c} value={c}>
                {CAT_EMOJI[c] || "📁"} {c} ({catCount(c)}){mineOnly && isSharedCat(c) ? " · ใช้ร่วมกัน" : ""}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="cat-layout"
           style={isGlobalVendor || isGlobalSearch ? {gridTemplateColumns:"1fr"} : undefined}>
        {/* Sidebar — hidden on mobile and in vendor/search mode */}
        <Card padding={false} className="cat-sidebar"
              style={{padding:"12px 8px",alignSelf:"start",position:"sticky",top:80,
                      display: (isGlobalVendor || isGlobalSearch) ? "none" : undefined}}>
          <div style={{fontSize:10,fontWeight:700,color:"var(--muted)",textTransform:"uppercase",
                       letterSpacing:".08em",padding:"6px 12px"}}>
            หมวดหมู่ ({navCats.length}){mineOnly ? " · ของฉัน" : ""}
          </div>
          <div className="cat-list" style={{maxHeight:"calc(100vh - 200px)",overflowY:"auto"}}>
            {navCats.map(c => {
              const n = catCount(c);
              const cc = catColor(c, allCats);
              const isMto = c === "Made to Order จัดแบบพิเศษ";
              return (
                <button key={c} onClick={() => { setActive(c); setColorFilter(null); setSupplierFilter(null); setDeadFilter(null); setNewStockFilter(false); setPage(1); }}
                        style={{
                          display:"flex",alignItems:"center",gap:8,width:"100%",
                          padding:"8px 12px",border:"none",cursor:"pointer",
                          background: active===c ? cc+"18" : "transparent",
                          borderLeft: active===c ? `3px solid ${cc}` : "3px solid transparent",
                          fontFamily:"inherit", fontSize:12.5, fontWeight: active===c?600:500,
                          color: active===c ? "var(--text)" : "var(--muted)",
                          textAlign:"left", transition:"all .12s",
                        }}>
                  <span style={{fontSize:15,flexShrink:0}}>{CAT_EMOJI[c] || "📁"}</span>
                  <span style={{flex:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                    {isMto ? "🎁 งานจัดพิเศษ (MTO)" : c}
                  </span>
                  <span style={{fontSize:10,color:"var(--light)",fontWeight:500}}>{n}</span>
                </button>
              );
            })}
          </div>
        </Card>

        <div style={{minWidth:0, width:"100%", boxSizing:"border-box", overflow:"hidden"}}>
          {/* KPIs — hide in global search / vendor mode */}
          <div className="row row-4" style={{marginBottom:18, display: (isGlobalSearch||isGlobalVendor) ? "none" : undefined}}>
            <KPI label="สินค้าในหมวด" accent={color} icon={I.layers} value={fmtN(catStats.n)} sub="SKU"/>
            {!isMtoCat ? (
              <KPI label="สต๊อกคงเหลือ" accent={color} icon={I.package} value={fmtN(catStats.stock)} sub={role === "owner" ? fmtB(catStats.stockValue) : undefined}/>
            ) : (
              <KPI label="ประเภทงาน" accent={color} icon={I.layers}
                   value={fmtN(new Set(products.filter(p=>p.cat===active).map(p=>p.mtoBase)).size)} sub="กลุ่ม"/>
            )}
            <KPI label="ขายไปแล้ว" accent={color} icon={I.cart} value={fmtN(catStats.sold)} sub="ชิ้น (5 เดือน)"/>
            {role === "owner" && <KPI label="รายได้รวม" accent={color} icon={I.sales} value={fmtB(catStats.rev)} sub={"หมวดนี้"}/>}
          </div>

          {/* Controls — ซ่อนเฉพาะโหมด vendor · โหมดค้นหายังโชว์ (เลือกเรียง/สี/ร้าน/ฟิลเตอร์ต่อได้) */}
          <Card style={{marginBottom:14, display: isGlobalVendor ? "none" : undefined, width:"100%", boxSizing:"border-box"}}>
            <div style={{display:"flex",gap:12,alignItems:"center",flexWrap:"wrap",width:"100%",minWidth:0}}>
              {/* 🛒 ควรสั่ง — quick reorder filter (key action) */}
              {(() => {
                const reorderCount = (active === "" ? products.filter(p => p.cat && p.cat !== "ไม่มีรหัสสินค้า" && needsReorder(p)) : products.filter(p => p.cat === active && needsReorder(p))).length;
                return (
                  <button
                    onClick={() => setReorderFilter(v => !v)}
                    /* สถานะเปิด/ปิดของตัวกรองนี้อ่านได้จากสีเท่านั้น (inline style ล้วน) —
                       เทสต์เบราว์เซอร์ต้องยืนยันว่ากดแจ้งเตือนแล้ว "ตัวกรองถูกเปิดจริง"
                       ไม่ใช่แค่สลับแท็บมาถึง จึงต้องมีที่ยึดที่ไม่ผูกกับค่าสี */
                    data-reorder={reorderFilter ? "on" : "off"}
                    style={{
                      flex:"1 1 200px", minWidth:0, minHeight:44,
                      display:"flex", alignItems:"center", justifyContent:"center", gap:8,
                      padding:"10px 14px", borderRadius:10, cursor:"pointer",
                      fontFamily:"inherit", fontSize:14, fontWeight:800,
                      border: reorderFilter ? "2px solid #d97706" : "1.5px solid #fbbf24",
                      background: reorderFilter ? "#d97706" : "#fffbeb",
                      color: reorderFilter ? "#fff" : "#b45309",
                      transition:"all .15s",
                    }}>
                    🛒 {t("ควรสั่ง")}
                    <span style={{
                      fontSize:12, fontWeight:800, padding:"1px 8px", borderRadius:99,
                      background: reorderFilter ? "rgba(255,255,255,.25)" : "#fbbf24",
                      color: reorderFilter ? "#fff" : "#7c2d12",
                    }}>{reorderCount}</span>
                  </button>
                );
              })()}

              {/* Sort — ซ่อนใน purchase mode (sort คือ qtyStore asc ตายตัว) */}
              {!purchasePlanMode && (
                <div style={{display:"flex",alignItems:"center",gap:8}}>
                  <span style={{fontSize:11.5,fontWeight:600,color:"var(--muted)"}}>เรียงตาม</span>
                  <select value={sortBy} onChange={e=>setSortBy(e.target.value)}
                          style={{
                            padding:"8px 12px", borderRadius:9,
                            border:"1px solid var(--bdr)", background:"#fafcf7",
                            fontSize:12.5, fontWeight:600, fontFamily:"inherit",
                            cursor:"pointer",
                          }}>
                    {SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
              )}
            </div>

            {/* Color filter chips */}
            {colorChips.length > 0 && (
              <div className="filter-bar" style={{marginTop:12,paddingTop:12,borderTop:"1px dashed var(--bdr)"}}>
                <span className="filter-bar-label">🎨 สี</span>
                <div className="filter-chips">
                  <button className={`fchip${colorFilter===null?' active':''}`}
                          onClick={()=>setColorFilter(null)}>ทั้งหมด</button>
                  {colorChips.map(c => (
                    <button key={c.name} className={`fchip${colorFilter===c.name?' active-color':''}`}
                            style={colorFilter===c.name?{borderColor:"var(--text)",background:"#f3f5f0"}:{}}
                            onClick={()=>setColorFilter(c.name===colorFilter?null:c.name)}>
                      <span style={{width:10,height:10,borderRadius:"50%",background:c.hex,
                                    border:"1px solid rgba(0,0,0,.1)",display:"inline-block",marginRight:4,verticalAlign:"middle"}}/>
                      {c.name} <span style={{opacity:.6}}>{c.count}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Supplier filter — dropdown แทน chips เพราะอาจมีร้านเยอะ */}
            {supplierList.length > 0 && (
              <div className="filter-bar" style={{marginTop:10,paddingTop:10,borderTop:"1px dashed var(--bdr)"}}>
                <span className="filter-bar-label">🏪 ร้าน</span>
                <select
                  value={supplierFilter || ""}
                  onChange={e => { setSupplierFilter(e.target.value || null); setPage(1); }}
                  style={{
                    flex:1, minWidth:0, minHeight:44, padding:"8px 12px",
                    borderRadius:9, border: supplierFilter ? "2px solid var(--g-500)" : "1px solid var(--bdr)",
                    background: supplierFilter ? "var(--g-50)" : "#fafcf7",
                    fontSize:13, fontWeight:600, fontFamily:"inherit", cursor:"pointer",
                    color:"var(--text)", outline:"none", boxSizing:"border-box",
                  }}>
                  <option value="">🏪 ทุกร้าน</option>
                  {supplierList.map(s => (
                    <option key={s.name} value={s.name}>{s.name} ({s.count})</option>
                  ))}
                </select>
              </div>
            )}

            {/* New stock filter — แสดงตลอด: มีของ=เหลือง clickable, ไม่มี=เทา disabled */}
            {(() => {
              const newCount = products.filter(p => (active === "" || p.cat === active) && isNew45(p.lastStockInDate)).length;
              const hasNew = newCount > 0;
              return (
                <div className="filter-bar" style={{marginTop:10,paddingTop:10,borderTop:"1px dashed var(--bdr)"}}>
                  <span className="filter-bar-label">✨ ใหม่</span>
                  <div className="filter-chips">
                    <button className={`fchip${!newStockFilter?' active':''}`}
                            onClick={() => setNewStockFilter(false)}>ทั้งหมด</button>
                    <button className={`fchip${newStockFilter?' active':''}`}
                            onClick={hasNew ? () => setNewStockFilter(v => !v) : undefined}
                            style={!hasNew ? {
                              opacity:0.45, cursor:"default",
                              background:"var(--g-100)", borderColor:"var(--bdr)",
                              color:"var(--g-500)",
                            } : newStockFilter ? {
                              background:"#fff8e1", borderColor:"#f59e0b",
                              color:"#a07417", fontWeight:700,
                            } : {}}>
                      🆕 เข้าคลังใน 45 วัน
                      <span style={{
                        marginLeft:6, fontSize:11, fontWeight:700,
                        background: newStockFilter ? "#f59e0b" : "var(--g-200)",
                        color: newStockFilter ? "#fff" : "var(--g-800)",
                        padding:"1px 6px", borderRadius:99,
                      }}>{newCount}</span>
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* สินค้าจม (dead stock) filter — นับจากวันโอนสาย5→หน้าร้านล่าสุด เฉพาะที่ยังมีสต็อกในคลัง */}
            {(() => {
              const inCat = products.filter(p => p.cat === active);
              // เกณฑ์ตายตัว แสดงเฉพาะระดับที่มีสินค้าเข้าข่ายจริง
              const buckets = [2, 3, 6, 12].filter(mo => inCat.some(p => (p.deadMonths || 0) >= mo));
              if (buckets.length === 0) return null;
              return (
                <div className="filter-bar" style={{marginTop:10,paddingTop:10,borderTop:"1px dashed var(--bdr)"}}>
                  <span className="filter-bar-label">⏳ สินค้าจม</span>
                  <div className="filter-chips">
                    <button className={`fchip${deadFilter===null?' active':''}`}
                            onClick={() => setDeadFilter(null)}>ทั้งหมด</button>
                    {buckets.map(mo => {
                      const cnt = inCat.filter(p => (p.deadMonths || 0) >= mo).length;
                      return (
                        <button key={mo} className={`fchip${deadFilter===mo?' active':''}`}
                                onClick={() => setDeadFilter(mo===deadFilter ? null : mo)}
                                style={deadFilter===mo ? {
                                  background:"#fff1f0", borderColor:"#ef4444",
                                  color:"#b91c1c", fontWeight:700,
                                } : {}}>
                          จมเกิน {mo} เดือน+
                          <span style={{
                            marginLeft:6, fontSize:11, fontWeight:700,
                            background: deadFilter===mo ? "#ef4444" : "var(--g-200)",
                            color: deadFilter===mo ? "#fff" : "var(--g-800)",
                            padding:"1px 6px", borderRadius:99,
                          }}>{cnt}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </Card>

          {/* Header */}
          {!isGlobalSearch && !isGlobalVendor && (
            <div className="sec-head" style={{margin:"4px 0 14px"}}>
              <div>
                <div className="sec-title" style={{display:"flex",alignItems:"center",gap:8}}>
                  <span style={{fontSize:20,lineHeight:1}}>{mineOnly && !active ? "⭐" : active === "" ? "📋" : (CAT_EMOJI[active] || "📁")}</span>
                  <span style={{width:10,height:10,borderRadius:"50%",background:color,flexShrink:0}}/>
                  {mineOnly && !active ? "สินค้าที่ฉันดูแล" : active === "" ? "ทั้งหมด" : (isMtoCat ? "งานจัดพิเศษ (MTO)" : active)}
                  {/* อยู่ในหมวดระหว่างเปิดโหมดของฉัน — ต้องบอกว่ากำลังกรองอยู่ ไม่งั้นเห็นเลขน้อย
                      กว่าที่ควรแล้วนึกว่าของหาย (หมวดที่ใช้ร่วมกันไม่ได้ถูกกรอง จึงไม่ติดป้าย) */}
                  {mineOnly && active && !isSharedCat(active) && (
                    <span style={{fontSize:11, fontWeight:700, color:"#a07417",
                                  background:"#fef3c7", border:"1px solid #f59e0b",
                                  borderRadius:999, padding:"1px 8px"}}>⭐ ของฉัน</span>
                  )}
                  <span style={{fontSize:12, fontWeight:500, color:"var(--muted)"}}>
                    · {filtered.length} รายการ
                  </span>
                </div>
                <div className="sec-sub">
                  แสดงหน้า {page} · เรียงตาม {SORT_OPTIONS.find(o=>o.value===sortBy)?.label}
                </div>
              </div>
            </div>
          )}
          {/* Vendor mode header */}
          {isGlobalVendor && (
            <div className="sec-head" style={{margin:"4px 0 14px"}}>
              <div style={{flex:1}}>
                <div className="sec-title">
                  🏭 {globalVendor}
                  <span style={{fontSize:12,fontWeight:500,color:"var(--muted)"}}>
                    · {filtered.length} รายการ
                  </span>
                </div>
                <div className="sec-sub">
                  stock รวม {filtered.reduce((s,p)=>s+stockQty(p),0).toLocaleString()} ชิ้น ·
                  เรียงตาม {SORT_OPTIONS.find(o=>o.value===sortBy)?.label}
                </div>
              </div>
              {filtered.length > 0 && (
                <button
                  disabled={dlGroup === globalVendor}
                  onClick={async () => {
                    setDlGroup(globalVendor); setDlProg('');
                    try {
                      await downloadSupplierCardsPdf(globalVendor, filtered, '#16a34a', (phase, n, tot) => {
                        setDlProg(phase === 'load' ? `โหลดรูป ${n}/${tot}` : `จัดหน้า ${n}/${tot}`);
                      });
                    }
                    catch(e) { alert('สร้าง PDF ไม่สำเร็จ: ' + (e.message || e)); }
                    finally { setDlGroup(null); setDlProg(''); }
                  }}
                  style={{
                    padding:'8px 14px', borderRadius:20, border:'1.5px solid var(--g-500)',
                    background: dlGroup === globalVendor ? '#f0fdf4' : '#fff',
                    color: dlGroup === globalVendor ? '#16a34a' : '#374151',
                    cursor: dlGroup === globalVendor ? 'wait' : 'pointer',
                    fontSize:13, fontWeight:700, flexShrink:0,
                    display:'flex', alignItems:'center', gap:6,
                    fontFamily:'inherit',
                  }}>
                  {dlGroup === globalVendor ? ('⏳ ' + (dlProg || 'กำลังสร้าง…')) : '⬇️ ดาวน์โหลด PDF'}
                </button>
              )}
            </div>
          )}

          {/* View toggle */}
          <div style={{display:'flex',justifyContent:'flex-end',marginBottom:10,gap:4}}>
            <button onClick={() => setViewMode('grid')}
              style={{width:36,height:36,borderRadius:8,border:'1.5px solid var(--bdr)',
                      background: viewMode==='grid' ? '#1b5e20' : '#fff',
                      color: viewMode==='grid' ? '#fff' : 'var(--muted)',
                      cursor:'pointer',fontSize:16,display:'flex',alignItems:'center',
                      justifyContent:'center',transition:'background .15s'}}>⊞</button>
            <button onClick={() => setViewMode('list')}
              style={{width:36,height:36,borderRadius:8,border:'1.5px solid var(--bdr)',
                      background: viewMode==='list' ? '#1b5e20' : '#fff',
                      color: viewMode==='list' ? '#fff' : 'var(--muted)',
                      cursor:'pointer',fontSize:16,display:'flex',alignItems:'center',
                      justifyContent:'center',transition:'background .15s'}}>☰</button>
            <button onClick={() => setViewMode('supplier')} title="จัดกลุ่มตามร้าน"
              style={{height:36,padding:'0 10px',borderRadius:8,border:'1.5px solid var(--bdr)',
                      background: viewMode==='supplier' ? '#1b5e20' : '#fff',
                      color: viewMode==='supplier' ? '#fff' : 'var(--muted)',
                      cursor:'pointer',fontSize:13,fontWeight:700,fontFamily:'inherit',
                      display:'flex',alignItems:'center',gap:4,
                      justifyContent:'center',transition:'background .15s'}}>🏭 ตามร้าน</button>
          </div>

          <div ref={listTopRef}/>
          {purchasePlanMode ? (() => {
            const total = purchaseGroups.length;
            const grp = supplierPage >= 0 && supplierPage < total ? purchaseGroups[supplierPage] : null;
            if (total === 0) return (
              <div style={{textAlign:"center",padding:"40px 20px",color:"var(--muted)"}}>
                <div style={{fontSize:32,marginBottom:8}}>🎉</div>
                <div style={{fontWeight:700}}>ไม่มีสินค้าที่ต้องสั่ง</div>
              </div>
            );

            const urgColor  = { urgent:"#dc2626", warn:"#d97706", good:"#16a34a" };
            const urgBg     = { urgent:"#fef2f2", warn:"#fffbeb", good:"#f0fdf4" };
            const urgBorder = { urgent:"#dc2626", warn:"#f59e0b", good:"#22c55e" };
            const urgLabel  = { urgent:"🔴 ด่วน", warn:"🟡 ใกล้หมด", good:"🟢 พอ" };

            return (
              <div>
                {/* Supplier ranked list */}
                <div style={{marginBottom:14}}>
                  <div style={{fontSize:12,fontWeight:700,color:"var(--muted)",marginBottom:8,letterSpacing:".03em"}}>
                    SUPPLIER — เรียงตามความเร่งด่วน
                  </div>
                  <div style={{display:"flex",flexDirection:"column",gap:6}}>
                    {purchaseGroups.map(function(g, i) {
                      const active = i === supplierPage;
                      const bc = urgBorder[g.urgency];
                      return (
                        <button key={g.name} onClick={() => { setGlobalVendor(g.name); setPurchasePlanMode(false); setPage(1); if(listTopRef.current) listTopRef.current.scrollIntoView({behavior:"smooth"}); }}
                          style={{
                            display:"flex", alignItems:"center", gap:10,
                            padding:"10px 14px", borderRadius:12, cursor:"pointer",
                            border: active ? `2px solid ${bc}` : "1.5px solid var(--bdr)",
                            borderLeft: `4px solid ${bc}`,
                            background: active ? urgBg[g.urgency] : "var(--card)",
                            fontFamily:"inherit", textAlign:"left", width:"100%",
                            boxShadow: active ? `0 2px 8px ${bc}30` : "none",
                            transition:"all .12s",
                          }}>
                          <span style={{fontSize:11,fontWeight:700,padding:"2px 8px",borderRadius:20,
                            background:urgBg[g.urgency],color:urgColor[g.urgency],flexShrink:0,whiteSpace:"nowrap"}}>
                            {urgLabel[g.urgency]}
                          </span>
                          <span style={{fontWeight:active?700:600,fontSize:14,flex:1,minWidth:0,
                            overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                            {g.name}
                          </span>
                          <span style={{fontSize:12,color:"var(--muted)",flexShrink:0}}>
                            {g.lowCount > 0
                              ? <span style={{fontWeight:700,color:urgColor[g.urgency]}}>{g.lowCount} รายการ</span>
                              : <span>{g.items.length} รายการ</span>
                            }
                          </span>
                          <span style={{fontSize:16,color:active?"var(--g-600)":"var(--bdr)",flexShrink:0}}>›</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Selected supplier products */}
                {grp && (
                  <div>
                    <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:12,
                      padding:"10px 14px",borderRadius:10,
                      background:urgBg[grp.urgency],border:`1.5px solid ${urgBorder[grp.urgency]}`}}>
                      <span style={{fontWeight:800,fontSize:15,flex:1}}>{grp.name}</span>
                      <span style={{fontSize:12,color:urgColor[grp.urgency],fontWeight:700}}>
                        {grp.lowCount > 0 ? `${grp.lowCount} รายการต้องสั่ง` : `${grp.items.length} รายการ`}
                      </span>
                    </div>
                    <div className="product-grid" style={{width:"100%",boxSizing:"border-box",minWidth:0}}>
                      {grp.items
                        .slice()
                        .sort(function(a,b){ return (a.qtyWH||0) - (b.qtyWH||0); })
                        .map(function(p) {
                          return (
                            <div key={p.sku}>
                              <ProductCard p={p} accent={catColor(p.cat,allCats)} allCats={allCats} reasonTags={[]} onOrder={null} role={role} prodOwner={prodOwner}/>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>
            );
          })() : filtered.length === 0 ? (
            <Empty title="ไม่พบสินค้า" sub={isGlobalSearch ? "ลองค้นหาด้วยคำอื่น" : reorderFilter ? "ไม่มีสินค้าที่ควรสั่ง 🎉" : mineOnly ? "ยังไม่มีสินค้าที่คุณดูแลตรงกับตัวกรองนี้ — กดดาว ☆ บนการ์ดสินค้าเพื่อรับดูแล" : "หมวดนี้ยังไม่มีสินค้า"}/>
          ) : viewMode === 'list' ? (
            /* ── List view — compact horizontal rows ── */
            <div style={{display:'flex',flexDirection:'column',gap:6}}>
              {visible.map((p, idx) => {
                const totalQty = stockQty(p);
                const outOfStock = !p.isMTO && totalQty === 0;
                const lowStock = !p.isMTO && totalQty > 0 && totalQty <= 36;
                const accent2 = isGlobalSearch ? catColor(p.cat, allCats) : color;
                return (
                  <div key={p.sku} style={{
                    display:'flex', alignItems:'center', gap:10,
                    background:'#fff', borderRadius:12,
                    border:'1.5px solid ' + (outOfStock ? '#fecaca' : lowStock ? '#fde68a' : 'var(--bdr)'),
                    padding:'8px 10px',
                    boxShadow:'0 1px 3px rgba(0,0,0,.05)',
                    opacity: outOfStock ? 0.7 : 1,
                  }}>
                    {/* Image */}
                    <div style={{width:60,height:60,borderRadius:8,flexShrink:0,overflow:'hidden',
                                 background:'var(--g-50)',border:'1px solid var(--bdr)',
                                 display:'flex',alignItems:'center',justifyContent:'center'}}>
                      {p.imageUrl
                        ? <img src={p.imageUrl} alt={p.name} loading="lazy"
                            style={{width:'100%',height:'100%',objectFit:'contain'}}/>
                        : <span style={{fontSize:22}}>{CAT_EMOJI[p.cat] || '📦'}</span>}
                    </div>
                    {/* Info */}
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:2,flexWrap:'wrap'}}>
                        <span style={{fontSize:10,fontWeight:700,color:'var(--g-500)',
                                      fontFamily:'monospace',background:'var(--g-50)',
                                      padding:'1px 5px',borderRadius:4}}>{p.sku}</span>
                        {(isGlobalSearch||isGlobalVendor) && p.cat && (
                          <span style={{fontSize:9,fontWeight:700,color:'#fff',
                                        background:catColor(p.cat,allCats),
                                        padding:'1px 6px',borderRadius:10}}>{p.cat}</span>
                        )}
                        {outOfStock && <span style={{fontSize:9,fontWeight:700,color:'#b91c1c',
                          background:'#fee2e2',padding:'1px 6px',borderRadius:10}}>หมด</span>}
                        {lowStock && !outOfStock && <span style={{fontSize:9,fontWeight:700,
                          color:'#92400e',background:'#fef3c7',padding:'1px 6px',borderRadius:10}}>
                          เหลือ {totalQty}</span>}
                        {(pendingOrderQtyMap[(p.sku||"").trim().toUpperCase()] || 0) > 0 && (
                          <span style={{fontSize:9,fontWeight:700,color:'#fff',
                            background:'#f59e0b',padding:'1px 6px',borderRadius:10}}>
                            สั่งแล้ว {pendingOrderQtyMap[(p.sku||"").trim().toUpperCase()]}
                          </span>
                        )}
                      </div>
                      <div style={{fontSize:12,fontWeight:600,color:'var(--g-800)',lineHeight:1.3,
                                   overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                        {p.name}
                      </div>
                      <div style={{display:'flex',gap:8,marginTop:3,alignItems:'center'}}>
                        {!p.isMTO && (
                          <span style={{fontSize:11,color:'var(--muted)'}}>
                            🏪 {p.qtyStore||0} · 🏭 {p.qtyWH||0}
                          </span>
                        )}
                        {role==='owner' && (
                          <span style={{fontSize:11,fontWeight:700,color:accent2}}>
                            {fmtB(p.price)}
                          </span>
                        )}
                      </div>
                    </div>
                    {/* Order button */}
                    {setOrderProduct && !purchasePlanMode && (
                      <button onClick={() => !outOfStock && setOrderProduct(p)}
                        disabled={outOfStock}
                        style={{flexShrink:0,padding:'8px 12px',borderRadius:8,border:'none',
                                background: outOfStock ? 'var(--g-100)' : '#1b5e20',
                                color: outOfStock ? 'var(--muted)' : '#fff',
                                fontSize:12,fontWeight:700,cursor: outOfStock?'not-allowed':'pointer',
                                fontFamily:'inherit',whiteSpace:'nowrap',minHeight:44}}>
                        {outOfStock ? '—' : '🛒 สั่ง'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : viewMode === 'supplier' ? (
            /* ── Group-by-supplier view — sections per ร้าน ── */
            <div style={{display:'flex',flexDirection:'column',gap:18}}>
              {supplierGroups.map(g => (
                <div key={g.name}>
                  {/* Section header — sticky, supplier name + counts + low/out badges */}
                  <div style={{
                    position:'sticky', top:64, zIndex:3,
                    display:'flex', alignItems:'center', gap:8, flexWrap:'wrap',
                    background:'#fff', borderRadius:10,
                    border:'1.5px solid var(--bdr)', borderLeft:'4px solid ' + (g.out>0 ? '#dc2626' : g.low>0 ? '#d97706' : '#1b5e20'),
                    padding:'9px 12px', marginBottom:10,
                    boxShadow:'0 1px 4px rgba(0,0,0,.06)',
                  }}>
                    <span style={{fontSize:15,flexShrink:0}}>🏭</span>
                    <span style={{fontSize:14,fontWeight:800,color:'var(--g-800)',
                                  overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',minWidth:0}}>
                      {g.name}
                    </span>
                    <span style={{fontSize:11,fontWeight:600,color:'var(--muted)',flexShrink:0}}>
                      {g.items.length} รายการ
                    </span>
                    <span style={{flex:1}}/>
                    {g.out > 0 && (
                      <span style={{fontSize:11,fontWeight:800,color:'#b91c1c',
                                    background:'#fee2e2',padding:'2px 8px',borderRadius:99,flexShrink:0}}>
                        🔴 {g.out} หมด
                      </span>
                    )}
                    {g.low > 0 && (
                      <span style={{fontSize:11,fontWeight:800,color:'#92400e',
                                    background:'#fef3c7',padding:'2px 8px',borderRadius:99,flexShrink:0}}>
                        🟡 {g.low} ใกล้หมด
                      </span>
                    )}
                    {/* ปุ่มดาวน์โหลดการ์ดสินค้าทุกตัวใน group เป็น PDF (ตาราง A4 9 การ์ด/หน้า) */}
                    <button
                      disabled={dlGroup === g.name}
                      onClick={async () => {
                        setDlGroup(g.name); setDlProg('');
                        try {
                          await downloadSupplierCardsPdf(g.name, g.items, '#16a34a', (phase, n, tot) => {
                            setDlProg(phase === 'load' ? `โหลดรูป ${n}/${tot}` : `จัดหน้า ${n}/${tot}`);
                          });
                        } catch(e) {
                          alert('สร้าง PDF ไม่สำเร็จ: ' + (e.message || e));
                        } finally {
                          setDlGroup(null); setDlProg('');
                        }
                      }}
                      style={{
                        padding:'4px 10px', borderRadius:20, border:'1.5px solid var(--g-500)',
                        background: dlGroup === g.name ? '#f0fdf4' : '#fff',
                        color: dlGroup === g.name ? '#16a34a' : '#374151',
                        cursor: dlGroup === g.name ? 'wait' : 'pointer',
                        fontSize:11, fontWeight:600, flexShrink:0,
                        display:'flex', alignItems:'center', gap:4,
                      }}>
                      {dlGroup === g.name ? ('⏳ ' + (dlProg || 'กำลังสร้าง…')) : '⬇️ PDF'}
                    </button>
                  </div>
                  <div className="product-grid" style={{width:"100%",boxSizing:"border-box",minWidth:0}}>
                    {g.items.map((p, idx) => (
                      <div key={p.sku} style={{position:"relative"}}>
                        {(isGlobalSearch || isGlobalVendor) && p.cat && (
                          <div style={{
                            position:"absolute",top:8,left:8,zIndex:2,
                            background: catColor(p.cat, allCats),
                            color:"#fff", fontSize:9, fontWeight:700,
                            padding:"2px 7px", borderRadius:20,
                            maxWidth:"calc(100% - 16px)",
                            overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap",
                            pointerEvents:"none",
                          }}>{p.cat}</div>
                        )}
                        <ProductCard p={p}
                                     accent={isGlobalSearch ? catColor(p.cat, allCats) : color}
                                     allCats={allCats}
                                     reasonTags={[]}
                                     onOrder={purchasePlanMode ? null : setOrderProduct}
                                     pendingOrderQty={pendingOrderQtyMap[(p.sku||"").trim().toUpperCase()] || 0}
                                     whReady={whReadyMap[(p.sku||"").trim().toUpperCase()] || []}
                                     role={role} prodOwner={prodOwner}/>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* ── Grid view — existing card layout ── */
            <div className="product-grid" style={{width:"100%",boxSizing:"border-box",minWidth:0}}>
              {visible.map((p, idx) => (
                <div key={p.sku} style={{position:"relative"}}>
                  {(isGlobalSearch || isGlobalVendor) && p.cat && (
                    <div style={{
                      position:"absolute",top:8,left:8,zIndex:2,
                      background: catColor(p.cat, allCats),
                      color:"#fff", fontSize:9, fontWeight:700,
                      padding:"2px 7px", borderRadius:20,
                      maxWidth:"calc(100% - 16px)",
                      overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap",
                      pointerEvents:"none",
                    }}>{p.cat}</div>
                  )}
                  <ProductCard p={p}
                               rank={!isGlobalSearch && (sortBy==='bestseller' || sortBy==='revenue') ? idx+1 : null}
                               accent={isGlobalSearch ? catColor(p.cat, allCats) : color}
                               allCats={allCats}
                               reasonTags={isGlobalSearch ? [] : (reasonMap[p.sku] || [])}
                               onOrder={setOrderProduct}
                               pendingOrderQty={pendingOrderQtyMap[(p.sku||"").trim().toUpperCase()] || 0}
                               whReady={whReadyMap[(p.sku||"").trim().toUpperCase()] || []}
                               role={role} prodOwner={prodOwner}/>
                </div>
              ))}
            </div>
          )}
          {/* Pagination — ซ่อนใน purchase mode (มี supplier navigation แทน) และ supplier view */}
          {!purchasePlanMode && viewMode !== 'supplier' && (
            <Pagination page={page} total={filtered.length} pageSize={PAGE_SIZE} onChange={setPage} listRef={listTopRef}/>
          )}
        </div>
      </div>
      {orderProduct && <OrderModal product={orderProduct} onClose={() => setOrderProduct(null)}
        pendingOrderQty={pendingOrderQtyMap[(orderProduct.sku||"").trim().toUpperCase()] || 0}
        pendingOrderBy={pendingOrderByMap[(orderProduct.sku||"").trim().toUpperCase()] || []}
        whReady={whReadyMap[(orderProduct.sku||"").trim().toUpperCase()] || []}
        role={role}
        onOrderSuccess={(sku, qty) => {
          // ① ขึ้นป้าย "สั่งแล้ว" ทันที ไม่ต้องรอ GAS
          setLocalPendingOrders(prev => [...prev, {sku, orderQty: qty, status:"รอ", ts: Date.now()}]);
          // ② ตามด้วยการดึงรายการสั่งจริงจากชีต (เบา — action=orders อ่านตรงไม่ผ่าน cache)
          //    ไม่ทำข้อนี้ ป้ายจะอยู่แค่ใน state ของหน้านี้ → สลับแท็บแล้วกลับมา CategoryView
          //    remount ป้ายหายทั้งที่ของถูกสั่งไปแล้ว และเครื่องอื่นก็ไม่เห็นจนกว่าจะกด Sync
          if (typeof window !== 'undefined' && window._dmjRefetchOrders) {
            setTimeout(() => { try { window._dmjRefetchOrders(); } catch (e) {} }, 600);
          }
        }}/>}
      <Toast toast={checkToast} onClose={hideCheckToast}/>

      {/* ── Check Send Modal (bottom sheet) — owner เลือกสินค้าที่จะให้พนักงานนับ ── */}
      {checkSendOpen && (
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.4)",zIndex:900,display:"flex",alignItems:"flex-end"}}
          onClick={function(e){ if(e.target===e.currentTarget){ setCheckSendOpen(false); setCheckSearch(""); resetCheckPicker(); } }}>
          <div style={{background:"#fff",borderRadius:"16px 16px 0 0",width:"100%",maxWidth:480,
                       margin:"0 auto",maxHeight:"85vh",display:"flex",flexDirection:"column"}}>
            <div style={{padding:"16px",borderBottom:"1px solid #e5e7eb",display:"flex",alignItems:"center",gap:8}}>
              <div style={{flex:1,fontWeight:700,fontSize:16}}>📤 ส่งคำขอเช็คสต็อก</div>
              <button onClick={function(){ setCheckSendOpen(false); setCheckSearch(""); resetCheckPicker(); }}
                style={{background:"none",border:"none",fontSize:20,cursor:"pointer",color:"#6b7280"}}>✕</button>
            </div>
            {/* แท็บวิธีเลือกสินค้า — 🏭 ร้านค้า (เดิม) / 🔍 ค้นชื่อ / 🏷️ หมวด / 🎨 สี เป็นคนละแหล่ง
                กันเด็ดขาด (Option B) รวมกันแค่ตอนคำนวณ checkFinalSkus ตอนกดส่ง — ดู
                docs/PLAN-STOCKCHECK-KEYWORD-SELECT.md §2 · 📋 วางข้อความเป็นเพียงทางลัดเขียนค่า
                เข้า 2 แหล่งเดิมหลังผู้ใช้กดยืนยัน ไม่สร้าง selection engine ชุดที่สาม */}
            <div style={{padding:"10px 16px 0",display:"flex",flexWrap:"wrap",gap:8}}>
              <button onClick={function(){ setCheckMode("supplier"); }}
                style={{flex:"1 1 45%",padding:"8px 0",borderRadius:10,fontFamily:"inherit",cursor:"pointer",
                        border:checkMode==="supplier"?"2px solid #1f7f44":"1px solid #e5e7eb",
                        background:checkMode==="supplier"?"#dcf2e2":"#fff",
                        color:checkMode==="supplier"?"#1f7f44":"#6b7280",fontWeight:700,fontSize:13}}>
                🏭 ร้านค้า{checkSuppliers.size > 0 ? " (" + checkSuppliers.size + ")" : ""}
              </button>
              <button onClick={function(){ setCheckMode("keyword"); }}
                style={{flex:"1 1 45%",padding:"8px 0",borderRadius:10,fontFamily:"inherit",cursor:"pointer",
                        border:checkMode==="keyword"?"2px solid #1f7f44":"1px solid #e5e7eb",
                        background:checkMode==="keyword"?"#dcf2e2":"#fff",
                        color:checkMode==="keyword"?"#1f7f44":"#6b7280",fontWeight:700,fontSize:13}}>
                🔍 ค้นชื่อ{checkPicked.size > 0 ? " (" + checkPicked.size + ")" : ""}
              </button>
              <button onClick={function(){ setCheckMode("category"); }}
                style={{flex:"1 1 45%",padding:"8px 0",borderRadius:10,fontFamily:"inherit",cursor:"pointer",
                        border:checkMode==="category"?"2px solid #1f7f44":"1px solid #e5e7eb",
                        background:checkMode==="category"?"#dcf2e2":"#fff",
                        color:checkMode==="category"?"#1f7f44":"#6b7280",fontWeight:700,fontSize:13}}>
                🏷️ หมวด
              </button>
              <button onClick={function(){ setCheckMode("color"); }}
                style={{flex:"1 1 45%",padding:"8px 0",borderRadius:10,fontFamily:"inherit",cursor:"pointer",
                        border:checkMode==="color"?"2px solid #1f7f44":"1px solid #e5e7eb",
                        background:checkMode==="color"?"#dcf2e2":"#fff",
                        color:checkMode==="color"?"#1f7f44":"#6b7280",fontWeight:700,fontSize:13}}>
                🎨 สี
              </button>
              <button onClick={function(){ setCheckMode("paste"); }}
                style={{flex:"1 1 100%",padding:"8px 0",borderRadius:10,fontFamily:"inherit",cursor:"pointer",
                        border:checkMode==="paste"?"2px solid #2563eb":"1px solid #bfdbfe",
                        background:checkMode==="paste"?"#dbeafe":"#eff6ff",
                        color:checkMode==="paste"?"#1d4ed8":"#2563eb",fontWeight:700,fontSize:13}}>
                📋 วางข้อความที่ได้รับ
              </button>
            </div>
            {/* กรองต่อด้วยสี (เจ้าของขอ ส.ค. 2026) — ใช้ได้เฉพาะแท็บ 🔍/🏷️ เพื่อ "เลือกชื่อ/หมวด
                ก่อน แล้วกรองซ้ำด้วยสี" ก่อนกด "เพิ่มเข้ารายการ" · ไม่ใช่แหล่ง SKU แหล่งใหม่ — แค่
                narrow ผลของแท็บที่เปิดอยู่ ดู checkColorFilter/checkKeywordEffSkus/checkCategoryEffSkus
                ด้านบน · แท็บ 🏭/🎨 ไม่ต้องมีตัวนี้ (🎨 คือตัวเลือกสีเองอยู่แล้ว) */}
            {(checkMode === "keyword" || checkMode === "category") && checkColorChips.length > 0 && (
              <div style={{padding:"8px 16px 0"}}>
                <div style={{fontSize:11,color:"#6b7280",marginBottom:4,fontWeight:600}}>
                  🎨 กรองต่อด้วยสี (ไม่บังคับ)
                </div>
                <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
                  <button onClick={function(){ setCheckColorFilter(null); }}
                    style={{padding:"5px 12px",borderRadius:16,fontSize:12,fontFamily:"inherit",cursor:"pointer",
                            border: !checkColorFilter ? "2px solid #1f7f44" : "1px solid #e5e7eb",
                            background: !checkColorFilter ? "#dcf2e2" : "#fff",
                            color: !checkColorFilter ? "#1f7f44" : "#6b7280",
                            fontWeight: !checkColorFilter ? 700 : 400}}>
                    ทั้งหมด
                  </button>
                  {checkColorChips.map(function(c) {
                    var on = checkColorFilter === c.name;
                    return (
                      <button key={c.name} onClick={function(){ setCheckColorFilter(on ? null : c.name); }}
                        style={{padding:"5px 12px",borderRadius:16,fontSize:12,fontFamily:"inherit",cursor:"pointer",
                                border: on ? "2px solid #1f7f44" : "1px solid #e5e7eb",
                                background: on ? "#dcf2e2" : "#fff",
                                color: on ? "#1f7f44" : "#6b7280", fontWeight: on ? 700 : 400}}>
                        <span style={{width:9,height:9,borderRadius:"50%",background:c.hex,
                                      border:"1px solid rgba(0,0,0,.1)",display:"inline-block",
                                      marginRight:4,verticalAlign:"middle"}}/>
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {checkMode === "paste" && (
              <div style={{padding:"12px 16px 4px",display:"flex",flexDirection:"column",gap:10,overflowY:"auto",flex:1}}>
                <div style={{fontSize:12,color:"#475569",lineHeight:1.45}}>
                  วางข้อความจาก LINE/แชต ระบบจะแยกเฉพาะ Supplier และ SKU ที่ตรงกับข้อมูลจริงแบบเต็มคำ
                  ส่วนข้อความที่เหลือจะค้นเป็นชื่อสินค้า — ตรวจผลก่อนกดเพิ่มทุกครั้ง
                </div>
                <textarea value={checkPasteText} onChange={function(e){ setCheckPasteText(e.target.value); }}
                  placeholder="@All ขอยอดสต๊อก ทับทิม K JX2513 G1025 YG CA ด้วยค่ะ"
                  rows={4}
                  style={{width:"100%",boxSizing:"border-box",padding:"10px 12px",borderRadius:10,
                          border:"1.5px solid #bfdbfe",fontSize:14,fontFamily:"inherit",outline:"none",resize:"vertical"}}/>
                {checkPasteText.trim() && (
                  <div style={{display:"flex",flexDirection:"column",gap:7,padding:"10px 12px",borderRadius:10,
                               background:"#f8fafc",border:"1px solid #e2e8f0",fontSize:12}}>
                    {checkPasteParsed.suppliers.length > 0 && (
                      <div><b style={{color:"#166534"}}>🏭 Supplier:</b> {checkPasteParsed.suppliers.join(", ")}</div>
                    )}
                    {checkPasteParsed.skus.length > 0 && (
                      <div><b style={{color:"#1d4ed8"}}>🏷️ SKU:</b> {checkPasteParsed.skus.join(", ")}</div>
                    )}
                    {checkPasteKeywordResult.map(function(r) {
                      return (
                        <div key={r.term} style={{color:r.skus.length?"#334155":"#b91c1c"}}>
                          <b>🔍 {r.term}:</b> {r.skus.length ? "พบ " + r.skus.length + " รายการ" : "⚠️ ไม่พบสินค้า"}
                          {r.loose ? " · ค้นแบบผ่อนการสะกด" : ""}
                          {r.exact && r.broaderSkus && r.broaderSkus.length
                            ? " · มีใกล้เคียงอีก " + r.broaderSkus.length + " รายการ (ยังไม่รวม)" : ""}
                        </div>
                      );
                    })}
                    {checkPasteParsed.ambiguous.length > 0 && (
                      <div style={{color:"#b45309",fontWeight:700}}>
                        ⚠️ กำกวม เป็นทั้ง Supplier และ SKU: {checkPasteParsed.ambiguous.join(", ")} — ระบบยังไม่เพิ่มคำนี้
                      </div>
                    )}
                    {!checkPasteParsed.suppliers.length && !checkPasteParsed.skus.length && !checkPasteParsed.terms.length && (
                      <div style={{color:"#b91c1c"}}>⚠️ ไม่พบข้อมูลที่นำไปสร้างรายการได้</div>
                    )}
                  </div>
                )}
                <button disabled={!checkPasteCandidateSkus.size}
                  onClick={function(){
                    setCheckSuppliers(function(prev){
                      var n = new Set(prev);
                      checkPasteParsed.suppliers.forEach(function(s){ n.add(s); });
                      return n;
                    });
                    setCheckPicked(function(prev){
                      var n = new Set(prev);
                      checkPasteParsed.skus.forEach(function(sku){ n.add(sku); });
                      checkPasteKeywordResult.forEach(function(r){ r.skus.forEach(function(sku){ n.add(sku); }); });
                      return n;
                    });
                    setCheckExcluded(function(prev){
                      var n = new Set(prev);
                      checkPasteCandidateSkus.forEach(function(sku){ n.delete(sku); });
                      return n;
                    });
                    setCheckKeyword(checkPasteParsed.terms.join("\n"));
                  }}
                  style={{padding:"11px 14px",borderRadius:10,border:"none",fontFamily:"inherit",fontWeight:700,fontSize:14,
                          cursor:checkPasteCandidateSkus.size?"pointer":"not-allowed",
                          background:checkPasteCandidateSkus.size?"#2563eb":"#e5e7eb",
                          color:checkPasteCandidateSkus.size?"#fff":"#9ca3af"}}>
                  {checkPasteCandidateSkus.size
                    ? "➕ เพิ่มเข้ารายการ " + checkPasteCandidateSkus.size + " SKU"
                    : "ยังไม่มีรายการที่เพิ่มได้"}
                </button>
              </div>
            )}
            {checkMode === "supplier" && (
              <>
                {/* ช่องค้นหา supplier — พิมพ์กรองชื่อร้าน */}
                <div style={{padding:"12px 16px 4px"}}>
                  <div style={{position:"relative"}}>
                    <span style={{position:"absolute",left:12,top:"50%",transform:"translateY(-50%)",fontSize:15,opacity:.5}}>🔍</span>
                    <input value={checkSearch} onChange={function(e){ setCheckSearch(e.target.value); }}
                      placeholder="พิมพ์ค้นหาร้านค้า..."
                      style={{width:"100%",boxSizing:"border-box",padding:"10px 36px 10px 36px",borderRadius:10,
                              border:"1.5px solid #e5e7eb",fontSize:14,fontFamily:"inherit",outline:"none"}}/>
                    {checkSearch && (
                      <button onClick={function(){ setCheckSearch(""); }}
                        style={{position:"absolute",right:8,top:"50%",transform:"translateY(-50%)",
                                background:"none",border:"none",fontSize:16,cursor:"pointer",color:"#9ca3af",padding:4}}>✕</button>
                    )}
                  </div>
                </div>
                {/* Quick-select all / ล้าง */}
                <div style={{padding:"6px 16px 4px",display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
                  <button onClick={function(){
                      // เลือกทั้งหมด = เฉพาะที่ตรงกับคำค้นปัจจุบัน (รวมกับที่เลือกไว้แล้ว)
                      setCheckSuppliers(function(prev){
                        var n = new Set(prev);
                        checkSupplierFiltered.forEach(function(s){ n.add(s.name); });
                        return n;
                      });
                    }}
                    style={{padding:"6px 12px",borderRadius:20,border:"1px solid #d1fae5",
                            background:"#ecfdf5",color:"#065f46",fontSize:13,cursor:"pointer",fontWeight:600}}>
                    เลือกทั้งหมด{checkSearch ? "ที่ค้นหา" : ""}
                  </button>
                  <button onClick={function(){ setCheckSuppliers(new Set()); }}
                    style={{padding:"6px 12px",borderRadius:20,border:"1px solid #e5e7eb",
                            background:"#f9fafb",color:"#6b7280",fontSize:13,cursor:"pointer"}}>
                    ล้าง
                  </button>
                  {checkSuppliers.size > 0 && (
                    <span style={{fontSize:12,color:"#1f7f44",fontWeight:600,marginLeft:"auto"}}>
                      เลือกแล้ว {checkSuppliers.size} ร้าน
                    </span>
                  )}
                </div>
                {/* Supplier chips */}
                <div style={{overflowY:"auto",flex:1,padding:"8px 16px 4px"}}>
                  <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
                    {checkSupplierFiltered.length === 0 ? (
                      <div style={{padding:"20px 0",width:"100%",textAlign:"center",color:"#9ca3af",fontSize:14}}>
                        ไม่พบร้านค้า "{checkSearch}"
                      </div>
                    ) : checkSupplierFiltered.map(function(s) {
                      var sel = checkSuppliers.has(s.name);
                      return (
                        <button key={s.name} onClick={function(){
                          setCheckSuppliers(function(prev){
                            var n = new Set(prev);
                            if(sel) n.delete(s.name); else n.add(s.name);
                            return n;
                          });
                        }} style={{padding:"8px 14px",borderRadius:20,cursor:"pointer",fontSize:13,fontWeight:sel?600:400,
                                   border: sel?"2px solid #1f7f44":"1px solid #e5e7eb",
                                   background:sel?"#dcf2e2":"#fff", color:sel?"#1f7f44":"#374151"}}>
                          {s.name} <span style={{fontSize:11,opacity:.7}}>({s.count})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
            {checkMode === "keyword" && (
              <div style={{padding:"12px 16px 4px",display:"flex",flexDirection:"column",gap:10,overflowY:"auto",flex:1}}>
                <textarea value={checkKeyword} onChange={function(e){ setCheckKeyword(e.target.value); }}
                  placeholder={"เบอร์รี่แดง\nสน\nโบตั๋น  (ขึ้นบรรทัดใหม่ = คนละอย่าง)"}
                  rows={3}
                  style={{width:"100%",boxSizing:"border-box",padding:"10px 12px",borderRadius:10,
                          border:"1.5px solid #e5e7eb",fontSize:14,fontFamily:"inherit",outline:"none",resize:"vertical"}}/>
                {checkKeywordResult.length === 0 ? (
                  <div style={{padding:"12px 0",textAlign:"center",color:"#9ca3af",fontSize:13}}>
                    พิมพ์ชื่อสินค้าที่ต้องการให้นับ — พิมพ์หลายรายการได้ ขึ้นบรรทัดใหม่ต่อ 1 รายการ
                  </div>
                ) : (
                  <div style={{display:"flex",flexDirection:"column",gap:6}}>
                    {checkKeywordResult.map(function(r, i) {
                      // effSkus = ผลจริงหลัง (1) toggle "รวมของสะกดคล้ายกัน" ถ้าเป็น exact-tier
                      // และ (2) กรองด้วยสีถ้าเลือกไว้ — ดู checkKeywordEffSkus ด้านบน (ที่เดียวกับ
                      // checkSourceLabel ใช้ กันคำนวณสองสูตรไม่ตรงกัน)
                      var effSkus = checkKeywordEffSkus(r);
                      var expanded = r.exact && checkKeywordExpand.has(r.term);
                      var already = effSkus.length > 0 && effSkus.every(function(sku){ return checkPicked.has(sku); });
                      var noneAtAll = r.skus.length === 0;
                      var noneAfterColor = !noneAtAll && checkColorFilter && effSkus.length === 0;
                      return (
                        <div key={i} style={{display:"flex",flexDirection:"column",gap:4,padding:"8px 10px",borderRadius:10,
                                              border:"1px solid " + (effSkus.length ? "#e5e7eb" : "#fecaca"),
                                              background:effSkus.length ? "#fff" : "#fef2f2"}}>
                          <div style={{display:"flex",alignItems:"center",gap:8}}>
                            <div style={{flex:1,minWidth:0}}>
                              <div style={{fontSize:13,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                                {r.term}
                                {r.loose && (
                                  <span style={{marginLeft:6,fontSize:10,fontWeight:700,color:"#b45309",
                                                background:"#fffbeb",border:"1px solid #fcd34d",
                                                borderRadius:8,padding:"1px 6px"}}>
                                    ≈ ค้นแบบผ่อนการสะกด
                                  </span>
                                )}
                              </div>
                              <div style={{fontSize:11,color:effSkus.length ? "#6b7280" : "#dc2626",fontWeight:effSkus.length?400:700}}>
                                {noneAtAll
                                  ? "⚠️ ไม่พบสินค้าที่ตรงกับคำนี้"
                                  : noneAfterColor
                                    ? "⚠️ พบสินค้าแต่ไม่มีสี" + checkColorFilter
                                    : "พบ " + effSkus.length + " รายการ" +
                                      (checkColorFilter && effSkus.length !== (expanded ? r.skus.length + (r.broaderSkus||[]).length : r.skus.length)
                                        ? " (จากทั้งหมด " + (expanded ? r.skus.length + (r.broaderSkus||[]).length : r.skus.length) + ")" : "")}
                              </div>
                            </div>
                            {effSkus.length > 0 && (
                              <button disabled={already}
                                onClick={function(){
                                  setCheckPicked(function(prev){
                                    var n = new Set(prev);
                                    effSkus.forEach(function(sku){ n.add(sku); });
                                    return n;
                                  });
                                }}
                                style={{padding:"6px 12px",borderRadius:20,border:"1px solid #1f7f44",
                                        background:already?"#f3f4f6":"#1f7f44",color:already?"#9ca3af":"#fff",
                                        fontSize:12,fontWeight:600,cursor:already?"default":"pointer",flexShrink:0,fontFamily:"inherit"}}>
                                {already ? "✓ เพิ่มแล้ว" : "➕ เพิ่มเข้ารายการ"}
                              </button>
                            )}
                          </div>
                          {/* ⚠️ ห้ามซ่อน "สินค้าอื่นที่สะกดคล้ายกัน" ถาวร — ตรงเป๊ะ (tier 0) แม่นกว่า
                              แต่ผู้ใช้ต้องกดเปิดดู/รวมเองได้เสมอ กันเคส "หาไม่เจอทั้งที่รู้ว่ามี" */}
                          {r.exact && r.broaderSkus && r.broaderSkus.length > 0 && (
                            <button onClick={function(){
                                setCheckKeywordExpand(function(prev){
                                  var n = new Set(prev);
                                  if (n.has(r.term)) n.delete(r.term); else n.add(r.term);
                                  return n;
                                });
                              }}
                              style={{alignSelf:"flex-start",background:"none",border:"none",padding:0,
                                      fontFamily:"inherit",fontSize:11,color:"#1f7f44",fontWeight:600,cursor:"pointer"}}>
                              {expanded
                                ? "✓ รวมสินค้าที่สะกดคล้ายกันแล้ว (ซ่อน)"
                                : "+ มีสินค้าอื่นสะกดคล้ายกันอีก " + r.broaderSkus.length + " รายการ (แตะเพื่อรวม)"}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {checkMode === "category" && (
              <div style={{overflowY:"auto",flex:1,padding:"8px 16px 4px"}}>
                <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
                  {checkCategoryChips.map(function(c) {
                    // effSkus = SKU ในหมวดนี้หลังกรองด้วยสี (checkColorFilter) — ตัวเดียวกับที่
                    // checkSourceLabel ใช้ตัดสิน "หมวดนี้มีส่วนร่วมไหม" (ดู checkCategoryEffSkus)
                    var effSkus = checkCategoryEffSkus(c);
                    var already = effSkus.length > 0 && effSkus.every(function(sku){ return checkPicked.has(sku); });
                    return (
                      <button key={c.name} disabled={already || !effSkus.length}
                        onClick={function(){
                          setCheckPicked(function(prev){
                            var n = new Set(prev);
                            effSkus.forEach(function(sku){ n.add(sku); });
                            return n;
                          });
                        }}
                        style={{padding:"8px 14px",borderRadius:20,fontSize:13,fontWeight:already?600:400,
                                cursor:(already || !effSkus.length)?"default":"pointer",fontFamily:"inherit",
                                border: already?"2px solid #1f7f44":"1px solid #e5e7eb",
                                background:already?"#dcf2e2":"#fff", color:already?"#1f7f44":"#374151",
                                opacity:effSkus.length?1:.5}}>
                        {already ? "✓ " : ""}{c.name} <span style={{fontSize:11,opacity:.7}}>({effSkus.length})</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {checkMode === "color" && (
              <div style={{overflowY:"auto",flex:1,padding:"8px 16px 4px"}}>
                <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
                  {checkColorChips.length === 0 ? (
                    <div style={{padding:"20px 0",width:"100%",textAlign:"center",color:"#9ca3af",fontSize:14}}>
                      ไม่พบสีของสินค้า
                    </div>
                  ) : checkColorChips.map(function(c) {
                    var already = c.skus.length > 0 && c.skus.every(function(sku){ return checkPicked.has(sku); });
                    return (
                      <button key={c.name} disabled={already}
                        onClick={function(){
                          setCheckPicked(function(prev){
                            var n = new Set(prev);
                            c.skus.forEach(function(sku){ n.add(sku); });
                            return n;
                          });
                        }}
                        style={{padding:"8px 14px",borderRadius:20,fontSize:13,fontWeight:already?600:400,
                                cursor:already?"default":"pointer",fontFamily:"inherit",
                                border: already?"2px solid #1f7f44":"1px solid #e5e7eb",
                                background:already?"#dcf2e2":"#fff", color:already?"#1f7f44":"#374151"}}>
                        <span style={{width:10,height:10,borderRadius:"50%",background:c.hex,
                                      border:"1px solid rgba(0,0,0,.1)",display:"inline-block",
                                      marginRight:4,verticalAlign:"middle"}}/>
                        {already ? "✓ " : ""}{c.name} <span style={{fontSize:11,opacity:.7}}>({c.skus.length})</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {/* รายการที่จะส่ง — union ของทั้ง 2 แหล่ง (checkFinalSkus) ให้เห็นก่อนกดส่งเสมอ ไม่ว่า
                จะเลือกด้วยวิธีไหน · ห้ามโชว์แค่รหัส+ชื่อ (กติกา UI ของ repo) และต้องมีเพดาน render */}
            {checkFinalSkus.size > 0 && (
              <div style={{borderTop:"1px solid #e5e7eb",padding:"10px 16px",overflowY:"auto",maxHeight:"30vh"}}>
                <div style={{fontSize:13,fontWeight:700,marginBottom:8}}>
                  📋 จะส่งไปนับ {checkFinalSkus.size} รายการ
                </div>
                <div style={{display:"flex",flexDirection:"column",gap:6}}>
                  {checkPreviewShown.map(function(p) {
                    return (
                      <div key={p.sku} style={{display:"flex",alignItems:"center",gap:8}}>
                        <div style={{width:36,height:36,borderRadius:8,flexShrink:0,overflow:"hidden",
                                     background:"#f3f4f6",border:"1px solid #e5e7eb",
                                     display:"flex",alignItems:"center",justifyContent:"center"}}>
                          {p.imageUrl
                            ? <img src={p.imageUrl} alt={p.name} loading="lazy"
                                style={{width:"100%",height:"100%",objectFit:"contain"}}/>
                            : <span style={{fontSize:16}}>{CAT_EMOJI[p.cat] || "📦"}</span>}
                        </div>
                        <div style={{flex:1,minWidth:0}}>
                          <div style={{fontSize:11,fontFamily:"monospace",color:"#6b7280"}}>{p.sku}</div>
                          <div style={{fontSize:12,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.name}</div>
                        </div>
                        <button onClick={function(){
                            setCheckExcluded(function(prev){ var n = new Set(prev); n.add(p.sku); return n; });
                          }}
                          style={{background:"none",border:"none",fontSize:16,cursor:"pointer",color:"#9ca3af",flexShrink:0}}>✕</button>
                      </div>
                    );
                  })}
                  {checkFinalProducts.length > CHECK_PREVIEW_CAP && !checkShowAll && (
                    <button onClick={function(){ setCheckShowAll(true); }}
                      style={{padding:"8px 0",background:"none",border:"none",color:"#1f7f44",fontSize:12,
                              fontWeight:600,cursor:"pointer",fontFamily:"inherit"}}>
                      และอีก {checkFinalProducts.length - CHECK_PREVIEW_CAP} รายการ (แตะเพื่อดูทั้งหมด)
                    </button>
                  )}
                </div>
              </div>
            )}
            <div style={{padding:"16px",borderTop:"1px solid #e5e7eb"}}>
              {/* ⚠️ อ่านจาก checkFinalSkus/checkFinalProducts (union ของ 🏭 ร้านค้า + 🔍 ค้นชื่อ)
                  ที่เดียว — ห้ามคำนวณ products.filter(...) ซ้ำอีกชุดในนี้ (กฎเหล็ก Plan §2 ข้อ 3) */}
              <button disabled={!checkFinalSkus.size || sendingCheck}
                onClick={async function(){
                  var ps = checkFinalProducts;
                  if(!ps.length) return;
                  setSendingCheck(true);
                  try {
                    var res = await dmjFetch(SHEET_DEPLOY_URL, {
                      method:"POST", headers:{"Content-Type":"text/plain;charset=utf-8"},
                      // suppliers = รหัสร้านที่เลือกจากแท็บ 🏭 (ไม่ใช่ SKU) — backend ใช้แทนรายชื่อ
                      // สินค้าในแจ้งเตือน (อ่านง่ายกว่ารายชื่อสินค้าเป็นสิบ-ร้อยตัว) · ยังเป็น
                      // Array.from(checkSuppliers) เป๊ะเหมือนเดิม แม้บาง SKU ใน ps จะมาจากแท็บ 🔍
                      // ก็ตาม (Option B ไม่ผสม 2 แหล่ง ดู Plan §2 กฎเหล็กข้อ 5)
                      // sourceLabel (Phase 4) = ข้อความสรุปทุกแท็บที่มีส่วนร่วมจริง — backend ให้
                      // ตัวนี้ชนะ suppliers/names เวลาสร้างข้อความแจ้งเตือน (stockCheckPreviewText_)
                      body: JSON.stringify({createStockCheck:true, actor: role,
                        skus: ps.map(function(p){ return p.sku; }),
                        names: ps.map(function(p){ return p.name||p.sku; }),
                        suppliers: Array.from(checkSuppliers),
                        sourceLabel: checkSourceLabel}),
                    });
                    var json = await dmjJson(res);
                    if(json.success){
                      showCheckToast({type:"success",message:"ส่งคำขอเช็คสต็อก " + ps.length + " รายการแล้ว ✅"});
                      setCheckSendOpen(false);
                      setCheckSuppliers(new Set());
                      resetCheckPicker();
                    } else showCheckToast({type:"error",message:"เกิดข้อผิดพลาด"});
                  } catch(e){ showCheckToast({type:"error",message:"ส่งไม่สำเร็จ"}); }
                  setSendingCheck(false);
                }}
                style={{width:"100%",background:checkFinalSkus.size?"#1f7f44":"#e5e7eb",
                        color:checkFinalSkus.size?"#fff":"#9ca3af",border:"none",borderRadius:10,
                        padding:"14px",fontWeight:700,fontSize:16,cursor:checkFinalSkus.size?"pointer":"not-allowed"}}>
                {sendingCheck ? "กำลังส่ง..." : checkFinalSkus.size ? "📤 ส่งขอเช็ค " + checkFinalSkus.size + " รายการ" : "เลือกสินค้าก่อน"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Floating button (owner/dev + saler/storedevice) — ลากได้ ── */}
      {canSendCheck && (
        <div ref={floatRef}
          onMouseDown={function(e){ startDrag(e.clientX, e.clientY); }}
          onMouseMove={function(e){ moveDrag(e.clientX, e.clientY); }}
          onMouseUp={endDrag}
          onTouchStart={function(e){ startDrag(e.touches[0].clientX, e.touches[0].clientY); e.stopPropagation(); }}
          onTouchMove={function(e){ moveDrag(e.touches[0].clientX, e.touches[0].clientY); e.preventDefault(); }}
          onTouchEnd={endDrag}
          onClick={function(e){ if(!dragRef.current.moved) setCheckSendOpen(true); }}
          style={{position:"fixed", right:20, bottom:90, zIndex:800,
                  width:56, height:56, borderRadius:28,
                  background:"#1f7f44", color:"#fff",
                  display:"flex", alignItems:"center", justifyContent:"center",
                  fontSize:22, boxShadow:"0 4px 12px rgba(0,0,0,.25)",
                  cursor:"grab", userSelect:"none", touchAction:"none"}}>
          📤
        </div>
      )}
    </div>
  );
}

// ────────────── Product Card ──────────────
// ────────────── Order Modal ──────────────
// ปุ่มลัดจำนวนที่สั่งบ่อย — **ไม่ใช่ขั้นต่ำ** ของบางอย่างสั่งน้อยกว่านี้ได้ (เจ้าของยืนยัน ส.ค. 2026)
// เดิมเริ่มที่ 24 และตั้ง 24 เป็นค่าเริ่มต้นไว้ให้เลย → พนักงานที่อยากสั่ง 6 ต้องไปแก้ในช่อง
// "กรอกเอง" ที่มีเลข 24 ค้างอยู่ ซึ่งเป็นจุดที่เลขเพี้ยนบ่อยที่สุด (ดูคอมเมนต์ที่ช่องกรอกเอง)
const QUICK_QTYS = [6, 12, 24, 36, 48, 60];
// เช็คหน้าร้านล่าสุดใหม่กว่านี้ (นาที) = ถือว่ายังสด ไม่ต้องนับซ้ำตอนกดสั่ง
const FS_CHECK_FRESH_MIN = 120;

// ── cid ข้ามการปิด-เปิด OrderModal (localStorage) ──────────────────────────
// เดิม cid อยู่ใน useRef ของ component เท่านั้น → ปิด modal (× หรือแตะพื้นหลัง) ระหว่างที่
// คำสั่งเดิมยังค้างอยู่ (เช่นตอน "กำลังตรวจสอบ...") แล้วเปิดใหม่ = component คนละ instance
// ได้ cid ใหม่ทันที ฝั่ง GAS จึงมองว่าเป็นคำสั่งคนละอันและเขียนแถวใหม่จริง ทั้งที่คำสั่งเดิม
// อาจไปเขียนสำเร็จอยู่แล้วเบื้องหลัง (ปิด component ไม่ได้ยกเลิก fetch ที่ยิงไปแล้ว)
// → เก็บ cid ลง localStorage ผูกกับ sku+qty+orderType (หลักเดียวกับ dmj_ship_tid_v1 ของ
// การส่งของ) ให้เปิดใหม่ยังได้ cid เดิม ตราบใดที่ยังไม่เกิน ORDER_CID_MAX_AGE_MS
const LS_ORDER_CID = "dmj_order_cid_v1";
const ORDER_CID_MAX_AGE_MS = 30 * 60 * 1000; // นานพอให้รอด "ปิดแอป/รีโหลดแล้วกลับมา" สั้น ๆ
                                              // สั้นพอไม่ให้ไปทับคำสั่งใหม่ที่ตั้งใจแยกกันจริง ๆ
function readOrderCidStore_() {
  try { return JSON.parse(localStorage.getItem(LS_ORDER_CID) || "{}") || {}; }
  catch (e) { return {}; }
}
function pruneOrderCidStore_(store) {
  const now = Date.now(), out = {};
  Object.keys(store).forEach(k => {
    const v = store[k];
    if (v && v.cid && (now - (v.at || 0)) < ORDER_CID_MAX_AGE_MS) out[k] = v;
  });
  return out;
}
function getStoredOrderCid_(key) {
  const store = pruneOrderCidStore_(readOrderCidStore_());
  return (store[key] && store[key].cid) || null;
}
function saveOrderCid_(key, cid) {
  const store = pruneOrderCidStore_(readOrderCidStore_());
  store[key] = { cid, at: Date.now() };
  try { localStorage.setItem(LS_ORDER_CID, JSON.stringify(store)); } catch (e) {}
}
function clearOrderCid_(key) {
  if (!key) return;
  const store = readOrderCidStore_();
  if (store[key]) { delete store[key]; try { localStorage.setItem(LS_ORDER_CID, JSON.stringify(store)); } catch (e) {} }
}

function OrderModal({ product, onClose, pendingOrderQty, pendingOrderBy, whReady, onOrderSuccess, defaultQty, role }) {
  useBackHandler(onClose); // Android back = ปิด modal สั่งของ
  // qty = จำนวนที่จะสั่งจริง · 0 = ยังไม่เลือก (ปุ่มยืนยันจะยังกดไม่ได้)
  // **ห้ามตั้งค่าเริ่มต้นเป็นตัวเลขลอย ๆ** — เดิม default 24 ทำให้พนักงานที่เผลอกดยืนยัน
  // ได้ 24 ชิ้นทั้งที่ไม่ได้ตั้งใจเลือก และของหลายอย่างสั่งน้อยกว่า 24
  const [qty, setQty] = uS(defaultQty > 0 ? defaultQty : 0);
  // เปิดโหมดกรอกเองให้เลยถ้า defaultQty ("ควรสั่ง") ไม่ตรงปุ่มลัดอันไหน — ไม่งั้นตัวเลขนั้น
  // จะโผล่แค่บนปุ่มยืนยัน มองไม่เห็นว่าแก้ได้ที่ไหน
  const [customMode, setCustomMode] = uS(defaultQty > 0 && QUICK_QTYS.indexOf(defaultQty) < 0);
  // ช่อง "กรอกเอง" ผูกกับ draft (ข้อความดิบ) ไม่ผูกกับ qty โดยตรง — หลักเดียวกับ prepQtyDraft
  // ในหน้ารายการสั่งของ · ดูเหตุผลเต็มที่คอมเมนต์ตรง <input> ด้านล่าง
  const [qtyDraft, setQtyDraft] = uS(() => (defaultQty > 0 ? String(defaultQty) : ""));
  const [orderType, setOrderType] = uS('รอขึ้นรถ');
  const [loading, setLoading] = uS(false);
  const [done, setDone] = uS(false);
  const [err, setErr] = uS(null);

  // ── ใครนับหน้าร้านได้ / ใครต้องนับก่อนถึงจะสั่งได้ ──
  // ⚠️ แยกเป็น 2 ตัวโดยตั้งใจ — "นับได้" (การ์ดนับโผล่ + บันทึกยอดเข้าระบบได้) กับ
  //    "ต้องนับก่อนถึงจะสั่งได้" (กั้นปุ่มยืนยัน) ไม่ใช่เรื่องเดียวกัน
  //    · saler/storedevice ยืนอยู่หน้าร้านเห็นชั้นวางจริง → ให้กดนับ/บันทึกได้ (เจ้าของสั่ง
  //      ส.ค. 2026 — storedevice เพิ่มทีหลังตามคำขอเดียวกัน เพราะเป็นเครื่องที่วางหน้าร้านจริง)
  //    · แต่ **ไม่บังคับ** เพราะงานหลักคือปิดการขายให้ทันลูกค้าที่ยืนรออยู่
  //      บังคับนับก่อนสั่งเมื่อไหร่ = ขวางการขายด้วยงานที่ไม่ใช่ของเขา
  //    ยุบกลับเป็นตัวเดียวเมื่อไหร่ 2 role นี้จะโดนกั้นปุ่มยืนยันทันที **โดยไม่มีอะไรเตือน**
  const effRole = role || sessionStorage.getItem("dmj_role") || "";
  const canFsCheck  = effRole === "frontstore" || effRole === "employee"
                      || effRole === "saler" || effRole === "storedevice";
  const mustFsCheck = effRole === "frontstore" || effRole === "employee";
  const [fsQty, setFsQty] = uS("");          // "" = ยังไม่กรอก
  const [fsSaveFailed, setFsSaveFailed] = uS(false);
  const fsQtyNum = fsQty === "" ? null : Math.max(0, parseInt(fsQty) || 0);

  // เพิ่งเช็คไปไม่เกิน 2 ชม. → ข้ามการนับได้ (กันนับซ้ำตอนสั่งของรัว ๆ) แต่กด "นับใหม่" ได้เสมอ
  const fsFreshMin = uM(() => {
    if (!canFsCheck || !product.frontStoreCheckedAt) return null;
    if (typeof parseCheckDateMs !== "function") return null;
    const t = parseCheckDateMs(product.frontStoreCheckedAt);
    if (isNaN(t)) return null;
    const mins = Math.floor((Date.now() - t) / 60000);
    return (mins >= 0 && mins < FS_CHECK_FRESH_MIN) ? mins : null;
  }, [canFsCheck, product.frontStoreCheckedAt]);
  const [fsRecount, setFsRecount] = uS(false);      // true = ผู้ใช้ขอนับใหม่ทั้งที่ยังสด
  const fsSkipped = fsFreshMin != null && !fsRecount;
  // กั้นปุ่มยืนยัน = เฉพาะ role ที่ "ต้อง" นับ (saler/storedevice นับได้แต่ไม่ถูกกั้น)
  const fsBlocked = mustFsCheck && !fsSkipped && fsQtyNum == null;

  // ── auto-save จำนวนที่นับได้ (debounce 2 วิ) → ชีต "จำนวนหน้าร้าน" + push ZORT ทันที ──
  //  นับแล้วถึงไม่สั่งต่อ (ปิด modal ทิ้ง) ยอดที่นับก็เข้าระบบแล้ว — ไม่เสียของที่นับมา
  const [fsSavedQty, setFsSavedQty] = uS(null);     // ค่าที่บันทึกเข้าระบบไปแล้ว
  const [fsSaving, setFsSaving] = uS(false);
  const fsDirty = canFsCheck && !fsSkipped && fsQtyNum != null && fsQtyNum !== fsSavedQty;

  const fsErrRef = React.useRef("");   // เหตุผลจริงที่บันทึกไม่ผ่าน (เอาไปโชว์ตอนกดสั่ง)
  const fsSavedRef = React.useRef(null);   // ค่าที่บันทึกแล้ว (ref — closure ของ timer เห็นค่าล่าสุดเสมอ)
  const fsInflightRef = React.useRef(null); // งานบันทึกที่กำลังวิ่งอยู่ (มีได้ทีละงานเดียว)

  // ⚠️ ต้อง "ต่อคิว" ไม่ใช่ยิงขนาน — เดิม auto-save (debounce 2 วิ) กับปุ่มยืนยันสั่ง
  //    เรียกตัวนี้ซ้อนกันได้ (timer ยิงไปแล้ว แต่ fsDirty ยังไม่ทันเป็น false ตอนผู้ใช้กดปุ่ม)
  //    → updateFrontStore 2 ตัววิ่งพร้อมกัน แย่ง LockService กันเอง และ GAS ปฏิเสธ
  //    execution ที่ซ้อนกันด้วย **หน้า HTML** (ไม่ใช่ JSON) = ต้นตอ "Unexpected token '<'"
  //    ที่พนักงานเจอ · คิวเดียวจบ ทั้งเร็วกว่าและไม่ต้องแย่ง lock
  const saveFsQty = (n) => {
    const run = async () => {
      if (fsSavedRef.current === n) return true;   // มีคนบันทึกค่านี้ไปแล้วระหว่างรอคิว
      setFsSaving(true);
      const res = await syncFrontStoreData([{ sku: product.sku, qty: n }]);
      setFsSaving(false);
      if (res && res.success === false) {
        fsErrRef.current = res.error || "";
        setFsSaveFailed(true);
        return false;
      }
      fsErrRef.current = "";
      fsSavedRef.current = n;
      setFsSavedQty(n); setFsSaveFailed(false);
      return true;
    };
    const p = (fsInflightRef.current || Promise.resolve()).catch(() => {}).then(run);
    fsInflightRef.current = p;
    return p;
  };

  uE(() => {
    // fsSaveFailed = หยุด auto-retry (กันยิงรัวตอนเน็ตหลุด) — แก้เลขใหม่/กดสั่ง ค่อยลองอีกที
    if (!fsDirty || fsSaving || loading || fsSaveFailed) return;
    const t = setTimeout(() => { saveFsQty(fsQtyNum); }, 2000);
    return () => clearTimeout(t);
  }, [fsDirty, fsQtyNum, fsSaving, loading, fsSaveFailed]);

  // ปิด modal ก่อน debounce ครบ → ยิงบันทึกทิ้งไว้ (fire-and-forget) ไม่ให้ยอดที่นับหาย
  const fsFlushRef = React.useRef({});
  fsFlushRef.current = { sku: product.sku, qty: fsQtyNum, saved: fsSavedQty, dirty: fsDirty };
  uE(() => () => {
    const f = fsFlushRef.current;
    // เช็คกับ ref ไม่ใช่ state — กันยิงซ้ำกับงานที่เพิ่งบันทึกค่าเดียวกันไปแล้ว
    if (f.dirty && f.qty != null && fsSavedRef.current !== f.qty) {
      const p = (fsInflightRef.current || Promise.resolve()).catch(() => {});
      p.then(() => {
        if (fsSavedRef.current === f.qty) return;   // คิวก่อนหน้าบันทึกให้แล้ว
        syncFrontStoreData([{ sku: f.sku, qty: f.qty }]);
      });
    }
  }, []);

  const sheetUrl = (typeof GOOGLE_SHEET_URL !== 'undefined') ? GOOGLE_SHEET_URL : null;
  const outOfStock = (product.qtyWH !== undefined ? product.qtyWH : product.qty) <= 0;

  const orderDone = () => {
    setDone(true);
    // คำสั่งนี้จบสมบูรณ์แล้ว — เลิกจำ cid ไว้ (กันวันหลังสั่งจำนวนเดิมของสินค้าเดิมแล้วถูก
    // dedup ทิ้งเงียบ ๆ ทั้งที่ตั้งใจสั่งเป็นครั้งใหม่จริง ๆ)
    clearOrderCid_(orderCidRef.current.key);
    onOrderSuccess && onOrderSuccess(product.sku, qty);
    setTimeout(onClose, 2000);
  };

  // ── cid = กุญแจกันสั่งซ้ำ (idempotency key) ──────────────────────────────
  // GAS เก็บ cid ไว้กับแถวที่สั่ง (col O) → ยิงซ้ำด้วย cid เดิมจะไม่เกิดแถวใหม่
  // ต้องคงค่าเดิมไว้ตลอดที่ผู้ใช้ยัง "สั่งของชิ้นเดิม จำนวนเดิม ประเภทเดิม" อยู่
  // (ทั้งตอน retry เองและตอนผู้ใช้กดยืนยันซ้ำ) · เปลี่ยนจำนวน/ประเภท = คนละคำสั่ง → cid ใหม่
  // ⚠️ เก็บสำรองไว้ใน localStorage ด้วย (ไม่ใช่แค่ ref) — ปิด modal (× หรือแตะพื้นหลัง) ระหว่าง
  // ที่คำสั่งเดิมยังไม่ทราบผล แล้วเปิดใหม่ ต้องได้ cid เดิม ไม่งั้นกลายเป็นคำสั่งคนละอันจริง ๆ
  // ในสายตา GAS (ดู "หน้าสั่งของ พอมันขึ้นกำลังตรวจสอบ ทำให้สั่งของซ้ำ")
  const orderCidRef = React.useRef({ key: "", cid: "" });
  const orderCid = () => {
    const key = `${product.sku}|${qty}|${orderType}`;
    if (orderCidRef.current.key !== key || !orderCidRef.current.cid) {
      const cid = getStoredOrderCid_(key)
        || `${product.sku}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      orderCidRef.current = { key, cid };
      saveOrderCid_(key, cid);
    }
    return orderCidRef.current.cid;
  };

  const [retryNote, setRetryNote] = uS("");

  // ถาม GAS ตรง ๆ ว่าคำสั่ง cid นี้ลงชีตไปแล้วหรือยัง
  //  true  = ลงแล้ว · false = ยังไม่ลง (เชื่อถือได้ = ยิงซ้ำได้ปลอดภัย)
  //  null  = ตอบไม่ได้/ตอบมาไม่ใช่รูปแบบนี้ (เน็ตพัง หรือ GAS ยังเป็นโค้ดเก่าที่ไม่รู้จัก
  //          orderCheck) — **ห้ามยิงซ้ำเมื่อได้ null** เพราะถ้าเป็นโค้ดเก่า cid จะไม่กันซ้ำให้
  const checkOrderByCid = async (cid) => {
    const _sep = sheetUrl.includes('?') ? '&' : '?';
    try {
      // dmjFetch (มี timeout ในตัว) แทน fetch ดิบ — เดิมไม่มีเพดานเวลาเลย เน็ตไม่นิ่งแล้ว
      // ค้างได้ไม่จบ ยิ่งทำให้ผู้ใช้ทนรอไม่ไหวจนไปปิด modal เอง (ต้นตอที่แท้จริงของสั่งซ้ำ)
      const d = await dmjJson(await dmjFetch(
        `${sheetUrl}${_sep}action=orderCheck&cid=${encodeURIComponent(cid)}&_t=${Date.now()}`,
        { cache: 'no-store', dmjTimeoutMs: 20000 }));
      return (d && d.ok === true && typeof d.found === 'boolean') ? d.found : null;
    } catch (e) { return null; }
  };

  // เช็คจากชีตจริงว่า "ออเดอร์ลงไปแล้วหรือยัง" — ใช้ตอนยิงไปแล้วไม่ได้คำตอบที่อ่านได้
  //
  // ทำไมต้องมี: GAS เขียนออเดอร์ลงชีตเสร็จแล้วยังตอบกลับเป็นหน้า HTML ได้ (execution ซ้อนกัน/
  // ตอบช้าจนหลุด) → ของถูกสั่งจริงแต่เว็บไม่รู้ เลยไม่ขึ้น "✅ บันทึกรายการสำเร็จ" และไม่ขึ้น
  // ป้าย "สั่งแล้ว" ทั้งที่คลังเห็นออเดอร์แล้ว — อาการที่เจ้าของแจ้งมาตรง ๆ
  //
  // ⚠️ ห้ามแก้ด้วยการ "ยิงซ้ำอัตโนมัติ" เด็ดขาด — action=order ไม่ idempotent
  //    ยิงซ้ำตอนที่ใบแรกลงไปแล้ว = สั่งซ้ำ 2 ใบ คลังจัดของ 2 รอบ · ต้องเช็คก่อนเสมอ
  //
  // วิธีเทียบ: ยอด "รอ" ของ SKU นี้จากชีต ต้องเพิ่มขึ้นอย่างน้อยเท่าจำนวนที่เพิ่งสั่ง
  // (ไม่ต้อง parse วันที่ในชีตซึ่งเป็น พ.ศ. — บทเรียนข้อ 11)
  const verifyOrderLanded = async (before) => {
    const _sep = sheetUrl.includes('?') ? '&' : '?';
    try {
      const d = await dmjJson(await dmjFetch(`${sheetUrl}${_sep}action=orders&_t=${Date.now()}`,
                                          { cache: 'no-store', dmjTimeoutMs: 20000 }));
      if (!d || !Array.isArray(d.orders)) return false;
      const key = String(product.sku || '').trim().toUpperCase();
      let total = 0;
      d.orders.forEach(o => {
        if (String(o.sku || '').trim().toUpperCase() !== key) return;
        const isPending = !o.status || o.status === 'รอ' || o.status === 'pending';
        if (isPending) total += Number(o.orderQty) || 0;
      });
      return total >= before + qty;
    } catch (e) { return false; }
  };

  // ยิง action=order ไป GAS
  //  · ใช้ dmjJson แทน r.json() — GAS ที่ล่ม/ตอบช้าจะคืนหน้า HTML มา ถ้า parse ตรง ๆ
  //    พนักงานจะเห็น "Unexpected token '<' … is not valid JSON" ซึ่งอ่านไม่ออก
  //  · อ่านคำตอบไม่ได้ ≠ สั่งไม่สำเร็จ → ถาม cid ก่อนเสมอ (ลงแล้ว = สำเร็จ)
  //  · ยิงซ้ำได้เฉพาะเมื่อ **ยืนยันแล้วว่ายังไม่ลง** — ถามไม่ได้/ตอบกำกวมห้ามยิงซ้ำ
  //    (GAS ที่ยังเป็นโค้ดเก่าไม่รู้จัก cid → ยิงซ้ำ = สั่งสองใบ ซึ่งแย่กว่าขึ้นแดง)
  const ORDER_ATTEMPTS = 3;
  const placeOrder = async () => {
    // รอให้ updateFrontStore ที่ค้างอยู่จบก่อนเสมอ — ยิงชนกันคือเหตุที่ GAS ตอบหน้า HTML
    // (auto-save อาจยิงไปแล้วโดยที่ fsDirty เป็น false ตอน handleSubmit อ่านค่า)
    if (fsInflightRef.current) { try { await fsInflightRef.current; } catch (e) { /* จัดการแล้วใน saveFsQty */ } }
    const cid = orderCid();
    const _sep = sheetUrl.includes('?') ? '&' : '?';
    // ส่ง name/image ไปด้วย — handleOrder_ เขียนลงคอลัมน์ G/J ของชีต "ลำดับที่สั่งสินค้า"
    // (เดิมไม่ส่ง ทุกออเดอร์เลยได้ชื่อ/รูปว่าง คลังต้องเปิดหารหัสเองว่าคือของอะไร)
    const img = String(product.imageUrl || '');
    const url = `${sheetUrl}${_sep}action=order&sku=${encodeURIComponent(product.sku)}`
              + `&qty=${qty}&orderType=${encodeURIComponent(orderType)}`
              + `&name=${encodeURIComponent(product.name || '')}`
              + (img && img.length <= 300 ? `&image=${encodeURIComponent(img)}` : '')
              // cid → GAS เช็คก่อนเขียนว่าคำสั่งนี้เคยลงไปแล้วหรือยัง (กันสั่งสองเด้ง)
              + `&cid=${encodeURIComponent(cid)}`
              // sessionToken → GAS หา "ใครเป็นคนสั่ง" จาก session เอง (ไม่เชื่อชื่อที่ client ส่ง)
              // doGet ไม่ผ่าน dmjFetch ที่แนบ token ให้อัตโนมัติ จึงต้องแนบเองเหมือน getAuditLog
              + `&sessionToken=${encodeURIComponent(localStorage.getItem('dmj_session_token') || '')}`;
    // ยอดที่ค้างอยู่ "ก่อนสั่ง" — ใช้เป็นฐานเทียบตอน cid ถามไม่ได้ (GAS โค้ดเก่า)
    const before = Number(pendingOrderQty) || 0;
    let lastErr = null;

    for (let attempt = 1; attempt <= ORDER_ATTEMPTS; attempt++) {
      if (attempt > 1) setRetryNote(`เน็ตไม่นิ่ง — กำลังลองใหม่ครั้งที่ ${attempt - 1}…`);
      try {
        const d = await dmjJson(await dmjFetch(url + `&_t=${Date.now()}`, { cache: 'no-store' }));
        if (d && d.ok) { setRetryNote(""); orderDone(); return true; }
        // ล็อกไม่ว่าง (retryable) → ลองใหม่ได้ · error อื่นคือของจริง ลองกี่ครั้งก็เหมือนเดิม
        if (!d || !d.retryable) {
          setRetryNote(""); setErr((d && d.error) || 'บันทึกรายการสั่งไม่สำเร็จ');
          return false;
        }
        lastErr = new Error(d.error || '');
      } catch (e) {
        lastErr = e;
      }

      // อ่านคำตอบไม่ได้ → ถามชีตก่อนว่าลงไปแล้วหรือยัง
      setRetryNote("กำลังตรวจสอบว่าคำสั่งเข้าระบบหรือยัง…");
      const landed = await checkOrderByCid(cid);
      if (landed === true) { setRetryNote(""); orderDone(); return true; }
      if (landed === null) {
        // ถามด้วย cid ไม่ได้ → ใช้วิธีเดิม (นับยอด "รอ" ของ SKU นี้) แล้วหยุด ห้ามยิงซ้ำ
        setRetryNote("");
        if (await verifyOrderLanded(before)) { orderDone(); return true; }
        setErr(dmjErrText(lastErr) + ' · ยังไม่พบรายการในระบบ กดลองใหม่ได้');
        return false;
      }
      // landed === false → ยืนยันแล้วว่ายังไม่ลง ยิงซ้ำได้ปลอดภัย
      if (attempt < ORDER_ATTEMPTS) {
        await new Promise(res => setTimeout(res, attempt === 1 ? 800 : 2500));
      }
    }

    setRetryNote("");
    // ครบทุกครั้งแล้วยังไม่ลง — บอกตรง ๆ ว่ายังไม่ได้สั่ง และกดซ้ำได้ (cid กันซ้ำให้แล้ว)
    setErr('ยังสั่งไม่สำเร็จ (เน็ตไม่นิ่ง) — กดปุ่มยืนยันซ้ำได้เลย ระบบกันสั่งซ้ำให้แล้ว');
    console.warn('placeOrder failed after retries:', lastErr);
    return false;
  };

  // คลังหมด → สั่งไม่ได้ แต่ยังนับหน้าร้านได้ (auto-save ยิงเองอยู่แล้ว ปุ่มนี้คือบันทึกทันทีแล้วปิด)
  const handleSaveAndClose = async () => {
    if (!fsDirty) { onClose(); return; }
    setLoading(true); setErr(null);
    const ok = await saveFsQty(fsQtyNum);
    setLoading(false);
    if (!ok) { setErr('บันทึกจำนวนหน้าร้านไม่สำเร็จ — ' + (fsErrRef.current || 'ลองใหม่อีกครั้ง')); return; }
    onClose();
  };

  const handleSubmit = async (skipFsSave) => {
    if (outOfStock) return;
    if (!sheetUrl) { setErr('ไม่พบ GOOGLE_SHEET_URL'); return; }
    if (qty < 1) { setErr('กรุณาระบุจำนวน'); return; }
    if (fsBlocked) { setErr('กรุณากรอกจำนวนที่เหลือหน้าร้านก่อน'); return; }
    setLoading(true); setErr(null); setRetryNote("");
    try {
      // บันทึกจำนวนหน้าร้านที่นับได้ก่อน (ปกติ auto-save ยิงไปแล้ว — เหลือเคสกดสั่งเร็วกว่า 2 วิ)
      if (fsDirty && !skipFsSave) {
        const ok = await saveFsQty(fsQtyNum);
        if (!ok) {
          setErr('บันทึกจำนวนหน้าร้านไม่สำเร็จ — ' + (fsErrRef.current || 'เน็ตอาจหลุด')
                 + ' · ลองใหม่ หรือกดสั่งเลยโดยไม่บันทึก');
          return;
        }
      }
      await placeOrder();
    } finally {
      setLoading(false);
    }
  };

  const btnBase = {borderRadius:8, border:"1px solid var(--bdr)", cursor:"pointer",
                   fontFamily:"inherit", fontWeight:700, fontSize:13, padding:"8px 0",
                   transition:"all .12s"};

  // ⚠️ ปิด modal ไม่ได้ระหว่างกำลังยิง/ตรวจสอบคำสั่ง (loading) — เดิมปิดได้ตลอด ทำให้ผู้ใช้ที่
  // ทนรอ "กำลังตรวจสอบว่าคำสั่งเข้าระบบหรือยัง…" ไม่ไหวกดปิดแล้วเปิดสั่งใหม่ คำขอเดิมที่ยังค้าง
  // อยู่เบื้องหลัง (ปิด component ไม่ได้ยกเลิก fetch) อาจไปเขียนสำเร็จทีหลัง รวมกับคำขอใหม่ =
  // สั่งซ้ำ 2 แถวจริง (cid เดิมถูกทิ้งไปตอน unmount ก่อนแก้ — ตอนนี้กันอีกชั้นด้วย localStorage
  // ข้างบนแล้ว แต่ปิดไม่ได้เลยระหว่างรอผลชัดเจนกว่า/ปลอดภัยกว่า)
  const closeBlocked = loading;
  const guardedClose = () => { if (!closeBlocked) onClose(); };
  return (
    <div onClick={guardedClose} data-modal="order" style={{
      position:"fixed", inset:0, zIndex:1500,
      background:"rgba(10,20,10,.6)", backdropFilter:"blur(5px)",
      display:"flex", alignItems:"center", justifyContent:"center", padding:20
    }}>
      <div onClick={ev => ev.stopPropagation()} style={{
        background:"#fff", borderRadius:16, maxWidth:420, width:"100%",
        boxShadow:"0 20px 60px rgba(0,0,0,.3)", overflow:"hidden"
      }}>
        {/* Header */}
        <div style={{padding:"16px 20px 14px", borderBottom:"1px solid var(--bdr)",
                     display:"flex", justifyContent:"space-between", alignItems:"center"}}>
          <div style={{fontWeight:700, fontSize:16}}>🛒 สั่งไปขาย</div>
          <button onClick={guardedClose} disabled={closeBlocked} title={closeBlocked ? "กำลังบันทึก — รอสักครู่" : ""}
                  style={{...btnBase, width:44, height:44, padding:0, fontSize:22,
                          color: closeBlocked ? "var(--bdr)" : "var(--muted)",
                          cursor: closeBlocked ? "not-allowed" : "pointer"}}>×</button>
        </div>

        {done ? (
          <div style={{padding:40, textAlign:"center"}}>
            <div style={{fontSize:48, marginBottom:12}}>✅</div>
            <div style={{fontWeight:700, fontSize:16, color:"var(--g-700)"}}>บันทึกรายการสำเร็จ</div>
            <div style={{fontSize:12, color:"var(--muted)", marginTop:6}}>ดูได้ที่ Sheet "ลำดับที่สั่งสินค้า"</div>
          </div>
        ) : (
          <div style={{padding:20}}>
            {/* Product info */}
            <div style={{display:"flex", gap:14, marginBottom:18, alignItems:"center",
                         background:"var(--g-50)", borderRadius:10, padding:12}}>
              {product.imageUrl ? (
                <img src={product.imageUrl} alt={product.name}
                     style={{width:60, height:60, borderRadius:8, objectFit:"contain",
                             background:"#fff", border:"1px solid var(--bdr)", flexShrink:0}}/>
              ) : (
                <div style={{width:60, height:60, borderRadius:8, background:"var(--g-100)",
                             display:"flex",alignItems:"center",justifyContent:"center",
                             fontSize:22, flexShrink:0}}>📦</div>
              )}
              <div style={{minWidth:0}}>
                <span className="skucode" style={{fontSize:10}}>{product.sku}</span>
                <div style={{fontWeight:600, fontSize:13, lineHeight:1.35, marginTop:3}}>{product.name}</div>
                <div style={{fontSize:11, color:"var(--muted)", marginTop:4}}>
                  คลัง: <b style={{color: outOfStock ? "var(--dang)" : "var(--g-700)"}}>
                    {outOfStock ? "หมดสต๊อก" : `${fmtN(product.qtyWH ?? product.qty)} ชิ้น`}
                  </b>
                  {product.price > 0 && ["owner","dev"].indexOf(sessionStorage.getItem("dmj_role")) >= 0 && <> · ราคา <b>{fmtB(product.price)}</b></>}
                </div>
              </div>
            </div>

            {/* แจ้งเตือน: สั่งแล้วค้างอยู่ / WH จัดแล้ว */}
            {((pendingOrderQty > 0) || (whReady && whReady.length > 0)) && (
              <div style={{
                marginBottom:14, borderRadius:10, overflow:"hidden",
                border:"1.5px solid #fcd34d", background:"#fffbeb",
              }}>
                {pendingOrderQty > 0 && (
                  <div style={{padding:"10px 14px", display:"flex", alignItems:"center", gap:10}}>
                    <span style={{fontSize:20}}>🟡</span>
                    <div>
                      <div style={{fontSize:12, fontWeight:700, color:"#92400e"}}>สั่งแล้ว {pendingOrderQty} ชิ้น (ยังค้างอยู่)</div>
                      {/* บอกชื่อคนสั่งไปเลย — พนักงานจะได้ไปถามคนนั้นได้ตรงตัว ไม่ต้องเดา/สั่งซ้ำ */}
                      <div style={{fontSize:11, color:"#b45309", marginTop:1}}>
                        {pendingOrderBy && pendingOrderBy.length > 0
                          ? <>🧑 สั่งโดย <b>{pendingOrderBy.join(", ")}</b> · ถามก่อนสั่งซ้ำ</>
                          : <>ตรวจสอบก่อนสั่งซ้ำ</>}
                      </div>
                    </div>
                  </div>
                )}
                {whReady && whReady.length > 0 && (
                  <div style={{
                    padding:"10px 14px",
                    display:"flex", alignItems:"center", gap:10,
                    background:"#eff6ff", borderTop:"1.5px solid #bfdbfe",
                  }}>
                    <span style={{fontSize:20}}>📦</span>
                    <div>
                      <div style={{fontSize:12, fontWeight:700, color:"#1d4ed8"}}>WH จัดของแล้ว {whReady.reduce((s,o)=>s+(o.preparedQty||0),0)} ชิ้น</div>
                      <div style={{fontSize:11, color:"#3b82f6", marginTop:1}}>เตรียมรอขึ้นรถแล้ว</div>
                    </div>
                  </div>
                )}
              </div>
            )}

              {/* เพิ่งเช็คไปไม่นาน → ข้ามการนับ แต่ยังกด "นับใหม่" ได้ */}
              {canFsCheck && fsSkipped && (
                <div style={{
                  marginBottom:16, borderRadius:12, padding:"12px 14px",
                  border:"1.5px solid var(--g-400)", background:"var(--g-50)",
                  display:"flex", alignItems:"center", gap:10,
                }}>
                  <span style={{fontSize:20}}>✅</span>
                  <div style={{flex:1, minWidth:0}}>
                    <div style={{fontSize:12, fontWeight:700, color:"var(--g-700)"}}>
                      เพิ่งเช็คหน้าร้านไป {fsFreshMin < 1 ? "เมื่อครู่นี้" : `${fsFreshMin} นาทีที่แล้ว`}
                    </div>
                    <div style={{fontSize:11, color:"var(--muted)", marginTop:1}}>
                      หน้าร้าน {fmtN(product.qtyStore || 0)} ชิ้น · ไม่ต้องนับซ้ำ{outOfStock ? "" : " สั่งได้เลย"}
                    </div>
                  </div>
                  <button onClick={() => setFsRecount(true)}
                          style={{...btnBase, padding:"8px 10px", fontSize:12, flexShrink:0}}>
                    ✏️ {t("นับใหม่")}
                  </button>
                </div>
              )}

              {/* ① เช็คของหน้าร้าน — บังคับสำหรับหน้าร้าน/พนักงาน · saler/storedevice นับได้แต่ไม่บังคับ */}
              {canFsCheck && !fsSkipped && (
                <div style={{
                  marginBottom:16, borderRadius:12, padding:14,
                  // สีเตือน (ส้ม) = "ยังกดสั่งไม่ได้จนกว่าจะกรอก" เท่านั้น — ผูกกับ fsBlocked ไม่ใช่
                  // "ยังไม่กรอก" เฉย ๆ ไม่งั้น role ที่ไม่ได้ถูกบังคับจะเห็นกรอบส้มเตือนทั้งที่กดสั่งได้ปกติ
                  border: fsBlocked ? "2px solid #f59e0b" : "2px solid var(--g-600)",
                  background: fsBlocked ? "#fffbeb" : "var(--g-50)",
                }}>
                  <div style={{fontSize:13, fontWeight:800, color: fsBlocked ? "#92400e" : "var(--g-700)"}}>
                    {outOfStock
                      ? `📋 ${t("หน้าร้านเหลือกี่ชิ้น?")}`
                      : mustFsCheck
                        ? `① ${t("นับก่อนสั่ง — หน้าร้านเหลือกี่ชิ้น?")}`
                        : `📋 ${t("นับหน้าร้าน — เหลือกี่ชิ้น?")}`}
                  </div>
                  <div style={{fontSize:11, color:"var(--muted)", marginTop:3}}>
                    ระบบบันทึกไว้ <b>{fmtN(product.qtyStore || 0)}</b> ชิ้น
                    {product.frontStoreCheckedAt ? <> · เช็คล่าสุด {product.frontStoreCheckedAt}</> : <> · ยังไม่เคยเช็ค</>}
                    {/* saler/storedevice ไม่ถูกบังคับ — บอกให้ชัด ไม่งั้นจะนึกว่าต้องกรอกก่อนถึงสั่งได้ */}
                    {!mustFsCheck && !outOfStock && <> · <b>{t("ไม่บังคับ — นับแล้วระบบบันทึกให้เลย")}</b></>}
                  </div>
                  <div style={{display:"flex", gap:8, alignItems:"center", marginTop:10}}>
                    <button onClick={() => { setFsQty(String(Math.max(0, (fsQtyNum || 0) - 1))); setFsSaveFailed(false); }}
                            style={{...btnBase, width:48, height:48, padding:0, fontSize:22, flexShrink:0}}>−</button>
                    <input type="number" inputMode="numeric" min={0} value={fsQty}
                           placeholder="?"
                           onFocus={ev => ev.target.select()}
                           onChange={ev => {
                             const v = ev.target.value;
                             setFsQty(v === "" ? "" : String(Math.max(0, parseInt(v) || 0)));
                             setFsSaveFailed(false);
                           }}
                           style={{flex:1, minWidth:0, padding:"10px 12px", height:48, boxSizing:"border-box",
                                   border:"1.5px solid var(--g-400)", borderRadius:10,
                                   fontSize:20, fontWeight:800, textAlign:"center", fontFamily:"inherit"}}/>
                    <button onClick={() => { setFsQty(String((fsQtyNum || 0) + 1)); setFsSaveFailed(false); }}
                            style={{...btnBase, width:48, height:48, padding:0, fontSize:22, flexShrink:0}}>+</button>
                  </div>
                  <div style={{display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:6, marginTop:8}}>
                    {[0, 6, 12, 24].map(q => (
                      <button key={q} onClick={() => { setFsQty(String(q)); setFsSaveFailed(false); }}
                              style={{...btnBase, padding:"9px 0",
                                background: fsQtyNum === q ? "var(--g-700)" : "#fff",
                                color: fsQtyNum === q ? "#fff" : "var(--text)",
                                borderColor: fsQtyNum === q ? "var(--g-700)" : "var(--bdr)"}}>
                        {q === 0 ? "0 หมด" : q}
                      </button>
                    ))}
                  </div>
                  {fsQtyNum != null && (
                    <div style={{fontSize:11, marginTop:8,
                                 color: fsSaveFailed ? "var(--dang)" : (!fsDirty ? "var(--g-700)" : "var(--muted)")}}>
                      {fsSaving
                        ? <>⏳ กำลังบันทึกเข้าระบบ…</>
                        : fsSaveFailed
                          ? <>⚠️ บันทึกไม่สำเร็จ — จะลองใหม่ตอนกดปุ่มด้านล่าง</>
                          : !fsDirty
                            ? <>✅ บันทึกหน้าร้าน <b>{fmtN(fsSavedQty)}</b> ชิ้น เข้าระบบ + ZORT แล้ว</>
                            : <>✏️ บันทึกอัตโนมัติใน 2 วิ (กดปุ่มด้านล่างก็บันทึกทันที)</>}
                    </div>
                  )}
                </div>
              )}

            {outOfStock ? (<>
              <div style={{background:"#fff0f0", border:"1px solid #fcc", borderRadius:10,
                           padding:16, textAlign:"center", fontSize:13, color:"var(--dang)", fontWeight:600}}>
                ⚠️ คลังหมดสต๊อก — สั่งไม่ได้ตอนนี้
                {canFsCheck && (
                  <div style={{fontSize:11, fontWeight:500, color:"var(--muted)", marginTop:5}}>
                    แต่บันทึกยอดหน้าร้านไว้ได้ เจ้าของจะเห็นว่าของหมดทั้งคลังและหน้าร้าน
                  </div>
                )}
              </div>
              <button onClick={handleSaveAndClose} disabled={loading}
                      style={{...btnBase, width:"100%", padding:"12px", fontSize:14, marginTop:12,
                              background: fsDirty ? "var(--g-700)" : "#fff",
                              color: fsDirty ? "#fff" : "var(--text)",
                              borderColor: fsDirty ? "var(--g-700)" : "var(--bdr)"}}>
                {loading
                  ? <><span className="spin" style={{width:14,height:14,borderWidth:2,display:"inline-block",verticalAlign:"middle",marginRight:6}}/> กำลังบันทึก…</>
                  : fsDirty ? `💾 ${t("บันทึกหน้าร้าน {n} ชิ้น แล้วปิด", { n: fmtN(fsQtyNum) })}` : t("ปิด")}
              </button>
            </>) : (<>
              {/* Quick qty */}
              <div style={{marginBottom:14}}>
                <div style={{fontSize:12, fontWeight:600, color:"var(--muted)", marginBottom:8}}>
                  {/* เลข ② มีความหมายเฉพาะตอนมีขั้น ① บังคับอยู่จริง — saler/storedevice ไม่มีขั้นบังคับ
                      ถ้าโชว์ ② ให้ด้วยจะกลายเป็นลำดับที่ขาดขั้นแรกไป อ่านแล้วงงว่าตกอะไรไป */}
                  {mustFsCheck && !fsSkipped ? `② ${t("จำนวนที่สั่ง (ชิ้น)")}` : t("จำนวนที่สั่ง (ชิ้น)")}
                </div>
                <div style={{display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:6, marginBottom:8}}>
                  {QUICK_QTYS.map(q => (
                    <button key={q} onClick={() => { setQty(q); setQtyDraft(String(q)); setCustomMode(false); }}
                            style={{...btnBase,
                              background: !customMode && qty===q ? "var(--g-700)" : "#fff",
                              color: !customMode && qty===q ? "#fff" : "var(--text)",
                              borderColor: !customMode && qty===q ? "var(--g-700)" : "var(--bdr)"}}>
                      {q}
                    </button>
                  ))}
                </div>
                <button onClick={() => setCustomMode(true)}
                        style={{...btnBase, width:"100%",
                          background: customMode ? "var(--g-50)" : "#fff",
                          color: "var(--muted)", borderStyle:"dashed"}}>
                  ✏️ {t("กรอกเอง")}
                </button>
                {customMode && (
                  // ⚠️ ห้าม clamp ค่าระหว่างพิมพ์เด็ดขาด (เดิมเป็น Math.max(1, parseInt(v)||1))
                  //    ลบเลขจนช่องว่าง → parseInt("")=NaN → เด้งเป็น "1" ทันทีในช่อง แล้วเลขที่
                  //    พิมพ์ต่อไปจะไปต่อท้าย 1 นั้น: ตั้งใจสั่ง 6 ได้ 16 · ตั้งใจ 2 ได้ 12
                  //    พนักงานเห็นว่าตัวเองกรอกถูก แต่ระบบบันทึกอีกเลข (เจ้าของแจ้งมาจริง ส.ค. 2026)
                  //    → เก็บข้อความดิบไว้ใน draft ปล่อยให้ว่างได้ แล้วแปลงเป็นตัวเลขแยกต่างหาก
                  //    ว่าง/ไม่ใช่ตัวเลข = qty 0 = ปุ่มยืนยันกดไม่ได้ (ปลอดภัยกว่าเดาแทนผู้ใช้)
                  <input type="number" value={qtyDraft} min={1} max={9999} autoFocus
                         inputMode="numeric"
                         onFocus={ev => ev.target.select()}
                         onChange={ev => {
                           const raw = ev.target.value;
                           setQtyDraft(raw);
                           const n = parseInt(raw, 10);
                           setQty(n > 0 ? Math.min(n, 9999) : 0);
                         }}
                         style={{marginTop:8, width:"100%", padding:"10px 12px",
                                 border:"1.5px solid var(--g-400)", borderRadius:8,
                                 fontSize:16, fontWeight:700, textAlign:"center",
                                 fontFamily:"inherit", boxSizing:"border-box"}}/>
                )}
              </div>

              {/* Order type */}
              <div style={{marginBottom:16}}>
                <div style={{fontSize:12, fontWeight:600, color:"var(--muted)", marginBottom:8}}>{t("ประเภทการรับ")}</div>
                <div style={{display:"grid", gridTemplateColumns:"1fr 1fr", gap:8}}>
                  {[{v:'หิ้ว',icon:'🚶',sub:'รับที่ร้าน/หิ้วไปเลย'},{v:'รอขึ้นรถ',icon:'🚛',sub:'รอจัดส่งทีหลัง'}].map(opt => (
                    <button key={opt.v} onClick={() => setOrderType(opt.v)}
                            style={{...btnBase, padding:"10px 8px", textAlign:"center",
                              background: orderType===opt.v ? "var(--g-700)" : "#fff",
                              color: orderType===opt.v ? "#fff" : "var(--text)",
                              borderColor: orderType===opt.v ? "var(--g-700)" : "var(--bdr)"}}>
                      <div style={{fontSize:20, marginBottom:3}}>{opt.icon}</div>
                      <div style={{fontWeight:700, fontSize:13}}>{t(opt.v)}</div>
                      <div style={{fontSize:10, opacity:.75, marginTop:2}}>{t(opt.sub)}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* กำลัง retry อยู่ — บอกให้รู้ว่าระบบยังทำงาน อย่าเพิ่งกดซ้ำ (แถบเหลือง ไม่ใช่แดง) */}
              {retryNote && (
                <div style={{background:"#fffbeb", border:"1px solid #fcd34d", borderRadius:8,
                             padding:"8px 12px", fontSize:12, color:"#92400e", marginBottom:12}}>
                  ⏳ {retryNote}
                </div>
              )}

              {err && !retryNote && (
                <div style={{background:"#fff0f0", border:"1px solid #fcc", borderRadius:8,
                             padding:"10px 12px", fontSize:12, color:"var(--dang)", marginBottom:12,
                             lineHeight:1.5}}>
                  ⚠️ {err}
                  {/* ปุ่มลองใหม่ในกล่อง error เอง — พนักงานไม่ต้องเดาว่ากดปุ่มไหนต่อ */}
                  <button onClick={() => { setErr(null); handleSubmit(false); }} disabled={loading}
                          style={{...btnBase, width:"100%", marginTop:8, padding:"9px 0",
                                  background:"#fff", color:"var(--dang)", borderColor:"#fcc"}}>
                    🔄 ลองใหม่อีกครั้ง
                  </button>
                </div>
              )}

              {/* qty < 1 = ยังไม่ได้เลือกจำนวน (หรือลบช่องกรอกเองจนว่าง) — กันสั่งด้วยเลขที่
                  ระบบเดาให้ ซึ่งเป็นสิ่งที่ทำให้สั่งผิดจำนวนมาก่อน */}
              <button onClick={() => handleSubmit(false)} disabled={loading || fsBlocked || qty < 1}
                      style={{...btnBase, width:"100%", padding:"12px", fontSize:14,
                              background: (fsBlocked || qty < 1) ? "var(--g-100)" : "var(--g-700)",
                              color: (fsBlocked || qty < 1) ? "var(--muted)" : "#fff",
                              borderColor: (fsBlocked || qty < 1) ? "var(--bdr)" : "var(--g-700)",
                              cursor: (fsBlocked || qty < 1) ? "not-allowed" : "pointer"}}>
                {loading
                  ? <><span className="spin" style={{width:14,height:14,borderWidth:2,display:"inline-block",verticalAlign:"middle",marginRight:6}}/> กำลังบันทึก…</>
                  : fsBlocked
                    ? "① กรอกจำนวนหน้าร้านก่อน"
                    : qty < 1
                      ? `👆 ${t("เลือกจำนวนที่จะสั่งก่อน")}`
                      : `✅ ${t("ยืนยันสั่ง {n} ชิ้น ({type})", { n: fmtN(qty), type: t(orderType) })}`}
              </button>

              {/* บันทึกจำนวนหน้าร้านพัง (เน็ตหลุด) → ยังสั่งของได้ ไม่ให้งานสะดุด */}
              {fsSaveFailed && !loading && (
                <button onClick={() => handleSubmit(true)}
                        style={{...btnBase, width:"100%", padding:"11px", fontSize:13, marginTop:8,
                                background:"#fff", color:"var(--dang)", borderColor:"#fcc"}}>
                  ⏭️ สั่งเลยโดยไม่บันทึกจำนวนหน้าร้าน
                </button>
              )}
            </>)}
          </div>
        )}
      </div>
    </div>
  );
}

function ProductCard({ p, rank, accent, allCats, reasonTags, onOrder, role, pendingOrderQty, whReady, prodOwner }) {
  const whReadyQty = whReady ? whReady.reduce((s,o)=>s+(o.preparedQty||0),0) : 0;
  // ⭐ ผู้ดูแลสินค้า — prodOwner มาจาก useProductOwners() ตัวเดียวที่ CategoryView เรียกครั้งเดียว
  // (ไม่เรียกซ้ำต่อการ์ด กันยิง fetch ซ้ำเป็นร้อยครั้งต่อหน้า) การ์ดนี้แค่หยิบข้อมูล/toggle ไปใช้
  const powOwner = prodOwner ? (prodOwner.owners[p.sku] || null) : null;
  const powIsMine = !!(powOwner && prodOwner.me && String(powOwner.staffId) === String(prodOwner.me));
  const powToggle = (prodOwner && !prodOwner.off) ? () => prodOwner.toggle(p.sku) : undefined;
  const totalQty = (p.qtyStore > 0 || p.qtyWH > 0) ? (p.qtyStore || 0) + (p.qtyWH || 0) : (p.qty || 0);
  const lowStock = !p.isMTO && totalQty > 0 && totalQty <= 36;
  const outOfStock = !p.isMTO && totalQty === 0;
  const hashHue = (p.sku || "").split("").reduce((a,c) => a + c.charCodeAt(0), 0) % 360;
  const [lightbox, setLightbox] = uS(false);
  // ของหมดทั้งคลัง+หน้าร้าน ก็ยังเปิด modal เพื่อ "นับหน้าร้าน" ได้ (ไม่ disable ปุ่ม)
  // ⚠️ ต้องตรงกับ canFsCheck ใน OrderModal เสมอ — ที่นี่ตัดสินว่า "ปุ่มกดได้ไหม"
  //    ส่วนโน่นตัดสินว่า "เปิดมาแล้วมีการ์ดนับให้ไหม" · ไม่ตรงกัน = กดปุ่มเข้าไปแล้วเจอ
  //    modal ที่บอกว่าสั่งไม่ได้ แต่ไม่มีอะไรให้ทำต่อเลย (ทางตัน ไม่มี error ให้เห็น)
  const canCountFs = role === "frontstore" || role === "employee"
                     || role === "saler" || role === "storedevice";
  const orderBtnDisabled = outOfStock && !canCountFs;

  // Image (real or placeholder) — imgOverride = รูปที่เพิ่งดึงจาก ZORT แบบ on-demand
  const [imgOverride, setImgOverride] = uS(null);
  const [fetchingImg, setFetchingImg] = uS(false);
  const [uploadingImg, setUploadingImg] = uS(false);
  const [imgErr, setImgErr]           = uS("");
  const cardPhotoRef = React.useRef(null);
  const effImg = imgOverride || p.imageUrl;
  const hasImg = !!effImg;

  const doFetchImg = async (e) => {
    if (e) e.stopPropagation();
    if (fetchingImg) return;
    setFetchingImg(true); setImgErr("");
    const r = await syncFetchProductImage(p.sku);
    setFetchingImg(false);
    if (r && r.success && r.data && r.data.imageUrl) setImgOverride(r.data.imageUrl);
    else setImgErr((r && r.error) || "ดึงรูปไม่สำเร็จ");
  };

  // ถ่าย/เลือกรูปให้สินค้าที่ยังไม่มีรูป → ย่อ → อัปเป็นรูปชั่วคราว (Drive) โชว์ทันที
  const pickCardPhoto = async (e) => {
    if (e) e.stopPropagation();
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file || uploadingImg) return;
    setUploadingImg(true); setImgErr("");
    try {
      const dataUrl = await productShrinkImage(file, 800);
      const r = await syncUploadProductPhoto(p.sku, dataUrl);
      if (r && r.success && r.data && r.data.imageUrl) setImgOverride(r.data.imageUrl);
      else setImgErr((r && r.error) || "อัปรูปไม่สำเร็จ");
    } catch (err) { setImgErr("เปิดรูปไม่สำเร็จ"); }
    setUploadingImg(false);
  };

  return (
    <>
    {/* data-sku = ที่ยึดให้เทสต์ตรวจได้ว่า "ลิสต์ถูกกรองจริง" ไม่ใช่แค่มาถึงแท็บ —
        เทียบด้วยข้อความบนจอไม่ได้ เพราะรหัสสินค้าโผล่ในแบนเนอร์ของค้างสั่งด้านบนด้วย
        (คอนเวนชันเดียวกับ data-order-sku ที่แถวออเดอร์ใช้อยู่) */}
    <div className="card hover" data-sku={p.sku}
         style={{padding:0, overflow:"hidden", display:"flex", flexDirection:"column"}}>
      {/* Image */}
      <div className="pcard-img" onClick={hasImg ? () => setLightbox(true) : null}
           style={{position:"relative", padding:8, background: "linear-gradient(180deg, var(--g-50), #fff)",
                   cursor: hasImg ? "zoom-in" : "default", flex:"none"}}>
        {hasImg ? (
          <div style={{
            width:"100%", aspectRatio:"1/1", borderRadius:10,
            backgroundImage:`url("${effImg}")`,
            backgroundSize:"contain", backgroundPosition:"center",
            backgroundRepeat:"no-repeat", backgroundColor:"#fff",
            border:"1px solid var(--bdr)",
          }}/>
        ) : (
          <div className="pimg" style={{
            background: p.color
              ? `linear-gradient(135deg, ${p.color.hex}22, ${accent}11)`
              : `repeating-linear-gradient(${hashHue}deg, #ffffff 0 6px, ${accent}10 6px 12px)`,
          }}>
            <div style={{textAlign:"center",lineHeight:1.6}}>
              {p.color ? (
                <div style={{
                  width:34, height:34, borderRadius:"50%",
                  background: p.color.hex, margin:"0 auto",
                  border:"2px solid #fff",
                  boxShadow:"0 2px 8px rgba(0,0,0,.12)"
                }}/>
              ) : (
                <div style={{fontSize:22,opacity:.4,color:"var(--g-500)"}}>{I.leaf}</div>
              )}
              <div style={{marginTop:6, fontSize:8.5, color:"var(--light)", fontFamily:"JetBrains Mono, monospace"}}>
                {hasImg ? "" : "NO IMAGE"}
              </div>
              {/* ปุ่มดึงรูปจาก ZORT (หลังอัปรูปในแอป ZORT) */}
              <button type="button" onClick={doFetchImg} disabled={fetchingImg}
                style={{
                  marginTop:8, padding:"5px 10px", borderRadius:999, cursor: fetchingImg ? "default" : "pointer",
                  fontSize:11, fontWeight:700, fontFamily:"inherit",
                  border:"1.5px solid var(--g-500)", background:"#fff", color:"var(--g-700)",
                  display:"inline-flex", alignItems:"center", gap:5, opacity: fetchingImg ? 0.6 : 1,
                }}>
                {fetchingImg
                  ? <><span className="spin" style={{width:11,height:11,borderWidth:2}}/> กำลังดึง…</>
                  : "🔄 ดึงรูปจาก ZORT"}
              </button>
              {/* ถ่ายรูปเอง (ชั่วคราว) — สำหรับสินค้าใหม่ที่ ZORT ยังไม่มีรูป */}
              <input ref={cardPhotoRef} type="file" accept="image/*" capture="environment"
                onChange={pickCardPhoto} style={{display:"none"}} />
              <button type="button"
                onClick={e => { e.stopPropagation(); if (!uploadingImg && cardPhotoRef.current) cardPhotoRef.current.click(); }}
                disabled={uploadingImg}
                style={{
                  marginTop:6, padding:"5px 10px", borderRadius:999, cursor: uploadingImg ? "default" : "pointer",
                  fontSize:11, fontWeight:700, fontFamily:"inherit",
                  border:"1.5px solid var(--bdr)", background:"#fff", color:"var(--text)",
                  display:"inline-flex", alignItems:"center", gap:5, opacity: uploadingImg ? 0.6 : 1,
                }}>
                {uploadingImg
                  ? <><span className="spin" style={{width:11,height:11,borderWidth:2}}/> กำลังอัป…</>
                  : "📷 ถ่ายรูป"}
              </button>
              {imgErr && (
                <div style={{marginTop:5, fontSize:9.5, color:"var(--dang)", maxWidth:150, lineHeight:1.3}}>{imgErr}</div>
              )}
            </div>
          </div>
        )}

        {/* Rank */}
        {rank != null && (
          <div style={{
            position:"absolute", top:6, left:6,
            background: rank<=3 ? accent : "#fff",
            color: rank<=3 ? "#fff" : "var(--muted)",
            border: rank<=3 ? "none" : "1px solid var(--bdr)",
            fontWeight:800, fontSize:11,
            padding:"3px 8px", borderRadius:6,
          }}>
            {rank===1?"🥇 #1":rank===2?"🥈 #2":rank===3?"🥉 #3":`#${rank}`}
          </div>
        )}

        {/* Pending order badge — มุมซ้ายบน แสดงเมื่อมีออเดอร์ค้างอยู่ */}
        {pendingOrderQty > 0 && (
          <div style={{
            position:"absolute",
            top: rank != null ? 34 : 6,
            left:6,
            background:"#f59e0b",
            color:"#fff",
            fontSize:10,
            fontWeight:700,
            padding:"3px 7px",
            borderRadius:6,
            zIndex:2,
            lineHeight:1.2,
            boxShadow:"0 1px 3px rgba(0,0,0,.15)",
          }}>{t("สั่งแล้ว {n}", { n: pendingOrderQty })}</div>
        )}

        {/* WH จัดของแล้ว badge — เตรียมของเสร็จ รอขึ้นรถ (status "สำเร็จ" ยังไม่กลายเป็น shipment) */}
        {whReadyQty > 0 && (
          <div style={{
            position:"absolute",
            top: (rank != null ? 34 : 6) + (pendingOrderQty > 0 ? 26 : 0),
            left:6,
            background:"#2563eb",
            color:"#fff",
            fontSize:10,
            fontWeight:700,
            padding:"3px 7px",
            borderRadius:6,
            zIndex:2,
            lineHeight:1.2,
            boxShadow:"0 1px 3px rgba(0,0,0,.15)",
          }}>{`📦 ${t("จัดของแล้ว {n}", { n: whReadyQty })}`}</div>
        )}

        {/* Stock badge */}
        {outOfStock && <div className="chip dang" style={{position:"absolute",top:6,right:6}}>{t("หมด")}</div>}
        {lowStock && !outOfStock && (
          <div className="chip warn" style={{position:"absolute",top:6,right:6}}>{t("เหลือ {n}", { n: totalQty })}</div>
        )}
        {p.isMTO && (
          <div className="chip" style={{position:"absolute",top:6,right:6, background:"#f3eef9", color:"#705d96", borderColor:"#d8c8e8"}}>MTO</div>
        )}
      </div>

      {/* Body */}
      <div className="pcard-body" style={{padding:"8px 12px 12px"}}>
        <div style={{display:"flex", alignItems:"center", gap:6, marginBottom:5, flexWrap:"wrap"}}>
          <span className="skucode">{p.sku}</span>
          {p.color && (
            <span style={{
              display:"inline-flex",alignItems:"center",gap:4,
              fontSize:10, fontWeight:600, color:"var(--muted)",
            }}>
              <span style={{width:9,height:9,borderRadius:"50%",background:p.color.hex,
                            border:"1px solid rgba(0,0,0,.1)"}}/>
              {p.color.name}
            </span>
          )}
          <OwnerStar owner={powOwner} isMine={powIsMine} onToggle={powToggle}
            style={{position:"static", marginLeft:"auto", minWidth:28, height:28,
                    fontSize: powIsMine ? 14 : 12, boxShadow:"none"}}/>
        </div>
        <div style={{fontSize:12.5, fontWeight:600, lineHeight:1.35,
                     overflow:"hidden", display:"-webkit-box",
                     WebkitLineClamp:2, WebkitBoxOrient:"vertical",
                     minHeight:34, marginBottom:4}}>
          {p.name}
        </div>
        {reasonTags && reasonTags.length > 0 && (
          <div style={{display:"flex",gap:4,flexWrap:"wrap",marginBottom:5}}>
            {reasonTags.map((t,i) => (
              <span key={i} style={{
                fontSize:9.5, fontWeight:700, padding:"2px 6px", borderRadius:5,
                background: t.color+"18", color: t.color,
                border:`1px solid ${t.color}30`, whiteSpace:"nowrap",
              }}>{t.text}</span>
            ))}
          </div>
        )}
        {(p.lastSupplier || p.vendor) && (
          <div className="vendor-line" style={{display:"flex",alignItems:"center",gap:4,fontSize:10.5,color:"var(--muted)",marginBottom:3}}>
            {React.cloneElement(I.store, {size:11})}
            <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.lastSupplier || p.vendor}</span>
          </div>
        )}
        {p.lastStockInDate && (
          <div style={{display:"flex",alignItems:"center",gap:4,fontSize:10,color:"var(--g-700)",marginBottom:6,fontWeight:600}}>
            <span>📅 เข้าล่าสุด {p.lastStockInDate}{p.lastStockInQty ? ` · ${p.lastStockInQty} ชิ้น` : ""}</span>
          </div>
        )}
        <div style={{display:"flex", justifyContent:"space-between", alignItems:"flex-end",
                     paddingTop:6, borderTop:"1px dashed var(--bdr)"}}>
          <div>
            <div style={{fontSize:9.5, color:"var(--muted)", fontWeight:600,textTransform:"uppercase",letterSpacing:".05em"}}>
              {p.isMTO ? t("ขายแล้ว") : t("คงเหลือ")}
            </div>
            <div style={{fontSize:14, fontWeight:700, lineHeight:1.2, color:lowStock||outOfStock?"var(--dang)":"var(--text)"}}>
              {p.isMTO ? fmtN(p.soldQty) : fmtN(totalQty)}
              <span style={{fontSize:9.5, color:"var(--muted)", fontWeight:500, marginLeft:3}}>{t("ชิ้น")}</span>
            </div>
            {!p.isMTO && (p.qtyStore > 0 || p.qtyWH > 0) && (
              <div style={{fontSize:9.5, color:"var(--muted)", marginTop:2, lineHeight:1.3}}>
                🏪 {fmtN(p.qtyStore||0)} · 🏭 {fmtN(p.qtyWH||0)}
              </div>
            )}
          </div>
          {role === 'owner' && (
            <div style={{textAlign:"right"}}>
              <div style={{fontSize:9.5, color:"var(--muted)", fontWeight:600,textTransform:"uppercase",letterSpacing:".05em"}}>{t("ราคา")}</div>
              <div style={{fontSize:14, fontWeight:800, color:accent, lineHeight:1.2}}>{fmtB(p.price)}</div>
            </div>
          )}
        </div>
      </div>

      {/* Order button */}
      {onOrder && (
        <div className="pcard-order" style={{padding:"0 12px 12px", marginTop:"auto"}}>
          <button onClick={() => !orderBtnDisabled && onOrder(p)}
                  disabled={orderBtnDisabled}
                  style={{width:"100%", padding:"9px 12px", borderRadius:8,
                          background: outOfStock ? "var(--g-100)" : "var(--g-700)",
                          color: outOfStock ? "var(--muted)" : "#fff",
                          border: outOfStock ? "1px solid var(--bdr)" : "none",
                          fontWeight:700, fontSize:12.5,
                          cursor: orderBtnDisabled ? "not-allowed" : "pointer",
                          fontFamily:"inherit", display:"flex", alignItems:"center",
                          justifyContent:"center", gap:6, transition:"background .15s"}}
                  onMouseEnter={e => { if (!outOfStock) e.currentTarget.style.background="var(--g-800)"; }}
                  onMouseLeave={e => { if (!outOfStock) e.currentTarget.style.background="var(--g-700)"; }}>
            {outOfStock ? (canCountFs ? `📋 ${t("หมด — นับหน้าร้าน")}` : `⚫ ${t("หมดสต๊อก")}`) : `🛒 ${t("สั่งไปขาย")}`}
          </button>
        </div>
      )}
    </div>
    {lightbox && effImg && <ImageLightbox url={effImg} name={p.name} onClose={() => setLightbox(false)}/>}
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────
// STOCK / ALERTS — absolute thresholds, exclude MTO
// ─────────────────────────────────────────────────────────────────────
const STOCK_PAGE = 20;

function StatusBadge({ p, filter }) {
  if (filter === "out")  return React.createElement("span", {className:"chip dang"}, t("หมด!"));
  if (filter === "low") {
    if (p.qty < 12)  return React.createElement("span", {className:"chip dang"}, "🚨 ด่วน (" + p.qty + ")");
    if (p.qty < 24)  return React.createElement("span", {className:"chip warn"}, "⚠️ " + t("ใกล้หมด ({n})", { n: p.qty }));
    return React.createElement("span", {className:"chip warn"}, "เหลือ " + p.qty + "/" + p.threshold);
  }
  if (filter === "drop") return React.createElement("span", {className:"chip", style:{background:"#f5e7f5",color:"#8a3a8a",borderColor:"#e6cde6"}}, "ลด " + p.dropPct.toFixed(0) + "%");
  if (filter === "slow") return React.createElement("span", {className:"chip info"}, p.soldQty === 0 ? "ไม่เคยขาย" : (p.soldQty/p.qty*100).toFixed(1) + "%");
  if (filter === "over") return React.createElement("span", {className:"chip info"}, (p.monthsLeft > 99 ? ">99" : p.monthsLeft.toFixed(1)) + " เดือน");
  return null;
}

function StockView({ data, role }) {
  const { products, thresholds: dataThresholds } = data;
  // จำนวนเดือนเต็มที่ระบบมีข้อมูลขาย — ใช้เป็นตัวหารตอน fallback (ดู avgMonthly ด้านล่าง)
  // อย่างน้อย 1 กันหารศูนย์ตอนเพิ่งเริ่มใช้ระบบ
  const dataMonthsCount = uM(
    () => Math.max(1, (completeMonths(data.monthLabels || []) || []).length),
    [data.monthLabels]
  );
  const [filter, setFilter] = uS("low");
  const [modalP, setModalP] = uS(null);
  const [orderProduct, setOrderProduct] = uS(null);
  const [page, setPage] = uS(0);
  const [stockSearch, setStockSearch] = uS("");
  // Editable thresholds (persisted in memory)
  const [defaultThr, setDefaultThr] = uS(dataThresholds?.default || 36);
  const [overrides, setOverrides] = uS(dataThresholds?.overrides || { "แจกันแก้ว": 3, "เรซิ่นและอื่นๆ": 3 });
  const [supplierFilter, setSupplierFilter] = uS(null);
  const [activeCat, setActiveCat] = uS("ALL");
  const [coverMonths, setCoverMonths] = uS(dataThresholds?.coverMonths || 2); // เป้าหมาย: สั่งให้พอขายกี่เดือน

  // ── บันทึกเกณฑ์ถาวรลง server (Script Property) — เดิมแก้แล้วหายเมื่อ reload ──
  // auto-save 1.5 วิหลังหยุดแก้ เทียบกับ snapshot ล่าสุดที่บันทึกแล้ว กันยิงซ้ำตอน mount
  const [thrStatus, setThrStatus] = uS("idle"); // idle | saving | saved | error
  const thrSavedSnapRef = React.useRef(JSON.stringify({
    d: dataThresholds?.default || 36,
    o: dataThresholds?.overrides || { "แจกันแก้ว": 3, "เรซิ่นและอื่นๆ": 3 },
    c: dataThresholds?.coverMonths || 2,
  }));
  uE(() => {
    if (typeof SHEET_DEPLOY_URL === 'undefined') return;
    const snap = JSON.stringify({ d: defaultThr, o: overrides, c: coverMonths });
    if (snap === thrSavedSnapRef.current) return;
    const id = setTimeout(() => {
      setThrStatus("saving");
      dmjFetch(SHEET_DEPLOY_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          saveThresholds: true,
          thresholds: { default: defaultThr, overrides: overrides, coverMonths: coverMonths },
          actor: role,
        }),
      })
        .then(r => dmjJson(r))
        .then(res => {
          if (res && res.success) { thrSavedSnapRef.current = snap; setThrStatus("saved"); }
          else setThrStatus("error");
        })
        .catch(() => setThrStatus("error"));
    }, 1500);
    return () => clearTimeout(id);
  }, [defaultThr, overrides, coverMonths, role]);

  const getThr = uC((cat) => overrides[cat] != null ? overrides[cat] : defaultThr, [overrides, defaultThr]);

  const allCats = uM(() => {
    const s = new Set();
    products.forEach(p => p.cat && s.add(p.cat));
    return [...s].sort();
  }, [products]);

  // Exclude MTO + ไม่มีรหัสสินค้า + empty cat
  const checkable = uM(() => products.filter(p =>
    !p.isMTO &&
    p.cat &&
    p.cat !== "ไม่มีรหัสสินค้า" &&
    p.cat !== "Made to Order จัดแบบพิเศษ"
  ), [products]);

  const enriched = uM(() => checkable.map(p => {
    const currentQty = (p.qtyStore > 0 || p.qtyWH > 0) ? (p.qtyStore || 0) + (p.qtyWH || 0) : (p.qty || 0);
    // เน้นความเร็วล่าสุด: ถ้ามี monthly ใช้เฉลี่ย 3 เดือนหลัง (ไวต่อเทรนด์)
    // ตัดเดือนปัจจุบันที่ยังไม่จบออกก่อน ไม่งั้น "ควรสั่ง" ต่ำกว่าจริง ~33%
    const complete = completeMonths(p.monthly || []);
    let avgMonthly;
    if (complete.length >= 3) {
      const last3 = complete.slice(-3);
      avgMonthly = last3.reduce((s,x) => s + (x.qty||0), 0) / 3;
    } else if (complete.length > 0) {
      // มีข้อมูลไม่ถึง 3 เดือน — หารด้วยจำนวนเดือนที่มีจริง
      avgMonthly = complete.reduce((s,x) => s + (x.qty||0), 0) / complete.length;
    } else {
      // ไม่มีข้อมูลรายเดือนเลย — เฉลี่ยยอดสะสมด้วยจำนวนเดือนที่ระบบมีข้อมูลจริง
      // (เดิม hard-code หาร 5 มาตั้งแต่ตอนข้อมูลยังมีแค่ 5 เดือน · ตอนนี้ยาวกว่านั้นมาก
      //  ยิ่งข้อมูลยาวขึ้น ตัวหารที่ค้างไว้ 5 ยิ่งทำให้ "ควรสั่ง" สูงเกินจริงเรื่อย ๆ)
      avgMonthly = (p.soldQty || 0) / dataMonthsCount;
    }
    const monthsLeft = avgMonthly > 0 ? currentQty / avgMonthly : null;
    const dailyVel   = avgMonthly / 30;
    const daysLeft   = dailyVel > 0 ? currentQty / dailyVel : null;
    const stockoutAt = daysLeft != null ? new Date(Date.now() + daysLeft * 86400000) : null;
    // ควรสั่งเท่าไร = (เป้าหมายพอขาย coverMonths เดือน) − ของที่มี
    const suggestedQty = avgMonthly > 0 ? Math.max(0, Math.ceil(avgMonthly * coverMonths - currentQty)) : 0;
    const threshold = getThr(p.cat);
    return { ...p, qty: currentQty, avgMonthly, monthsLeft, dailyVel, daysLeft, stockoutAt, suggestedQty, threshold };
  }), [checkable, getThr, coverMonths, dataMonthsCount]);

  const nearOut = uM(() => enriched
    .filter(p => p.qty > 0 && p.qty <= p.threshold)
    .sort((a,b) => (a.qty - b.qty) || compareSku(a, b)),
    [enriched]);

  const outOfStock = uM(() => enriched
    .filter(p => p.qty === 0 && p.soldQty > 0)
    .sort((a,b) => (b.soldRev - a.soldRev) || compareSku(a, b)),
    [enriched]);

  const slowMovers = uM(() => enriched
    .filter(p => p.qty >= 20 && (p.soldQty === 0 || (p.soldQty/p.qty) < 0.1))
    .sort((a,b) => (b.qty * b.price) - (a.qty * a.price)),
    [enriched]);

  const overstocked = uM(() => enriched
    .filter(p => p.qty > 50 && p.avgMonthly > 0 && p.monthsLeft > 12)
    .sort((a,b) => b.monthsLeft - a.monthsLeft),
    [enriched]);

  // Sales decline detection: was selling well early, dropped off late
  // ตัดเดือนปัจจุบันออกก่อนแบ่งครึ่ง — ไม่งั้นเดือนที่เพิ่งเริ่ม (ยอดเกือบ 0) ไปถ่วงครึ่งหลัง
  // ทำให้ธง "ยอดขายตก > 60%" ขึ้นปลอมกับสินค้าปกติทุกต้นเดือน
  const declining = uM(() => enriched
    .map(p => {
      const m = completeMonths(p.monthly || []);
      if (m.length < 4) return null;
      const half = Math.floor(m.length / 2);
      const early = m.slice(0, half);
      const late  = m.slice(half);
      const earlyAvg = early.reduce((s,x) => s + (x.qty||0), 0) / early.length;
      const lateAvg  = late.reduce((s,x) => s + (x.qty||0), 0) / late.length;
      if (earlyAvg < 2) return null;                  // too small to matter
      if (lateAvg >= earlyAvg * 0.4) return null;     // not a real drop
      if (p.qty <= 0) return null;                    // already out of stock — different problem
      const dropPct = earlyAvg > 0 ? (1 - lateAvg/earlyAvg) * 100 : 0;
      return { ...p, earlyAvg, lateAvg, dropPct };
    })
    .filter(Boolean)
    .sort((a,b) => b.dropPct - a.dropPct)
    .slice(0, 80),
    [enriched]);

  const allSuppliers = uM(() => {
    const s = new Set();
    checkable.forEach(p => { const v = p.lastSupplier || p.vendor; if (v) s.add(v); });
    return [...s].sort();
  }, [checkable]);

  const lists = { low: nearOut, out: outOfStock, slow: slowMovers, over: overstocked, drop: declining };
  const rawList = lists[filter] || [];

  const list = uM(() => {
    let result = rawList;
    if (activeCat !== "ALL") result = result.filter(p => p.cat === activeCat);
    if (supplierFilter) result = result.filter(p => (p.lastSupplier || p.vendor) === supplierFilter);
    if (!stockSearch) return result;
    const tokens = stockSearch.toLowerCase().split(/\s+/);
    return result.filter(p => {
      const hay = ((p.sku||"") + " " + (p.name||"") + " " + (p.cat||"")).toLowerCase();
      return tokens.every(t => hay.includes(t));
    });
  }, [rawList, stockSearch, supplierFilter, activeCat]);

  const totalPages = Math.ceil(list.length / STOCK_PAGE);
  const paginated  = list.slice(page * STOCK_PAGE, (page + 1) * STOCK_PAGE);

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="page-title">สต๊อก & แจ้งเตือน</div>
          <div className="page-sub">
            สั่งซื้อสินค้าก่อนหมด · ไม่นับ MTO (งานจัดพิเศษ)
          </div>
        </div>
      </div>

      <div className="row row-5" style={{marginBottom: 20}}>
        <div style={{cursor:"pointer"}} onClick={() => { setFilter("low"); setPage(0); setStockSearch(""); setSupplierFilter(null); setActiveCat("ALL"); }}>
          <KPI label={`⚠️ ${t("ใกล้หมด — สั่งด่วน")}`} accent="#c2570a" icon={I.warning}
               value={fmtN(nearOut.length)} sub={`≤ ${defaultThr} ชิ้น (ปรับได้)`}/>
        </div>
        <div style={{cursor:"pointer"}} onClick={() => { setFilter("out"); setPage(0); setStockSearch(""); setSupplierFilter(null); setActiveCat("ALL"); }}>
          <KPI label={`🚫 ${t("หมดสต๊อกแล้ว")}`} accent="#b8341c" icon={I.alert}
               value={fmtN(outOfStock.length)} sub={t("แต่ยังมียอดขาย")}/>
        </div>
        <div style={{cursor:"pointer"}} onClick={() => { setFilter("drop"); setPage(0); setStockSearch(""); setSupplierFilter(null); setActiveCat("ALL"); }}>
          <KPI label={`📉 ${t("ยอดขายตก")}`} accent="#8a3a8a" icon={I.alert}
               value={fmtN(declining.length)} sub={t("ขายลดลง > 60%")}/>
        </div>
        <div style={{cursor:"pointer"}} onClick={() => { setFilter("slow"); setPage(0); setStockSearch(""); setSupplierFilter(null); setActiveCat("ALL"); }}>
          <KPI label={`🐌 ${t("สินค้าจมนาน")}`} accent="#a07417" icon={I.package}
               value={fmtN(slowMovers.length)} sub={t("ขาย < 10% ของสต๊อก")}/>
        </div>
        <div style={{cursor:"pointer"}} onClick={() => { setFilter("over"); setPage(0); setStockSearch(""); setSupplierFilter(null); setActiveCat("ALL"); }}>
          <KPI label={`📈 ${t("สต๊อกเกินจำเป็น")}`} accent="#1f6f8b" icon={I.layers}
               value={fmtN(overstocked.length)} sub={t("พอขาย > 12 เดือน")}/>
        </div>
      </div>

      {/* Threshold editor */}
      <Card title={`⚙️ ${t("เกณฑ์แจ้งเตือน")}`} sub={t("เมื่อสต๊อกเหลือถึงจำนวนนี้ ระบบจะแจ้งให้สั่งเพิ่ม — แก้แล้วบันทึกให้อัตโนมัติ")}
            style={{marginBottom:16}}>
        {thrStatus !== "idle" && (
          <div style={{
            fontSize:12, fontWeight:700, marginBottom:10, display:"flex", alignItems:"center", gap:6,
            color: thrStatus==="saved" ? "var(--g-600)" : thrStatus==="error" ? "var(--dang)" : "var(--muted)",
          }}>
            {thrStatus==="saving" && <><span className="spin" style={{width:12,height:12,borderWidth:2}}/> {t("กำลังบันทึกเกณฑ์…")}</>}
            {thrStatus==="saved"  && `✅ ${t("บันทึกเกณฑ์แล้ว — ทุกเครื่องเห็นค่าใหม่หลัง Sync")}`}
            {thrStatus==="error"  && `⚠️ ${t("บันทึกเกณฑ์ไม่สำเร็จ — เช็คอินเทอร์เน็ตแล้วลองแก้ตัวเลขอีกครั้ง")}`}
          </div>
        )}
        <div style={{display:"flex",gap:18,alignItems:"center",flexWrap:"wrap"}}>
          <div style={{display:"flex",alignItems:"center",gap:10}}>
            <span style={{fontSize:12.5,fontWeight:600}}>เกณฑ์ทั่วไป</span>
            <input type="number" value={defaultThr} min="1" max="500"
                   onChange={e=>setDefaultThr(parseInt(e.target.value)||36)}
                   style={{
                     width:80, padding:"7px 10px", borderRadius:8,
                     border:"1.5px solid var(--g-300)", background:"var(--g-50)",
                     fontSize:14, fontWeight:700, color:"var(--g-700)",
                     fontFamily:"inherit", textAlign:"center"
                   }}/>
            <span style={{fontSize:12,color:"var(--muted)"}}>ชิ้น</span>
          </div>

          <div style={{height:24, width:1, background:"var(--bdr)"}}/>

          <div style={{display:"flex",alignItems:"center",gap:10}}>
            <span style={{fontSize:12.5,fontWeight:600}}>สั่งให้พอขาย</span>
            <input type="number" value={coverMonths} min="1" max="12" step="1"
                   onChange={e=>setCoverMonths(Math.max(1, parseInt(e.target.value)||2))}
                   style={{
                     width:64, padding:"7px 10px", borderRadius:8,
                     border:"1.5px solid #1f6f8b", background:"#f0f9ff",
                     fontSize:14, fontWeight:700, color:"#1f6f8b",
                     fontFamily:"inherit", textAlign:"center"
                   }}/>
            <span style={{fontSize:12,color:"var(--muted)"}}>เดือน → คำนวณ "ควรสั่งกี่ชิ้น"</span>
          </div>

          <div style={{height:24, width:1, background:"var(--bdr)"}}/>

          <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
            <span style={{fontSize:12.5,fontWeight:600}}>ยกเว้น:</span>
            {Object.entries(overrides).map(([cat, val]) => (
              <div key={cat} style={{
                display:"flex",alignItems:"center",gap:6,
                padding:"5px 10px",borderRadius:8,background:"#fafcf7",
                border:"1px solid var(--bdr)"
              }}>
                <span style={{fontSize:12,fontWeight:600,color:catColor(cat, allCats)}}>{cat}</span>
                <input type="number" value={val} min="1" max="500"
                       onChange={e=>setOverrides({...overrides, [cat]: parseInt(e.target.value)||1})}
                       style={{
                         width:50, padding:"3px 6px", borderRadius:5,
                         border:"1px solid var(--bdr)", fontSize:12, fontWeight:700,
                         fontFamily:"inherit", textAlign:"center"
                       }}/>
                <span style={{fontSize:11,color:"var(--muted)"}}>ชิ้น</span>
              </div>
            ))}
          </div>
        </div>
        <div style={{fontSize:11,color:"var(--muted)",marginTop:10,paddingTop:10,borderTop:"1px dashed var(--bdr)"}}>
          💡 แจกันแก้วและเรซิ่นเป็นสินค้าชิ้นใหญ่/ราคาสูง — ตั้งเกณฑ์ต่ำกว่าหมวดอื่น
        </div>
      </Card>

      {/* Filter tabs */}
      <div className="filter-bar" style={{marginBottom:8}}>
        <span className="filter-bar-label">ดูตาม</span>
        <div className="filter-chips">
          {[
            {id:"low",  label:`⚠️ ${t("ใกล้หมด")}`,  count:nearOut.length,    color:"#c2570a"},
            {id:"out",  label:`🚫 ${t("หมดสต๊อก")}`, count:outOfStock.length,  color:"#b8341c"},
            {id:"drop", label:`📉 ${t("ยอดขายตก")}`, count:declining.length,   color:"#8a3a8a"},
            {id:"slow", label:`📦 ${t("จมนาน")}`,    count:slowMovers.length,  color:"#a07417"},
            {id:"over", label:`🗂️ ${t("สต๊อกเกิน")}`,count:overstocked.length, color:"#1f6f8b"},
          ].map(t => (
            <button key={t.id} className={`fchip${filter===t.id?' active':''}`}
                    style={filter===t.id?{background:t.color,borderColor:t.color,color:"#fff",boxShadow:`0 2px 6px ${t.color}55`}:{}}
                    onClick={() => { setFilter(t.id); setPage(0); setStockSearch(""); setSupplierFilter(null); setActiveCat("ALL"); }}>
              {t.label} <span style={{opacity:.8}}>({t.count})</span>
            </button>
          ))}
        </div>
      </div>

      {/* Category chips */}
      {allCats.length > 1 && (
        <div style={{display:"flex",gap:6,flexWrap:"wrap",padding:"8px 0 4px"}}>
          {["ALL", ...allCats].map(function(c) {
            return (
              <button key={c} onClick={function(){ setActiveCat(c); setPage(0); }}
                style={{padding:"4px 10px",borderRadius:999,fontSize:12,border:"1.5px solid",
                        borderColor: activeCat===c?"#2563eb":"#e5e7eb",
                        background: activeCat===c?"#eff6ff":"#fff",
                        color: activeCat===c?"#2563eb":"#374151",
                        cursor:"pointer",fontFamily:"inherit"}}>
                {c === "ALL" ? "ทั้งหมด" : c}
              </button>
            );
          })}
        </div>
      )}

      {/* Supplier filter */}
      {allSuppliers.length > 0 && (
        <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:12,flexWrap:"wrap"}}>
          <span className="filter-bar-label">🏪 ร้านที่ซื้อ</span>
          <div style={{position:"relative",display:"flex",alignItems:"center",gap:6}}>
            <input list="supplier-list"
                   value={supplierFilter||""}
                   onChange={e => {
                     const v = e.target.value;
                     setSupplierFilter(allSuppliers.includes(v) ? v : null);
                     setPage(0);
                   }}
                   placeholder={t("ค้นหาหรือเลือกร้าน...")}
                   style={{
                     padding:"7px 12px", borderRadius:9, fontSize:13,
                     border: supplierFilter ? "1.5px solid var(--g-600)" : "1px solid var(--bdr)",
                     background: supplierFilter ? "var(--g-50)" : "var(--paper)",
                     fontFamily:"inherit", minWidth:220, width:220,
                   }}/>
            <datalist id="supplier-list">
              {allSuppliers.map(s => {
                const cnt = rawList.filter(p => (p.lastSupplier||p.vendor)===s).length;
                return <option key={s} value={s}>{s} ({cnt} รายการ)</option>;
              })}
            </datalist>
            {supplierFilter && (
              <button className="fchip" onClick={() => { setSupplierFilter(null); setPage(0); }}
                      style={{color:"var(--dang)",borderColor:"var(--dang)"}}>✕</button>
            )}
          </div>
          {supplierFilter && (
            <span style={{fontSize:12,color:"var(--muted)"}}>
              {list.length} รายการจาก {rawList.length}
            </span>
          )}
        </div>
      )}

      {/* Search + result count */}
      <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:10,flexWrap:"wrap"}}>
        <div style={{display:"flex",gap:8,flex:"1 1 240px",minWidth:200,alignItems:"center"}}>
          <div style={{position:"relative",flex:1}}>
            <input value={stockSearch} onChange={e=>{setStockSearch(e.target.value);setPage(0);}}
                   placeholder={t("ค้นหา SKU / ชื่อ / หมวด...")}
                   style={{width:"100%",padding:"7px 12px 7px 32px",borderRadius:9,
                           border:"1px solid var(--bdr)",fontSize:12.5,fontFamily:"inherit",
                           background:"#fafcf7",boxSizing:"border-box"}}/>
            <span style={{position:"absolute",left:10,top:8,color:"var(--light)"}}>
              <Icon d={["M11 19 A8 8 0 1 0 11 3 a8 8 0 0 0 0 16 Z","M21 21 L16.65 16.65"]} size={14}/>
            </span>
          </div>
          <ScanButton onScan={sku => { setStockSearch(sku); setPage(0); }}/>
        </div>
        <span style={{fontSize:12,color:"var(--muted)",whiteSpace:"nowrap"}}>
          แสดง {page*STOCK_PAGE+1}–{Math.min((page+1)*STOCK_PAGE, list.length)} จาก {list.length} รายการ
        </span>
      </div>

      {/* สรุปคำสั่งซื้อรวม — เฉพาะ ใกล้หมด/หมดสต๊อก */}
      {(filter === "low" || filter === "out") && (() => {
        const toOrder = list.filter(p => p.suggestedQty > 0);
        const totalQty = toOrder.reduce((s,p) => s + p.suggestedQty, 0);
        if (toOrder.length === 0) return null;
        return (
          <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",
                       background:"#f0f9ff",border:"1px solid #bae6fd",borderRadius:10,
                       padding:"10px 14px",marginBottom:12}}>
            <span style={{fontSize:18}}>📦</span>
            <span style={{fontSize:13,fontWeight:700,color:"#1f6f8b"}}>
              รวมที่ควรสั่ง: {fmtN(toOrder.length)} รายการ · ~{fmtN(totalQty)} ชิ้น
            </span>
            <span style={{fontSize:11.5,color:"#6b7280"}}>
              (เป้าหมายพอขาย {coverMonths} เดือน · อิงยอดขายเฉลี่ย 3 เดือนหลัง)
            </span>
          </div>
        );
      })()}

      <div style={{display:"grid",gridTemplateColumns:"1fr",gap:8}}>
        {paginated.map(function(p) {
          const ratio = p.qty / (p.threshold || 1);
          const lvlColor = p.qty === 0 ? "var(--dang)" :
                           ratio <= 0.33 ? "var(--dang)" :
                           ratio <= 0.66 ? "var(--warn)" : "var(--gold)";
          return (
            <div key={p.sku} onClick={function(){setModalP(p);}}
              style={{background:"#fff",borderRadius:12,padding:"12px",
                      border:"1px solid #f3f4f6",display:"flex",gap:10,
                      alignItems:"flex-start",cursor:"pointer",overflow:"hidden"}}>
              {/* รูป */}
              {p.imageUrl ? (
                <img src={p.imageUrl} loading="lazy"
                  style={{width:48,height:48,objectFit:"cover",borderRadius:8,flexShrink:0}}
                  onError={function(e){e.target.style.display="none";}}/>
              ) : (
                <div style={{width:48,height:48,borderRadius:8,flexShrink:0,
                             background: p.color ? p.color.hex+"33" : "var(--g-50)",
                             border: p.color ? "2px solid "+p.color.hex : "1px solid var(--bdr)",
                             display:"flex",alignItems:"center",justifyContent:"center"}}>
                  {!p.color && React.cloneElement(I.leaf, {size:18, stroke:1.5})}
                </div>
              )}
              {/* Content */}
              <div style={{flex:1,minWidth:0}}>
                {/* Row 1: SKU + ชื่อ + status badge */}
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:4,marginBottom:2}}>
                  <div style={{minWidth:0,flex:1}}>
                    <span style={{fontSize:11,color:"#9ca3af"}}>{p.sku}</span>
                    <div style={{fontSize:14,fontWeight:600,lineHeight:1.3,overflow:"hidden",
                                 textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.name}</div>
                  </div>
                  <StatusBadge p={p} filter={filter} />
                </div>
                {/* Row 2: หมวด · ร้านที่ซื้อ */}
                <div style={{fontSize:12,color:"#6b7280",marginBottom:6,display:"flex",alignItems:"center",gap:4}}>
                  <span style={{width:7,height:7,borderRadius:"50%",background:catColor(p.cat, allCats),flexShrink:0,display:"inline-block"}}/>
                  <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                    {p.cat}{(p.lastSupplier || p.vendor) ? " · " + (p.lastSupplier || p.vendor) : ""}
                  </span>
                </div>
                {/* Row 3: จำนวนสต๊อก + avg */}
                <div style={{display:"flex",gap:10,fontSize:13,alignItems:"center",flexWrap:"wrap"}}>
                  <span style={{fontWeight:700,color:lvlColor}}>
                    {fmtN(p.qty)} ชิ้น
                  </span>
                  {(p.qtyStore > 0 || p.qtyWH > 0) && (
                    <span style={{fontSize:11,color:"var(--muted)"}}>
                      🏪{fmtN(p.qtyStore||0)} 🏭{fmtN(p.qtyWH||0)}
                    </span>
                  )}
                  <span style={{color:"#6b7280",marginLeft:"auto",fontSize:12,whiteSpace:"nowrap"}}>
                    {p.avgMonthly > 0 ? fmtN(p.avgMonthly) + " /เดือน" : "—"}
                  </span>
                </div>
                {/* Row 4: revenue (owner only) */}
                {role === "owner" && p.soldRev > 0 && (
                  <div style={{fontSize:12,color:"#059669",marginTop:4}}>{fmtB(p.soldRev)}</div>
                )}
                {/* Row 5: คำแนะนำสั่งซื้อ (เฉพาะ ใกล้หมด/หมดสต๊อก) */}
                {(filter === "low" || filter === "out") && p.avgMonthly > 0 && (
                  <div style={{marginTop:6,display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
                    {p.suggestedQty > 0 && (
                      <button onClick={function(e){ e.stopPropagation(); setOrderProduct(p); }}
                        style={{fontSize:12,fontWeight:700,color:"#fff",background:"#1f6f8b",
                                padding:"3px 9px",borderRadius:7,whiteSpace:"nowrap",
                                border:"none",cursor:"pointer",fontFamily:"inherit"}}>
                        📦 ควรสั่ง ~{fmtN(p.suggestedQty)} ชิ้น
                      </button>
                    )}
                    {p.stockoutAt && (
                      <span style={{fontSize:11.5,fontWeight:600,
                                    color: p.daysLeft <= 14 ? "#b8341c" : p.daysLeft <= 30 ? "#c2570a" : "#6b7280",
                                    whiteSpace:"nowrap"}}>
                        {p.qty === 0 ? t("หมดแล้ว") :
                          `จะหมด ~${p.stockoutAt.getDate()}/${p.stockoutAt.getMonth()+1} (อีก ${fmtN(Math.round(p.daysLeft))} วัน)`}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {list.length === 0 && <Empty icon={I.check} title={t("ยอดเยี่ยม!")} sub={t("ไม่มีรายการในกลุ่มนี้")}/>}

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:8,marginTop:14}}>
          <button className="btn" disabled={page===0} onClick={()=>setPage(p=>p-1)}
                  style={{padding:"6px 14px",fontSize:12}}>
            ← ก่อนหน้า
          </button>
          {Array.from({length:totalPages},(_,i)=>i).map(i => (
            <button key={i} onClick={()=>setPage(i)}
                    style={{
                      width:32, height:32, borderRadius:8, border:"1px solid var(--bdr)",
                      background: page===i ? "var(--g-600)" : "var(--paper)",
                      color: page===i ? "#fff" : "var(--text)",
                      fontFamily:"inherit", fontWeight:600, fontSize:12, cursor:"pointer",
                    }}>
              {i+1}
            </button>
          ))}
          <button className="btn" disabled={page>=totalPages-1} onClick={()=>setPage(p=>p+1)}
                  style={{padding:"6px 14px",fontSize:12}}>
            ถัดไป →
          </button>
        </div>
      )}

      {modalP && <ProductModal p={modalP} onClose={() => setModalP(null)} allCats={allCats}/>}
      {orderProduct && <OrderModal product={orderProduct} onClose={() => setOrderProduct(null)}
                                    role={role}
                                    defaultQty={orderProduct.suggestedQty}/>}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// TRENDS — สินค้าเสี่ยงหาย / ใหม่น่าจับตา / มาแรง / ไม่ขายเลย
// ─────────────────────────────────────────────────────────────────────
function TrendsView({ data }) {
  const { products } = data;
  // จำนวนเดือนเต็มที่มีข้อมูล — ใช้เขียนคำอธิบายให้ตรงความจริง
  // (เดิมเขียนตายตัวว่า "ตลอด 5 เดือน" ตั้งแต่ตอนข้อมูลยังมีแค่ 5 เดือน ตอนนี้ยาวกว่านั้นมาก)
  const nMonths = uM(
    () => (completeMonths(data.monthLabels || []) || []).length,
    [data.monthLabels]
  );
  const [section, setSection] = uS("rising");
  const [modalP, setModalP] = uS(null);
  const [trendPage, setTrendPage] = uS(0);
  const PAGE = 30;

  const allCats = uM(() => {
    const s = new Set();
    products.forEach(p => p.cat && s.add(p.cat));
    return [...s].sort();
  }, [products]);

  const enriched = uM(() => products.filter(p => !p.isMTO && p.cat && p.cat !== "ไม่มีรหัสสินค้า"
                                                  && p.cat !== "Made to Order จัดแบบพิเศษ").map(p => {
    // ตัดเดือนปัจจุบันออกก่อนแบ่งครึ่ง — ไม่งั้นครึ่งหลังถูกเดือนที่เพิ่งเริ่มถ่วง
    // ทำให้ "มาแรง" หายและ "เสี่ยงหาย" ขึ้นปลอมทุกต้นเดือน
    const m = completeMonths(p.monthly || []);
    let earlyAvg = 0, lateAvg = 0, soldMonths = 0;
    if (m.length >= 2) {
      const half = Math.floor(m.length / 2);
      earlyAvg = m.slice(0, half).reduce((s,x) => s + (x.qty||0), 0) / Math.max(half, 1);
      lateAvg  = m.slice(half).reduce((s,x) => s + (x.qty||0), 0) / Math.max(m.length - half, 1);
      soldMonths = m.filter(x => x.qty > 0).length;
    }
    // Prefer ISO (set by transaction-file upload), fall back to DD/MM/YYYY string from Sheet
    let daysAgoStockIn = null;
    if (p.lastStockInISO) {
      daysAgoStockIn = (Date.now() - new Date(p.lastStockInISO).getTime()) / 86400000;
    } else if (p.lastStockInDate) {
      const pts = String(p.lastStockInDate).split('/');
      if (pts.length === 3) {
        const d = new Date(parseInt(pts[2]), parseInt(pts[1]) - 1, parseInt(pts[0]));
        if (!isNaN(d.getTime())) daysAgoStockIn = (Date.now() - d.getTime()) / 86400000;
      }
    }
    return { ...p, earlyAvg, lateAvg, soldMonths, daysAgoStockIn };
  }), [products]);

  // 🔥 มาแรง — late > early × 1.4, has stock, sold this period
  const rising = uM(() => enriched
    .filter(p => p.earlyAvg >= 1 && p.lateAvg >= p.earlyAvg * 1.4 && stockQty(p) > 0)
    .map(p => ({...p, growthPct: p.earlyAvg > 0 ? ((p.lateAvg/p.earlyAvg - 1) * 100) : 0}))
    .sort((a,b) => b.growthPct - a.growthPct),
    [enriched]);

  // 🆕 สินค้าใหม่น่าจับตา — เข้าสต๊อกใน 60 วัน หรือขายได้แค่ 1-2 เดือน
  const newArrivals = uM(() => enriched
    .filter(p => {
      if (stockQty(p) <= 0) return false;
      // มีวันที่เข้าสต๊อก (ISO หรือ DD/MM/YYYY) และเข้าใน 60 วัน
      if (p.daysAgoStockIn != null && p.daysAgoStockIn <= 60) return true;
      // ไม่มีวันที่เข้าเลย — ใช้ยอดขายเป็น proxy (≤ 2 เดือน = น่าจะใหม่)
      if (p.daysAgoStockIn == null && p.soldMonths <= 2 && p.soldQty > 0) return true;
      return false;
    })
    .map(p => ({
      ...p,
      growthPct: p.earlyAvg > 0 ? ((p.lateAvg / p.earlyAvg - 1) * 100) : 0,
    }))
    .sort((a, b) => {
      // เรียงตาม: เข้าใหม่สุดก่อน ถ้าไม่มีวันเข้า เรียงตามยอดขาย
      if (a.daysAgoStockIn != null && b.daysAgoStockIn != null) return a.daysAgoStockIn - b.daysAgoStockIn;
      if (a.daysAgoStockIn != null) return -1;
      if (b.daysAgoStockIn != null) return 1;
      return b.soldQty - a.soldQty;
    }),
    [enriched]);

  // 🆘 สินค้าเสี่ยงหายจากตลาด — เคยขายได้ แต่ครึ่งหลังหยุดขายเลย
  // (soldQty===0 → "ไม่ขายเลย" เท่านั้น ไม่ overlap ที่นี่)
  const fading = uM(() => enriched
    .filter(p => {
      if (stockQty(p) <= 0) return false;
      if (p.soldQty === 0) return false;   // ← ไปอยู่ "ไม่ขายเลย" แทน
      // เดือนปัจจุบันยังไม่จบ ถ้านับรวมจะทำให้ "ครึ่งหลังไม่ขายเลย" เป็นจริงง่ายเกินไป
      const m = completeMonths(p.monthly || []);
      if (m.length < 4) return false;
      const half = Math.floor(m.length / 2);
      const earlySold = m.slice(0, half).reduce((s,x) => s + (x.qty||0), 0);
      const lateSold  = m.slice(half).reduce((s,x) => s + (x.qty||0), 0);
      // เคยขายในช่วงแรกอย่างน้อย 2 ชิ้น แต่ช่วงหลังไม่ขายเลย
      return earlySold >= 2 && lateSold === 0;
    })
    .sort((a,b) => (stockQty(b) * b.price) - (stockQty(a) * a.price)),
    [enriched]);

  // 💀 ไม่ขายเลย — soldQty = 0, has stock
  const zeroSales = uM(() => enriched
    .filter(p => p.soldQty === 0 && stockQty(p) > 0)
    .sort((a,b) => (stockQty(b) * b.price) - (stockQty(a) * a.price)),
    [enriched]);

  const sections = {
    rising:  { list: rising,       label: "🔥 มาแรง",          color: "#c2570a", desc: "ยอดขายครึ่งหลังเพิ่ม > 40% จากครึ่งแรก" },
    new:     { list: newArrivals,  label: "🆕 สินค้าใหม่น่าจับตา", color: "#705d96", desc: "เข้าสต๊อกใน 60 วัน + เริ่มมียอด" },
    fading:  { list: fading,       label: "🆘 เสี่ยงหายจากตลาด",  color: "#b8341c", desc: "เคยขาย แต่ครึ่งหลังขายไม่ได้เลย" },
    zero:    { list: zeroSales,    label: "💀 ไม่ขายเลย",       color: "#5b6b5e", desc: nMonths > 0 ? `มีของในสต๊อก แต่ขายไม่ได้เลยตลอด ${nMonths} เดือนที่มีข้อมูล` : "มีของในสต๊อก แต่ยังไม่เคยขายได้" },
  };
  const cur = sections[section];
  const totalPages = Math.ceil(cur.list.length / PAGE);
  const paged = cur.list.slice(trendPage * PAGE, (trendPage + 1) * PAGE);

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="page-title">เทรนด์สินค้า</div>
          <div className="page-sub">วิเคราะห์จากยอดขายและรายการซื้อเข้า — กดที่สินค้าเพื่อดูรายละเอียด</div>
        </div>
      </div>

      <div className="row row-4" style={{marginBottom:20}}>
        <KPI label="🔥 มาแรง" accent="#c2570a" icon={I.flame}
             value={fmtN(rising.length)} sub="ยอดขายกำลังเพิ่ม"/>
        <KPI label="🆕 ใหม่น่าจับตา" accent="#705d96" icon={I.package}
             value={fmtN(newArrivals.length)} sub="เข้าสต๊อก ≤ 60 วัน"/>
        <KPI label="🆘 เสี่ยงหาย" accent="#b8341c" icon={I.warning}
             value={fmtN(fading.length)} sub="หยุดขายในครึ่งหลัง"/>
        <KPI label="💀 ไม่ขายเลย" accent="#5b6b5e" icon={I.package}
             value={fmtN(zeroSales.length)} sub="0 ยอดขาย · มีของ"/>
      </div>

      {/* Section selector */}
      <div className="filter-bar" style={{marginBottom:14}}>
        <div className="filter-chips">
          {Object.entries(sections).map(([key, s]) => (
            <button key={key} className={`fchip${section===key?' active':''}`}
                    style={section===key?{background:s.color+"18",borderColor:s.color,color:s.color}:{}}
                    onClick={() => { setSection(key); setTrendPage(0); }}>
              {s.label} <span style={{opacity:.7}}>({s.list.length})</span>
            </button>
          ))}
        </div>
      </div>

      <div style={{fontSize:12, color:"var(--muted)", marginBottom:10}}>
        <b style={{color:cur.color}}>{cur.label}</b> — {cur.desc} ·
        แสดง {trendPage*PAGE+1}–{Math.min((trendPage+1)*PAGE, cur.list.length)} จาก {cur.list.length}
      </div>

      {cur.list.length === 0 ? (
        <Empty icon={I.check} title="ไม่มีรายการ" sub="ยังไม่พบสินค้าในกลุ่มนี้"/>
      ) : (
        <div className="row trends-grid" style={{gridTemplateColumns:"repeat(auto-fill, minmax(220px, 1fr))"}}>
          {paged.map(p => (
            <div key={p.sku} onClick={() => setModalP(p)}
                 className="card hover" style={{padding:0, overflow:"hidden", cursor:"pointer"}}>
              <div style={{position:"relative", padding:10, background:"linear-gradient(180deg, var(--g-50), #fff)"}}>
                {p.imageUrl ? (
                  <div style={{
                    width:"100%", aspectRatio:"1/1", borderRadius:10,
                    backgroundImage:`url("${p.imageUrl}")`,
                    backgroundSize:"contain", backgroundPosition:"center",
                    backgroundRepeat:"no-repeat", backgroundColor:"#fff",
                    border:"1px solid var(--bdr)",
                  }}/>
                ) : (
                  <div className="pimg" style={{
                    background: p.color ? `linear-gradient(135deg, ${p.color.hex}22, ${cur.color}11)` : undefined,
                  }}>
                    {p.color ? (
                      <div style={{width:34,height:34,borderRadius:"50%",background:p.color.hex,
                                   border:"2px solid #fff",boxShadow:"0 2px 8px rgba(0,0,0,.12)"}}/>
                    ) : <div style={{fontSize:22,opacity:.4,color:"var(--g-500)"}}>{I.leaf}</div>}
                  </div>
                )}
                {p.imageUrl && p.color && (
                  <span style={{position:"absolute",bottom:14,right:14,width:14,height:14,
                                borderRadius:"50%",background:p.color.hex,
                                border:"2px solid #fff",boxShadow:"0 1px 4px rgba(0,0,0,.3)"}}/>
                )}
                <span className="chip" style={{
                  position:"absolute", top:6, left:6,
                  background:cur.color+"18", color:cur.color, borderColor:cur.color+"30"
                }}>
                  {section==='rising' && `+${p.growthPct.toFixed(0)}%`}
                  {section==='new'    && (p.daysAgoStockIn != null ? `${Math.floor(p.daysAgoStockIn)}d` : "ใหม่")}
                  {section==='fading' && "หยุดขาย"}
                  {section==='zero'   && "0 ขาย"}
                </span>
              </div>
              <div style={{padding:"8px 12px 12px"}}>
                <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:4}}>
                  <span className="skucode">{p.sku}</span>
                </div>
                <div style={{fontSize:12.5, fontWeight:600, lineHeight:1.35,
                             overflow:"hidden", display:"-webkit-box",
                             WebkitLineClamp:2, WebkitBoxOrient:"vertical",
                             minHeight:34, marginBottom:4}}>{p.name}</div>
                <div style={{display:"flex",alignItems:"center",gap:5,fontSize:10.5,color:"var(--muted)",marginBottom:4}}>
                  <span style={{width:6,height:6,borderRadius:"50%",background:catColor(p.cat, allCats)}}/>
                  {p.cat}
                </div>
                {p.lastStockInDate && (
                  <div style={{fontSize:10,color:"var(--g-700)",fontWeight:600,marginBottom:4}}>
                    📅 เข้าล่าสุด {p.lastStockInDate} · {p.lastSupplier || p.vendor || "—"}
                  </div>
                )}
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-end",
                             paddingTop:6, borderTop:"1px dashed var(--bdr)"}}>
                  <div>
                    <div style={{fontSize:9.5,color:"var(--muted)",fontWeight:600,textTransform:"uppercase"}}>คงเหลือ</div>
                    <div style={{fontSize:13,fontWeight:700}}>{fmtN(stockQty(p))} <span style={{fontSize:9.5,color:"var(--muted)"}}>ชิ้น</span></div>
                  </div>
                  <div style={{textAlign:"right"}}>
                    <div style={{fontSize:9.5,color:"var(--muted)",fontWeight:600,textTransform:"uppercase"}}>ขาย</div>
                    <div style={{fontSize:13,fontWeight:700,color:"var(--g-700)"}}>{fmtN(p.soldQty)}</div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:8,marginTop:14}}>
          <button className="btn" disabled={trendPage===0} onClick={()=>setTrendPage(p=>p-1)}>← ก่อนหน้า</button>
          <span style={{fontSize:12,color:"var(--muted)"}}>หน้า {trendPage+1} / {totalPages}</span>
          <button className="btn" disabled={trendPage>=totalPages-1} onClick={()=>setTrendPage(p=>p+1)}>ถัดไป →</button>
        </div>
      )}

      {modalP && <ProductModal p={modalP} onClose={() => setModalP(null)} allCats={allCats}/>}
    </div>
  );
}

// ────────────── Product detail modal ──────────────
function ProductModal({ p, onClose, allCats }) {
  useBackHandler(onClose); // Android back = ปิด product detail modal
  const hasImg = !!p.imageUrl;
  return (
    <div onClick={onClose} style={{
      position:"fixed", inset:0, zIndex:1000,
      background:"rgba(20,30,20,.55)", backdropFilter:"blur(4px)",
      display:"flex", alignItems:"center", justifyContent:"center", padding:20
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        background:"#fff", borderRadius:16, maxWidth:560, width:"100%",
        maxHeight:"90vh", overflow:"auto", boxShadow:"0 20px 60px rgba(0,0,0,.25)"
      }}>
        <div style={{padding:20, borderBottom:"1px solid var(--bdr)",
                     display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:12}}>
          <div>
            <div style={{fontSize:11, color:"var(--muted)", fontWeight:600, marginBottom:4}}>{p.sku}</div>
            <div style={{fontSize:16, fontWeight:700, lineHeight:1.3}}>{p.name}</div>
          </div>
          <button onClick={onClose} style={{
            border:"1px solid var(--bdr)", background:"#fff", borderRadius:10,
            width:44, height:44, cursor:"pointer", fontSize:22, color:"var(--muted)",
            fontFamily:"inherit"
          }}>×</button>
        </div>

        <div style={{padding:20}}>
          {hasImg ? (
            <div style={{
              width:"100%", aspectRatio:"1/1", borderRadius:12,
              backgroundImage:`url("${p.imageUrl}")`,
              backgroundSize:"contain", backgroundPosition:"center",
              backgroundRepeat:"no-repeat", backgroundColor:"#fafcf7",
              border:"1px solid var(--bdr)", marginBottom:16
            }}/>
          ) : (
            <div style={{
              width:"100%", aspectRatio:"1/1", borderRadius:12,
              background:"var(--g-50)", border:"1px solid var(--bdr)",
              display:"flex", alignItems:"center", justifyContent:"center",
              color:"var(--light)", fontSize:13, marginBottom:16
            }}>ไม่มีรูปภาพ</div>
          )}

          <div style={{display:"grid", gridTemplateColumns:"1fr 1fr", gap:12, fontSize:13}}>
            <div>
              <div style={{fontSize:10, color:"var(--muted)", fontWeight:600, textTransform:"uppercase", letterSpacing:".05em"}}>หมวด</div>
              <div style={{display:"inline-flex",alignItems:"center",gap:6,marginTop:3}}>
                <span style={{width:8,height:8,borderRadius:"50%",background:catColor(p.cat, allCats)}}/>
                {p.cat || "—"}
              </div>
            </div>
            <div>
              <div style={{fontSize:10, color:"var(--muted)", fontWeight:600, textTransform:"uppercase", letterSpacing:".05em"}}>ร้านที่ซื้อ</div>
              <div style={{marginTop:3}}>{p.lastSupplier || p.vendor || "—"}</div>
              {p.lastStockInDate && (
                <div style={{marginTop:3, fontSize:11, color:"var(--g-700)", fontWeight:600}}>
                  📅 เข้าล่าสุด {p.lastStockInDate}
                </div>
              )}
            </div>
            <div>
              <div style={{fontSize:10, color:"var(--muted)", fontWeight:600, textTransform:"uppercase", letterSpacing:".05em"}}>🏪 หน้าร้าน</div>
              <div style={{marginTop:3, fontWeight:700}}>{fmtN(p.qtyStore || 0)} ชิ้น</div>
            </div>
            <div>
              <div style={{fontSize:10, color:"var(--muted)", fontWeight:600, textTransform:"uppercase", letterSpacing:".05em"}}>🏭 คลัง</div>
              <div style={{marginTop:3, fontWeight:700}}>{fmtN(p.qtyWH || 0)} ชิ้น</div>
            </div>
            <div style={{gridColumn:"1 / -1", paddingTop:8, borderTop:"1px dashed var(--bdr)"}}>
              <div style={{fontSize:10, color:"var(--muted)", fontWeight:600, textTransform:"uppercase", letterSpacing:".05em"}}>📊 คงเหลือรวม</div>
              <div style={{marginTop:3, fontSize:20, fontWeight:800, color:"var(--g-700)"}}>
                {fmtN(stockQty(p))}
                {" "}<span style={{fontSize:12, color:"var(--muted)", fontWeight:500}}>ชิ้น</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// UPLOAD — Smart file detection
// ─────────────────────────────────────────────────────────────────────
function UploadView({ onDataLoaded, currentData }) {
  const [files, setFiles] = uS([]);
  const [dragOver, setDragOver] = uS(false);
  const [processing, setProcessing] = uS(false);
  const [done, setDone] = uS(false);
  const [toast, showToast, hideToast] = useToast();

  const detectFileType = (name, headers, titleRow, rawRows) => {
    const n = name.toLowerCase();
    const h = (headers || []).join("|").toLowerCase();
    // Filename takes precedence — Zort exports are consistent
    if (n.includes("daily"))      return { type: "daily",       label: "ยอดขายรายวัน",      color: "#2a9b56" };
    if (n.includes("monthly"))    return { type: "sales",       label: "สรุปยอดขายรายเดือน", color: "#1f7f44" };
    if (n.includes("transfer"))   return { type: "transfer",    label: "รายการโอนสินค้า",    color: "#1f6f8b" };
    if (n.includes("product"))    return { type: "product",     label: "ข้อมูลสินค้า (สต๊อก)", color: "#a07417" };
    if (n.includes("transaction"))return { type: "transaction", label: "รายการซื้อเข้า",     color: "#c2570a" };
    // Content-based fallback — inspect title row column headers
    // For sales files, the *column-position* date headers (at cols 4,6,8...) tell us daily vs monthly
    if (titleRow) {
      const dateCols = [];
      for (let c = 0; c < titleRow.length; c++) {
        const v = String(titleRow[c] || "").trim();
        if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(v)) dateCols.push({col:c, type:"daily"});
        else if (/^\d{1,2}\/\d{4}$/.test(v))     dateCols.push({col:c, type:"monthly"});
      }
      if (dateCols.length > 0) {
        const isDaily = dateCols.every(d => d.type === "daily");
        return isDaily
          ? { type: "daily", label: "ยอดขายรายวัน", color: "#2a9b56" }
          : { type: "sales", label: "สรุปยอดขายรายเดือน", color: "#1f7f44" };
      }
    }
    if (h.includes("จาก") && h.includes("ไป"))
      return { type: "transfer", label: "รายการโอนสินค้า", color: "#1f6f8b" };
    if (h.includes("ราคาขาย") && h.includes("ราคาซื้อ"))
      return { type: "product", label: "ข้อมูลสินค้า (สต๊อก)", color: "#a07417" };
    if (h.includes("ผู้ติดต่อ"))
      return { type: "transaction", label: "รายการซื้อเข้า", color: "#c2570a" };
    if (h.includes("ยอดขาย"))
      return { type: "sales", label: "สรุปยอดขายรายเดือน", color: "#1f7f44" };
    return { type: "unknown", label: "ไม่ระบุประเภท", color: "#5b6b5e" };
  };

  const handleFiles = uC(async (fileList) => {
    const arr = Array.from(fileList);
    const parsed = [];
    for (const f of arr) {
      try {
        const buf = await f.arrayBuffer();
        await ensureXlsx();
        const wb = XLSX.read(buf, {type:"array"});
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, {header:1, defval:""});
        let headerRow = [];
        for (let i=0;i<Math.min(5,rows.length);i++) {
          if (rows[i].some(c => String(c).includes("รหัส") || String(c) === "#")) {
            headerRow = rows[i]; break;
          }
        }
        const detected = detectFileType(f.name, headerRow, rows[0]);
        parsed.push({ name: f.name, size: f.size, rows: rows.length,
                      rawRows: rows, headerRow, sheet: wb.SheetNames[0], ...detected });
      } catch(e) {
        parsed.push({ name: f.name, error: e.message, type: "error",
                      label: "เปิดไฟล์ไม่ได้", color: "#b8341c" });
      }
    }
    setFiles(prev => [...prev, ...parsed]);
    setDone(false);
  }, []);

  const processFiles = uC(async () => {
    setProcessing(true);
    try {
      // --- Product file ---
      const productFile = files.find(f => f.type === "product");
      if (!productFile || !productFile.rawRows) {
        showToast("error", "ไม่พบไฟล์สินค้า · อัปโหลด product*.xlsx ก่อน", "📁");
        setProcessing(false);
        return;
      }

      const allRows = productFile.rawRows;
      let hIdx = -1;
      for (let i = 0; i < Math.min(10, allRows.length); i++) {
        if (allRows[i].some(c => String(c).toLowerCase().includes("รหัส") || String(c).toLowerCase() === "sku")) {
          hIdx = i; break;
        }
      }
      if (hIdx < 0) hIdx = 0;
      const headers = allRows[hIdx];
      const dataRows = allRows.slice(hIdx + 1).filter(r => r.some(c => c !== ""));

      const colIdx = (keywords) => {
        for (const kw of keywords) {
          const i = headers.findIndex(h => String(h).toLowerCase().includes(kw.toLowerCase()));
          if (i >= 0) return i;
        }
        return -1;
      };

      const iSku      = colIdx(["รหัสสินค้า","sku","รหัส"]);
      const iName     = colIdx(["ชื่อสินค้า","ชื่อ","name"]);
      const iCat      = colIdx(["หมวดหมู่","หมวด","category"]);
      const iQtyStore = colIdx(["หน้าร้าน","store"]);
      const iQtyWH    = colIdx(["คลัง","warehouse","wh"]);
      const iQty      = colIdx(["คงเหลือรวม","จำนวนรวม","รวม","จำนวน","คงเหลือ","qty","stock"]);
      const iPrice    = colIdx(["ราคาขาย","ราคา","price"]);
      const iSupplier = colIdx(["ผู้ติดต่อ","supplier","ร้าน"]);
      const iImg      = colIdx(["imageurl","รูป","image"]);

      // Build lookup map of existing products (from Google Sheet) by SKU
      // so we can preserve imageUrl (and other fields not in Zort export)
      const existingMap = {};
      if (currentData && Array.isArray(currentData.products)) {
        currentData.products.forEach(p => {
          if (p.sku) existingMap[String(p.sku).trim().toUpperCase()] = p;
        });
      }

      const products = dataRows
        .map(r => {
          const qtyStore = (iQtyStore >= 0 && iQtyStore < r.length) ? (parseFloat(r[iQtyStore]) || 0) : 0;
          const qtyWH    = (iQtyWH    >= 0 && iQtyWH    < r.length) ? (parseFloat(r[iQtyWH])    || 0) : 0;
          const qtyTot   = (iQty      >= 0 && iQty      < r.length) ? (parseFloat(r[iQty])      || 0) : (qtyStore + qtyWH);
          const sku      = String(r[iSku]  || "").trim();
          const name     = String(r[iName] || "").trim();
          const existing = existingMap[sku.toUpperCase()];
          const rawImg   = String(r[iImg] || "").trim();
          // Use Zort imageUrl if present, else fall back to existing (Google Sheet) imageUrl
          const imageUrl = rawImg || (existing && existing.imageUrl) || "";
          return {
            sku, name,
            cat:      String(r[iCat]  || "").trim(),
            qty:      qtyTot,
            qtyStore, qtyWH,
            price:    parseFloat(r[iPrice]) || (existing && existing.price) || 0,
            vendor:   String(r[iSupplier] || "").trim() || (existing && existing.vendor) || "",
            imageUrl,
            soldQty:  0, soldRev: 0,
            monthly:  [],
            isMTO:    String(r[iCat] || "").includes("Made to Order"),
            color:    detectColor(name),
          };
        })
        .filter(p => p.sku || p.name);

      // --- Monthly sales file ---
      const salesFile = files.find(f => f.type === "sales");
      let monthLabels = [];
      let monthlyByCat = {};
      const salesMap = {};

      if (salesFile && salesFile.rawRows) {
        const sRows = salesFile.rawRows;
        // Row 0: title — month labels at col 4,6,8… format "MM/YYYY"
        const titleRow = sRows[0] || [];
        const months = [];
        for (let c = 4; c < titleRow.length; c += 2) {
          const v = String(titleRow[c] || "").trim();
          if (/^\d{2}\/\d{4}$/.test(v)) months.push(v);
        }
        monthLabels = months;

        // Row 1: headers — find SKU col (รหัส but not หมวด)
        const hdr = sRows[1] || [];
        const skuCol = hdr.findIndex(h => {
          const s = String(h).toLowerCase();
          return s.includes("รหัส") && !s.includes("หมวด");
        });
        const catCol = hdr.findIndex(h => String(h).toLowerCase().includes("หมวดหมู่"));

        const sData = sRows.slice(2).filter(r => r.some(c => c !== ""));
        for (const r of sData) {
          const sku = String(r[skuCol >= 0 ? skuCol : 1] || "").trim();
          const cat = String(r[catCol >= 0 ? catCol : 3] || "").trim();
          if (!sku) continue;

          let totalQty = 0, totalRev = 0;
          const monthly = [];
          for (let mi = 0; mi < months.length; mi++) {
            const qtyVal = parseFloat(r[4 + mi * 2]) || 0;
            const revVal = parseFloat(r[5 + mi * 2]) || 0;
            monthly.push({ month: months[mi], qty: qtyVal, sales: revVal });
            totalQty += qtyVal;
            totalRev += revVal;

            if (!monthlyByCat[months[mi]]) monthlyByCat[months[mi]] = {};
            if (!monthlyByCat[months[mi]][cat]) monthlyByCat[months[mi]][cat] = { qty: 0, sales: 0 };
            monthlyByCat[months[mi]][cat].qty   += qtyVal;
            monthlyByCat[months[mi]][cat].sales += revVal;
          }
          salesMap[sku] = { soldQty: totalQty, soldRev: totalRev, monthly };
        }
      }

      // Merge monthly sales into products
      for (const p of products) {
        if (salesMap[p.sku]) {
          p.soldQty = salesMap[p.sku].soldQty;
          p.soldRev = salesMap[p.sku].soldRev;
          p.monthly = salesMap[p.sku].monthly;
        }
      }

      // --- Daily sales file ---
      const dailyFile = files.find(f => f.type === "daily");
      let dayLabels = [];
      let dailyByCat = {};
      const dailyMap = {};
      if (dailyFile && dailyFile.rawRows) {
        const dRows = dailyFile.rawRows;
        const titleRow = dRows[0] || [];
        const days = [];
        const dayCols = [];
        for (let c = 0; c < titleRow.length; c++) {
          const v = String(titleRow[c] || "").trim();
          if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(v)) {
            days.push(v);
            dayCols.push(c);
          }
        }
        dayLabels = days;

        const hdr = dRows[1] || [];
        const skuCol = hdr.findIndex(h => {
          const s = String(h).toLowerCase();
          return s.includes("รหัส") && !s.includes("หมวด");
        });
        const catCol = hdr.findIndex(h => String(h).toLowerCase().includes("หมวดหมู่"));

        const dData = dRows.slice(2).filter(r => r.some(c => c !== ""));
        for (const r of dData) {
          const sku = String(r[skuCol >= 0 ? skuCol : 1] || "").trim();
          const cat = String(r[catCol >= 0 ? catCol : 3] || "").trim();
          if (!sku) continue;

          const daily = [];
          for (let di = 0; di < days.length; di++) {
            const qtyCol = dayCols[di];
            const qtyVal = (qtyCol != null && qtyCol < r.length)     ? (parseFloat(r[qtyCol])     || 0) : 0;
            const revVal = (qtyCol != null && qtyCol+1 < r.length)   ? (parseFloat(r[qtyCol + 1]) || 0) : 0;
            daily.push({ day: days[di], qty: qtyVal, sales: revVal });

            if (!dailyByCat[days[di]]) dailyByCat[days[di]] = {};
            if (!dailyByCat[days[di]][cat]) dailyByCat[days[di]][cat] = { qty: 0, sales: 0 };
            dailyByCat[days[di]][cat].qty   += qtyVal;
            dailyByCat[days[di]][cat].sales += revVal;
          }
          dailyMap[sku] = daily;
        }
        for (const p of products) {
          if (dailyMap[p.sku]) p.daily = dailyMap[p.sku];
        }
      }

      // --- Transaction detail (purchases in) — supplier + last stock-in date ---
      const txFile = files.find(f => f.type === "transaction");
      const txMap = {}; // sku -> { lastDate, lastSupplier, count }
      if (txFile && txFile.rawRows) {
        const tRows = txFile.rawRows;
        // Find header row containing "ประเภท" and "ผู้ติดต่อ"
        let tHdrIdx = -1;
        for (let i = 0; i < Math.min(5, tRows.length); i++) {
          const j = tRows[i].map(c => String(c).toLowerCase()).join("|");
          if (j.includes("ประเภท") && (j.includes("ผู้ติดต่อ") || j.includes("วันที่"))) {
            tHdrIdx = i; break;
          }
        }
        if (tHdrIdx < 0) tHdrIdx = 0;
        const tHdr = tRows[tHdrIdx];
        const findCol = (kws) => {
          for (const kw of kws) {
            const i = tHdr.findIndex(h => String(h).toLowerCase().includes(kw.toLowerCase()));
            if (i >= 0) return i;
          }
          return -1;
        };
        const iType    = findCol(["ประเภท"]);
        const iContact = findCol(["ชื่อผู้ติดต่อ","ผู้ติดต่อ"]);
        const iDate    = findCol(["วันที่ทำรายการ","วันที่"]);
        const iSku     = findCol(["รหัสสินค้า","รหัส","sku"]);

        const parseDate = (v) => {
          if (!v) return null;
          if (v instanceof Date) return v;
          const s = String(v).trim();
          const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
          if (m) return new Date(+m[3], +m[2]-1, +m[1]);
          // Excel serial date
          const n = parseFloat(s);
          if (!isNaN(n) && n > 25569 && n < 100000) {
            return new Date((n - 25569) * 86400000);
          }
          const d = new Date(s);
          return isNaN(d.getTime()) ? null : d;
        };

        const tData = tRows.slice(tHdrIdx + 1);
        for (const r of tData) {
          if (iType >= 0 && !String(r[iType] || "").includes("ซื้อเข้า")) continue;
          const sku = iSku >= 0 ? String(r[iSku] || "").trim() : "";
          if (!sku) continue;
          const supplier = iContact >= 0 ? String(r[iContact] || "").trim() : "";
          const date = iDate >= 0 ? parseDate(r[iDate]) : null;
          const cur = txMap[sku];
          if (!cur || (date && (!cur.lastDate || date > cur.lastDate))) {
            txMap[sku] = {
              lastDate: date || cur?.lastDate || null,
              lastSupplier: supplier || cur?.lastSupplier || "",
              count: (cur?.count || 0) + 1,
            };
          } else {
            cur.count += 1;
          }
        }
        for (const p of products) {
          const t = txMap[p.sku];
          if (t) {
            if (t.lastDate) {
              const d = t.lastDate;
              p.lastStockInDate = `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
              p.lastStockInISO = d.toISOString();
            }
            if (t.lastSupplier) p.lastSupplier = t.lastSupplier;
            p.purchaseCount = t.count;
          }
        }
      }

      // Build mtoGroups — group by base name (strip #1, #2, trailing numbers)
      const mtoGroups = Object.values(
        products.filter(p => p.isMTO).reduce((acc, p) => {
          const k = mtoBase(p.name);
          if (!acc[k]) acc[k] = { base: k, variants: [], totalRev: 0, totalQty: 0 };
          acc[k].variants.push(p);
          acc[k].totalRev += p.soldRev;
          acc[k].totalQty += p.soldQty;
          return acc;
        }, {})
      ).sort((a,b) => b.totalRev - a.totalRev);

      const totals = {
        nSold: products.filter(p => p.soldQty > 0 && !p.isMTO).length,
        nWithStock: products.filter(p => stockQty(p) > 0).length,
        totalStockValue: products.reduce((s, p) => s + stockQty(p) * p.price, 0),
        totalSoldRev: products.reduce((s, p) => s + p.soldRev, 0),
      };

      const newData = {
        generatedAt: new Date().toISOString(),
        products,
        monthLabels,
        monthlyByCat,
        dayLabels,
        dailyByCat,
        totals,
        mtoGroups,
        thresholds: { default: 36, overrides: { "แจกันแก้ว": 3, "เรซิ่นและอื่นๆ": 3 } },
      };

      setDone(true);
      setProcessing(false);
      setTimeout(() => onDataLoaded && onDataLoaded(newData), 800);
    } catch(e) {
      showToast("error", "เกิดข้อผิดพลาด: " + e.message, "❌");
      setProcessing(false);
    }
  }, [files, onDataLoaded, currentData, showToast]);

  return (
    <>
    <Toast toast={toast} onClose={hideToast}/>
    <div>
      <div className="page-head">
        <div>
          <div className="page-title">อัปโหลดไฟล์ Zort</div>
          <div className="page-sub">อัปโหลดแล้วกด "ประมวลผล" — Dashboard จะแสดงข้อมูลจากไฟล์ทันที</div>
        </div>
      </div>

      <div className={`upload-zone${dragOver?' over':''}${done?' done':''}`}
           onDragOver={e=>{e.preventDefault();setDragOver(true);}}
           onDragLeave={()=>setDragOver(false)}
           onDrop={e=>{e.preventDefault();setDragOver(false);handleFiles(e.dataTransfer.files);}}
           onClick={()=>document.getElementById("upfile").click()}>
        <div style={{width:54,height:54,margin:"0 auto 14px",borderRadius:14,
                     background:"var(--g-100)",color:"var(--g-700)",
                     display:"flex",alignItems:"center",justifyContent:"center"}}>
          {done ? I.check : React.cloneElement(I.upload, {})}
        </div>
        <div style={{fontSize:15, fontWeight:700, marginBottom:6}}>
          {done ? "✅ ประมวลผลเสร็จแล้ว!" : "ลากไฟล์มาวางตรงนี้"}
        </div>
        <div style={{fontSize:12, color:"var(--muted)", marginBottom:14}}>
          หรือคลิกเพื่อเลือกไฟล์ — รองรับหลายไฟล์พร้อมกัน (.xlsx, .xls, .csv)
        </div>
        <button className="btn primary" onClick={(e)=>{e.stopPropagation();document.getElementById("upfile").click();}}>
          {I.upload}<span>เลือกไฟล์</span>
        </button>
        <input id="upfile" type="file" multiple accept=".xlsx,.xls,.csv"
               style={{display:"none"}}
               onChange={e=>handleFiles(e.target.files)}/>
      </div>

      <div className="row row-5" style={{marginTop: 20}}>
        {[
          { type:"product",  label:"ข้อมูลสินค้า ⭐", desc:"product*.xlsx", hint:"สำคัญที่สุด — สต๊อก + ราคา", color:"#a07417"},
          { type:"sales",    label:"ยอดขายรายเดือน", desc:"monthlySales*.xlsx", hint:"ยอดขายรายหมวดต่อเดือน", color:"#1f7f44"},
          { type:"daily",    label:"ยอดขายรายวัน", desc:"dailySales*.xlsx", hint:"ยอดขายรายวัน 2 วันล่าสุด", color:"#2a9b56"},
          { type:"transaction", label:"รายการซื้อเข้า", desc:"transactionDetail*.xlsx", hint:"วันสินค้าเข้า + ร้านที่ซื้อ", color:"#c2570a"},
          { type:"transfer", label:"รายการโอน", desc:"transferDetail*.xlsx", hint:"โอนจากคลัง → ร้าน", color:"#1f6f8b"},
        ].map(g => {
          const uploaded = files.find(f => f.type === g.type);
          return (
            <div key={g.type} className="card" style={{borderTop:`3px solid ${g.color}`, position:"relative"}}>
              {uploaded && (
                <span className="chip" style={{position:"absolute",top:12,right:12,background:g.color+"18",color:g.color}}>
                  {React.cloneElement(I.check,{size:11})} อัปโหลดแล้ว
                </span>
              )}
              <div style={{fontSize:10,fontWeight:700,color:g.color,textTransform:"uppercase",letterSpacing:".08em",marginBottom:6}}>{g.type}</div>
              <div style={{fontSize:13,fontWeight:700,marginBottom:4}}>{g.label}</div>
              <div className="mono" style={{fontSize:10,color:"var(--muted)",marginBottom:8}}>{g.desc}</div>
              <div style={{fontSize:11.5,color:"var(--muted)"}}>{g.hint}</div>
            </div>
          );
        })}
      </div>

      {files.length > 0 && (
        <Card title={`ไฟล์ที่อัปโหลด (${files.length})`} sub="ระบบตรวจจับประเภทอัตโนมัติ" style={{marginTop:24}}
              action={
                <button className="btn primary" onClick={processFiles} disabled={processing}>
                  {processing ? <span className="spin" style={{width:14,height:14,borderWidth:2}}/> : I.refresh}
                  <span>{processing ? "กำลังประมวลผล…" : "ประมวลผลข้อมูล"}</span>
                </button>
              }>
          <div style={{display:"flex",flexDirection:"column",gap:8}}>
            {files.map((f, i) => (
              <div key={i} style={{
                display:"flex",alignItems:"center",gap:12,padding:"12px 14px",
                borderRadius:10,border:"1px solid var(--bdr)",background:"#fafcf7"
              }}>
                <div style={{width:36,height:36,borderRadius:8,background:f.color+"18",color:f.color,
                             display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                  {f.type==="error"?React.cloneElement(I.alert,{size:18}):React.cloneElement(I.sheets,{size:18})}
                </div>
                <div style={{flex:1, minWidth:0}}>
                  <div style={{fontSize:13,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                    {f.name}
                  </div>
                  <div style={{fontSize:11,color:"var(--muted)",marginTop:2}}>
                    {f.rows ? `${(f.rows-1).toLocaleString()} แถว · ` : ""}
                    {(f.size/1024).toFixed(1)} KB
                  </div>
                </div>
                <span className="chip" style={{background:f.color+"18",color:f.color,borderColor:f.color+"30"}}>
                  {React.cloneElement(I.check,{size:12})}{f.label}
                </span>
                <button className="btn ghost" onClick={()=>setFiles(prev=>prev.filter((_,j)=>j!==i))} style={{padding:6}}>
                  {React.cloneElement(I.x,{size:14})}
                </button>
              </div>
            ))}
          </div>
          <div style={{marginTop:12,padding:"10px 14px",borderRadius:8,background:"var(--g-50)",fontSize:12,color:"var(--g-800)"}}>
            💡 ต้องมีไฟล์ <b>product*.xlsx</b> เป็นหลัก — ไฟล์อื่นเสริมข้อมูลยอดขาย
          </div>
        </Card>
      )}
    </div>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────
// 🔧 จัดการสินค้าที่หายไป/ถูกซ่อน — owner/dev เท่านั้น (แท็บ "เชื่อมต่อ" เป็นแท็บ admin อยู่แล้ว)
// เช็ค SKU เดี่ยว / ดูและกู้สินค้าที่ถูกซ่อน (soft-delete) / ล้างสินค้าที่ ZORT ลบไปแล้ว
// ทั้งหมดเรียก action ที่มีอยู่แล้วฝั่ง .gs (previewZortDeletedProducts/hideDeletedFromZort/
// unhideProduct/checkMissingSku) ผ่าน handler ที่เช็ค session+isAdminRole_ เอง — ทำเดิมได้
// ผ่าน GAS editor อยู่แล้ว ตัวนี้แค่เปิดทางให้กดจากในเว็บโดยไม่ต้องเข้า script.google.com
// ⚠️ ไม่ใช้ showNavToast — ไม่เคยถูก render เป็น <Toast> จริง (ดู CLAUDE.md F03) ใช้ state ในนี้แทน
// ─────────────────────────────────────────────────────────────────────
function MissingProductsTools() {
  const [sku, setSku] = uS("");
  const [checking, setChecking] = uS(false);
  const [checkResult, setCheckResult] = uS(null);
  const [checkErr, setCheckErr] = uS("");
  const [unhiding, setUnhiding] = uS("");
  const [unhideErr, setUnhideErr] = uS("");

  const [hidden, setHidden] = uS(null); // null = ยังไม่โหลด
  const [loadingHidden, setLoadingHidden] = uS(false);

  const [preview, setPreview] = uS(null);
  const [previewing, setPreviewing] = uS(false);
  const [previewErr, setPreviewErr] = uS("");
  const [applying, setApplying] = uS(false);
  const [applyMsg, setApplyMsg] = uS(null); // {ok:bool, text}

  const doCheck = async () => {
    const clean = (sku || "").trim().toUpperCase();
    if (!clean) return;
    setChecking(true); setCheckResult(null); setCheckErr("");
    const r = await syncCheckMissingSku(clean);
    setChecking(false);
    if (r && r.success !== false && r.data && r.data.ok !== false) setCheckResult(r.data);
    else setCheckErr((r && r.error) || (r && r.data && r.data.error) || "เช็คไม่สำเร็จ ลองใหม่อีกครั้ง");
  };

  const applyUnhideLocal = (targetSku) => {
    if (checkResult && checkResult.sku === targetSku) {
      setCheckResult(Object.assign({}, checkResult, {
        isHidden: false, advice: "กู้คืนแล้ว — กดปุ่ม ⬇️ หรือ Sync ในแอปเพื่อดึงข้อมูลใหม่",
      }));
    }
    setHidden(prev => (prev || []).filter(h => h.sku !== targetSku));
  };

  const doUnhide = async (targetSku) => {
    setUnhiding(targetSku); setUnhideErr("");
    const r = await syncUnhideProduct(targetSku);
    setUnhiding("");
    if (r && r.success !== false) applyUnhideLocal(targetSku);
    else setUnhideErr("กู้คืน " + targetSku + " ไม่สำเร็จ: " + ((r && r.error) || "unknown"));
  };

  const loadHidden = async () => {
    setLoadingHidden(true);
    const r = await syncListHiddenProducts();
    setLoadingHidden(false);
    setHidden((r && r.success !== false && r.data && r.data.rows) || []);
  };

  const doPreview = async () => {
    setPreviewing(true); setPreview(null); setPreviewErr(""); setApplyMsg(null);
    const r = await syncPreviewZortDeleted();
    setPreviewing(false);
    if (r && r.success !== false && r.data && r.data.ok !== false) setPreview(r.data);
    else setPreviewErr((r && r.error) || "ตรวจสอบไม่สำเร็จ ลองใหม่อีกครั้ง");
  };

  const doApplyHide = async () => {
    if (!preview || !preview.del || !preview.del.length) return;
    if (!window.confirm(`ยืนยันซ่อนสินค้า ${preview.del.length} รายการที่ ZORT ลบไปแล้ว?\nกู้คืนได้ทีหลังเสมอ ไม่ใช่การลบถาวร`)) return;
    setApplying(true); setApplyMsg(null);
    const r = await syncHideZortDeleted();
    setApplying(false);
    if (r && r.success !== false) {
      setApplyMsg({ ok: true, text: "✅ ซ่อนแล้ว " + ((r.data && r.data.count) || 0) + " รายการ (กู้คืนได้จากรายการด้านบน)" });
      setPreview(null);
      setHidden(null); // บังคับกดรีเฟรชใหม่รอบหน้า แทนการเดารายการที่เพิ่งเพิ่ม
    } else {
      setApplyMsg({ ok: false, text: "❌ ซ่อนไม่สำเร็จ: " + ((r && r.error) || "unknown") });
    }
  };

  const rowBox = { display:"flex", alignItems:"center", gap:10, padding:"8px 10px",
                   borderRadius:8, background:"#fafcf7", border:"1px solid var(--bdr)" };

  return (
    <Card style={{marginBottom:18}} title="🔧 จัดการสินค้าที่หายไป/ถูกซ่อน"
          sub="ใช้เมื่อพนักงานแจ้งว่าหาสินค้าไม่เจอในแอป — ไม่ต้องเข้า GAS editor อีกต่อไป">

      {/* ── เช็ค SKU เดี่ยว ── */}
      <div style={{marginBottom:16}}>
        <div style={{fontSize:12.5,fontWeight:700,marginBottom:8}}>เช็คว่า SKU หายไปเพราะอะไร</div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          <input value={sku} onChange={e=>setSku(e.target.value)}
                 onKeyDown={e => { if (e.key === "Enter") doCheck(); }}
                 placeholder="เช่น WC00001"
                 style={{flex:1,minWidth:160,padding:"9px 12px",borderRadius:9,
                         border:"1px solid var(--bdr)",fontSize:13,fontFamily:"JetBrains Mono, monospace"}}/>
          <button className="btn" disabled={checking || !sku.trim()} onClick={doCheck}>
            {checking ? <span className="spin" style={{width:14,height:14,borderWidth:2}}/> : "🔍"}
            <span>เช็ค</span>
          </button>
        </div>
        {checkErr && <div style={{marginTop:8,fontSize:12,color:"var(--danger)"}}>{checkErr}</div>}
        {checkResult && (
          <div style={{marginTop:10,padding:"12px 14px",borderRadius:10,background:"#fafcf7",
                       border:"1px solid var(--bdr)",fontSize:12.5}}>
            <div style={{fontWeight:700,marginBottom:6}}>{checkResult.sku}</div>
            <div style={{display:"flex",flexDirection:"column",gap:3,color:"var(--muted)"}}>
              <div>อยู่ในชีตเรา: {checkResult.inOurSheet ? "✅ มี" : "❌ ไม่มี"}</div>
              <div>ถูกซ่อนไว้: {checkResult.isHidden ? "⚠️ ใช่" : "ไม่ได้ซ่อน"}</div>
              <div>
                {checkResult.zortStatus === "incomplete"
                  ? "⚠️ ดึง ZORT ไม่ครบ: " + (checkResult.zortError || "")
                  : "มีจริงใน ZORT: " + (checkResult.inZort
                      ? ("✅ มี" + (checkResult.zortName ? (" — " + checkResult.zortName) : ""))
                      : "❌ ไม่มี")}
              </div>
              {/* เช็คตรงจากข้อมูลจริงที่เว็บจะส่งให้ (ไม่เกี่ยวกับ cache เลย) — แยกบั๊กข้อมูลจริง
                  ออกจาก "แค่เครื่องพนักงานถือของเก่าค้าง" ได้ชัดเจน ไม่ต้องเดา */}
              <div>ข้อมูลที่เว็บจะส่งให้ตอนนี้: {checkResult.inPayload ? "✅ มี SKU นี้อยู่" : "❌ ไม่มี"}</div>
            </div>
            <div style={{marginTop:8,padding:"8px 10px",borderRadius:8,background:"#eef6ff",
                         color:"#1d4ed8",fontWeight:600}}>{checkResult.advice}</div>
            {checkResult.isHidden && (
              <button className="btn primary" style={{marginTop:10}}
                      disabled={unhiding === checkResult.sku}
                      onClick={() => doUnhide(checkResult.sku)}>
                {unhiding === checkResult.sku
                  ? <span className="spin" style={{width:14,height:14,borderWidth:2}}/>
                  : "↩️"}
                <span>กู้คืน {checkResult.sku}</span>
              </button>
            )}
          </div>
        )}
      </div>

      <hr style={{border:"none",borderTop:"1px solid var(--bdr)",margin:"16px 0"}}/>

      {/* ── สินค้าที่ซ่อนอยู่ (soft-delete) ── */}
      <div style={{marginBottom:16}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8,gap:8,flexWrap:"wrap"}}>
          <div style={{fontSize:12.5,fontWeight:700}}>สินค้าที่ซ่อนอยู่ (soft-delete)</div>
          <button className="btn ghost" style={{fontSize:11.5,padding:"6px 10px"}}
                  disabled={loadingHidden} onClick={loadHidden}>
            {loadingHidden ? <span className="spin" style={{width:12,height:12,borderWidth:2}}/> : "🔄"}
            <span>{hidden === null ? "ดูรายการ" : "รีเฟรช"}</span>
          </button>
        </div>
        {unhideErr && <div style={{marginBottom:8,fontSize:12,color:"var(--danger)"}}>{unhideErr}</div>}
        {hidden !== null && hidden.length === 0 && (
          <div style={{fontSize:12,color:"var(--muted)"}}>ไม่มีสินค้าที่ซ่อนอยู่</div>
        )}
        {hidden && hidden.length > 0 && (
          <div style={{display:"flex",flexDirection:"column",gap:6,maxHeight:280,overflowY:"auto"}}>
            {hidden.map(h => (
              <div key={h.sku} style={rowBox}>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontWeight:700,fontSize:12.5}}>{h.sku}</div>
                  <div style={{fontSize:10.5,color:"var(--muted)"}}>{h.reason} · {h.hiddenAt}</div>
                </div>
                <button className="btn ghost" style={{fontSize:11,padding:"5px 10px",flexShrink:0}}
                        disabled={unhiding === h.sku} onClick={() => doUnhide(h.sku)}>
                  {unhiding === h.sku ? <span className="spin" style={{width:12,height:12,borderWidth:2}}/> : "↩️ กู้คืน"}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <hr style={{border:"none",borderTop:"1px solid var(--bdr)",margin:"16px 0"}}/>

      {/* ── ล้างสินค้าที่ ZORT ลบไปแล้ว ── */}
      <div>
        <div style={{fontSize:12.5,fontWeight:700,marginBottom:6}}>ล้างสินค้าที่ถูกลบจาก ZORT แล้ว</div>
        <div style={{fontSize:11.5,color:"var(--muted)",marginBottom:10}}>
          เทียบสินค้าทั้งร้านกับ ZORT — ตัวที่ ZORT ไม่มีแล้วจะถูก "ซ่อน" เท่านั้น (ไม่ลบทิ้ง กู้คืนได้เสมอ)
        </div>
        <button className="btn" disabled={previewing} onClick={doPreview}>
          {previewing ? <span className="spin" style={{width:14,height:14,borderWidth:2}}/> : "🔍"}
          <span>ตรวจสอบ</span>
        </button>
        {previewErr && <div style={{marginTop:8,fontSize:12,color:"var(--danger)"}}>{previewErr}</div>}
        {applyMsg && (
          <div style={{marginTop:10,padding:"10px 14px",borderRadius:10,fontSize:12.5,
                       background: applyMsg.ok ? "#dcfce7" : "#fef2f2",
                       color: applyMsg.ok ? "var(--g-800)" : "#991b1b"}}>{applyMsg.text}</div>
        )}
        {preview && (
          <div style={{marginTop:10}}>
            <div style={{fontSize:12.5,color:"var(--muted)",marginBottom:8}}>
              ZORT มี {preview.zortCount} SKU · ชีตเรามี {preview.totalOur} SKU · ซ่อนอยู่แล้ว {preview.hiddenCount}
            </div>
            {preview.del.length === 0 ? (
              <div style={{fontSize:12.5,color:"var(--g-700)"}}>✅ ไม่มีสินค้าที่ต้องซ่อน — ทุก SKU ยังมีใน ZORT</div>
            ) : preview.capped ? (
              <div style={{padding:"10px 14px",borderRadius:10,background:"#fef2f2",border:"1px solid #fecaca",
                           fontSize:12.5,color:"#991b1b"}}>
                ⚠️ พบ {preview.del.length}/{preview.totalOur} รายการ ({Math.round(preview.frac*100)}%) —
                เกินเพดานความปลอดภัย น่าจะดึง ZORT พลาด <b>ไม่ซ่อนให้อัตโนมัติ</b> ลองตรวจสอบใหม่อีกครั้ง
              </div>
            ) : (
              <>
                <div style={{maxHeight:220,overflowY:"auto",display:"flex",flexDirection:"column",gap:5,marginBottom:10}}>
                  {preview.del.slice(0,200).map(d => (
                    <div key={d.sku} style={{fontSize:12,padding:"6px 10px",borderRadius:7,
                                              background:"#fafcf7",border:"1px solid var(--bdr)"}}>
                      <b>{d.sku}</b>{d.name ? (" — " + d.name) : ""}
                    </div>
                  ))}
                  {preview.del.length > 200 && (
                    <div style={{fontSize:11.5,color:"var(--muted)"}}>… อีก {preview.del.length-200} รายการ</div>
                  )}
                </div>
                <button className="btn primary" disabled={applying} onClick={doApplyHide}>
                  {applying ? <span className="spin" style={{width:14,height:14,borderWidth:2}}/> : "🗑️"}
                  <span>ยืนยันซ่อน {preview.del.length} รายการ</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────
// CONNECT — Google Sheets setup
// ─────────────────────────────────────────────────────────────────────
function DmjHealth({ sheetUrl }) {
  const [report, setReport] = uS(null);
  const [busy, setBusy] = uS(false);
  const [error, setError] = uS(false);
  async function check() {
    setBusy(true);
    setError(false);
    setReport(null);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const url = new URL(sheetUrl);
      url.searchParams.set("action", "dmjHealth");
      url.searchParams.set("sessionToken", localStorage.getItem("dmj_session_token") || "");
      const result = await dmjJson(await fetch(url, {cache:"no-store", signal:controller.signal}));
      if (!result.ok || !Number.isFinite(result.cells)) throw new Error("Health unavailable");
      setReport(result);
    } catch {
      setError(true);
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  }
  const dateTime = value => value ? new Date(value).toLocaleString("th-TH", {timeZone:"Asia/Bangkok"}) : "";
  return <section className="card" style={{padding:16,marginBottom:16}}>
    <button className="btn" onClick={check} disabled={busy}>{busy ? "กำลังตรวจ…" : "ตรวจสุขภาพระบบ"}</button>
    {error && <p role="alert">ตรวจข้อมูลไม่ได้ กรุณาตรวจการเชื่อมต่อและสิทธิ์เจ้าของร้าน</p>}
    {report && <div style={{lineHeight:1.9,marginTop:10}}>
      <b>Google Sheets ใช้ไป {(report.cells / 100000).toFixed(2)}%</b>
      <progress style={{display:"block",width:"100%"}} max={10000000} value={report.cells}/>
      <div>สินค้า {report.products} SKU · ติดลบ {report.negative} SKU</div>
      <div>ZORT รอตรวจ {report.zort ?? "—"} รายการ</div>
      <div>LINE รอส่ง {report.pending ?? "—"} · ประวัติส่งล้มเหลว {report.failed ?? "—"}</div>
      {report.pendingOld > 0 && <strong>LINE รอส่งเกิน 26 ชม. {report.pendingOld} รายการ</strong>}
      <div>ตรวจอัตโนมัติสำเร็จล่าสุด {dateTime(report.monitorAt) || "รอผลรอบแรก"}</div>
      {report.monitorStarted && Date.now() - Date.parse(report.monitorAt || 0) > 3 * 3600000 &&
        <strong>ระบบตรวจอัตโนมัติยังไม่มีผลสำเร็จใน 3 ชั่วโมงล่าสุด</strong>}
      <div>สำเนา Drive ล่าสุด {dateTime(report.driveAt) || report.drive || "รอผลรอบแรก"}
        {report.backupId && <>{' · '}<a href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(report.backupId)}/edit`} target="_blank" rel="noopener noreferrer">เปิดสำเนา</a></>}
      </div>
      {report.copyError && <strong>ตรวจสำเนาไม่สำเร็จ {report.copyError}</strong>}
      <div>Supabase สำเร็จล่าสุด {report.supabase || "ยังไม่มีผลยืนยัน"}</div>
    </div>}
  </section>;
}

function ConnectView({ showHealth, sheetUrl, sheetViewUrl, syncing, lastSync, source, onSync, onClearLocal,
                       onSyncZortSales, syncingZortSales, zortSalesLastSync }) {
  const [url, setUrl] = uS(sheetViewUrl || "");

  const fmtTs = (ts) => {
    if (!ts) return null;
    const dt = new Date(ts);
    const pad = n => String(n).padStart(2,'0');
    return `${pad(dt.getDate())}/${pad(dt.getMonth()+1)}/${dt.getFullYear()} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  };
  const lastSyncLabel = fmtTs(lastSync) || "ยังไม่ sync";

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="page-title">เชื่อม Google Sheet</div>
          <div className="page-sub">ใช้เป็นแหล่งข้อมูลหลัก — กด Sync เพื่อโหลดข้อมูลใหม่จาก Sheet</div>
        </div>
      </div>
      {showHealth && <DmjHealth sheetUrl={sheetUrl}/>}

      {/* เวลาเปิดแอปรอบล่าสุด — วางไว้ที่นี่เพราะเป็นแท็บเครื่องมือของเจ้าของอยู่แล้ว
          และ "ช้าตรงไหน" มักถูกถามคู่กับ "sync ล่าสุดเมื่อไหร่" ที่อยู่ในหน้าเดียวกัน */}
      <Card style={{marginBottom: 18}}>
        <div style={{fontSize:12,fontWeight:700,color:"var(--muted)",marginBottom:10}}>⏱️ เวลาเปิดแอป</div>
        <BootTrace/>
      </Card>

      <Card style={{marginBottom: 18}}>
        <div style={{display:"flex",alignItems:"center",gap:14,marginBottom:18,flexWrap:"wrap"}}>
          <div style={{width:42,height:42,borderRadius:10,background:"var(--g-100)",color:"var(--g-700)",
                       display:"flex",alignItems:"center",justifyContent:"center"}}>
            {React.cloneElement(I.sheets,{size:20})}
          </div>
          <div style={{flex:1, minWidth:200}}>
            <div style={{fontSize:14, fontWeight:700}}>Doomuenjing — Inventory Master</div>
            <div style={{fontSize:11.5, color:"var(--muted)"}}>
              {source === "upload"
                ? <>ใช้ <b style={{color:"#a07417"}}>ไฟล์ที่อัปโหลด</b> · บันทึก {lastSyncLabel}</>
                : <>เชื่อมแล้ว · sync ล่าสุด {lastSyncLabel}</>}
            </div>
          </div>
          <span className="chip" style={source==="upload" ? {background:"#fef3e7",color:"#a07417",borderColor:"#f5dec0"} : {}}>
            <span style={{width:6,height:6,borderRadius:"50%",
                          background: source==="upload" ? "#a07417" : "var(--g-500)",
                          boxShadow:`0 0 0 3px ${source==="upload" ? "rgba(160,116,23,.18)" : "rgba(42,155,86,.18)"}`}}></span>
            {source === "upload" ? "ไฟล์อัปโหลด (ทับ Sheet)" : "เชื่อมต่อแล้ว"}
          </span>
        </div>

        <div style={{display:"flex",gap:10,alignItems:"flex-end",flexWrap:"wrap"}}>
          <div style={{flex:1, minWidth:280}}>
            <label style={{fontSize:11.5,fontWeight:600,color:"var(--muted)",display:"block",marginBottom:6}}>
              Google Sheet URL
            </label>
            <input value={url} onChange={e=>setUrl(e.target.value)}
                   style={{
                     width:"100%", padding:"10px 14px", borderRadius:10,
                     border:"1px solid var(--bdr)", fontSize:12,
                     fontFamily:"JetBrains Mono, monospace", background:"#fafcf7"
                   }}/>
          </div>
          <button className="btn" disabled={syncing} onClick={onSync}>
            {syncing ? <span className="spin" style={{width:14,height:14,borderWidth:2}}/> : I.refresh}
            <span>{syncing ? "กำลัง Sync..." : "Sync เดี๋ยวนี้"}</span>
          </button>
          <button className="btn primary"
                  onClick={() => window.open(url || sheetViewUrl, "_blank", "noopener")}>
            {I.link}<span>เปิด Sheet</span>
          </button>
        </div>

        {source === "upload" && (
          <div style={{marginTop:14,padding:"12px 14px",borderRadius:10,background:"#fef3e7",
                       border:"1px solid #f5dec0",fontSize:12,color:"#a07417",
                       display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}>
            <div style={{flex:1, minWidth:200}}>
              <b>กำลังใช้ข้อมูลจากไฟล์ที่อัปโหลด</b> — Dashboard จะใช้ไฟล์นี้จนกว่าจะอัปโหลดใหม่หรือล้างข้อมูล
            </div>
            <button className="btn" onClick={onClearLocal}
                    style={{fontSize:11.5,padding:"6px 12px"}}>
              {React.cloneElement(I.x,{size:13})}<span>ล้าง · กลับไปใช้ Sheet</span>
            </button>
          </div>
        )}
      </Card>

      {/* ── ZORT Sales Sync ── */}
      <Card style={{marginBottom:18}}>
        <div style={{display:"flex",alignItems:"center",gap:14,flexWrap:"wrap"}}>
          <div style={{width:42,height:42,borderRadius:10,
                       background:zortSalesLastSync?"#dcfce7":"#fef3e7",
                       color:zortSalesLastSync?"var(--g-700)":"#a07417",
                       display:"flex",alignItems:"center",justifyContent:"center",fontSize:20}}>
            📊
          </div>
          <div style={{flex:1, minWidth:200}}>
            <div style={{fontSize:14, fontWeight:700}}>ยอดขายจาก ZORT</div>
            <div style={{fontSize:11.5, color:"var(--muted)", marginTop:2}}>
              {zortSalesLastSync
                ? `sync ล่าสุด: ${fmtTs(zortSalesLastSync)}`
                : <span style={{color:"#a07417", fontWeight:600}}>⚠️ ยังไม่เคย sync — กดปุ่มเพื่อดึงข้อมูลยอดขาย</span>}
            </div>
            <div style={{fontSize:11, color:"var(--muted)", marginTop:3}}>
              ดึงออเดอร์ 365 วันย้อนหลังจาก ZORT → Sheet ยอดขายรายเดือน/รายวัน · auto ทุก 2 ชั่วโมง
            </div>
          </div>
          {onSyncZortSales && (
            <button className="btn" disabled={syncingZortSales} onClick={onSyncZortSales}
                    style={{minWidth:130}}>
              {syncingZortSales
                ? <><span className="spin" style={{width:14,height:14,borderWidth:2}}/><span>กำลัง sync...</span></>
                : <><span>⬇️</span><span>ซิงค์ยอดขาย</span></>}
            </button>
          )}
        </div>
        {!zortSalesLastSync && (
          <div style={{marginTop:12,padding:"10px 14px",borderRadius:10,
                       background:"#fef3e7",border:"1px solid #f5dec0",fontSize:12,color:"#92400e"}}>
            <b>หมายเหตุ:</b> trigger อัตโนมัติต้องตั้งค่าครั้งแรกใน GAS editor โดยรัน <span className="mono" style={{background:"#fff",padding:"1px 5px",borderRadius:4}}>setupZortSalesTrigger()</span> ก่อน
            — หรือกดปุ่ม "ซิงค์ยอดขาย" ด้านบนเพื่อดึงข้อมูลทันที
          </div>
        )}
      </Card>

      <MissingProductsTools/>

      <div className="row row-2">
        <Card title="โครงสร้างข้อมูลที่อ่านอัตโนมัติ" sub="ระบบจะหา sheet เหล่านี้ใน Google Sheet">
          <div style={{display:"flex",flexDirection:"column",gap:10}}>
            {[
              ["Products", "สินค้าทั้งหมด + สต๊อก + ราคา + imageUrl", "5,485 แถว", "var(--g-600)"],
              ["MonthlySales", "ยอดขายรายเดือน × หมวด", "1,971 แถว", "var(--g-500)"],
              ["Transfers", "รายการโอนสินค้าระหว่างคลัง", "956 แถว", "var(--info)"],
              ["Purchases", "รายการซื้อเข้า + vendor", "671 แถว", "var(--warn)"],
            ].map(([name, desc, rows, color]) => (
              <div key={name} style={{display:"flex",alignItems:"center",gap:12,padding:12,
                                       borderRadius:10,background:"#fafcf7",border:"1px solid var(--bdr)"}}>
                <div style={{width:8,alignSelf:"stretch",borderRadius:4,background:color}}/>
                <div style={{flex:1}}>
                  <div style={{fontSize:13, fontWeight:700}}>{name}</div>
                  <div style={{fontSize:11, color:"var(--muted)"}}>{desc}</div>
                </div>
                <div className="mono" style={{fontSize:11,color:"var(--muted)"}}>{rows}</div>
                <span className="chip">{React.cloneElement(I.check, {size: 12})}อ่านแล้ว</span>
              </div>
            ))}
          </div>
          <div style={{marginTop:14, padding:"12px 14px", borderRadius:10, background:"var(--g-50)",
                       border:"1px solid var(--g-100)", fontSize:12, color:"var(--g-800)"}}>
            <b style={{color:"var(--g-700)"}}>💡 รูปสินค้า:</b> เพิ่มคอลัมน์ <span className="mono" style={{background:"#fff",padding:"1px 6px",borderRadius:4}}>imageUrl</span> ใน Products sheet —
            วาง URL ของรูป (Google Drive / Imgur / Cloudinary) แล้วระบบจะแสดงในการ์ดทุกใบ
          </div>
        </Card>

        <Card title="ผู้ที่เข้าถึงได้" sub="3 คน · Doomuenjing team">
          <div style={{display:"flex",flexDirection:"column",gap:10}}>
            {[
              ["คุณ (Owner)", "you@doomuenjing.com", "Admin"],
              ["เจ้าของ 1", "owner1@doomuenjing.com", "Editor"],
              ["เจ้าของ 2", "owner2@doomuenjing.com", "Editor"],
            ].map(([name, email, role]) => (
              <div key={email} style={{display:"flex",alignItems:"center",gap:12,padding:"10px 12px",
                                       borderRadius:10,background:"#fafcf7"}}>
                <div style={{width:34,height:34,borderRadius:"50%",background:"var(--g-200)",color:"var(--g-700)",
                             display:"flex",alignItems:"center",justifyContent:"center",fontWeight:700}}>
                  {name[0]}
                </div>
                <div style={{flex:1}}>
                  <div style={{fontSize:13,fontWeight:600}}>{name}</div>
                  <div style={{fontSize:11, color:"var(--muted)"}}>{email}</div>
                </div>
                <span className="chip neutral">{role}</span>
              </div>
            ))}
            <button className="btn" style={{marginTop:4, alignSelf:"flex-start"}}>
              {I.user}<span>เชิญผู้ใช้</span>
            </button>
          </div>
        </Card>
      </div>

    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// STORAGE VIEW — Phase 2: Visual warehouse grid (A1–B10 × 15 locks each)
// ─────────────────────────────────────────────────────────────────────
// ─── ช่อง "ไม่ได้อยู่บนชั้น" (A0 / B0) ────────────────────────────────────────
// ของที่วางพื้น/นอกชั้นวางในซอยนั้น — 1 ซอยมี 1 ช่อง เก็บได้หลาย SKU เหมือนล็อคปกติ
// (ในชีต "ตำแหน่งจัดเก็บ" คอลัมน์ C เขียนว่า "A0" เฉย ๆ ไม่มี "/เลขล็อค")
// ⚠️ ทุกที่ที่ประกอบคีย์จาก p.locations ต้องใช้ lockKeyOf — ต่อ string เองจะได้ "A0/0"
//    ซึ่งไม่ตรงกับคีย์ในชีต แล้วของจะหายจากแผนผัง/หน้าตามหาของ โดยไม่มี error ให้เห็น
const FLOOR_SIDES = ['A', 'B'];
function floorLockKey(side) { return String(side).toUpperCase() + '0'; }
function isFloorLock(key)   { return /^[AB]0$/i.test(String(key || '').trim()); }
function lockKeyOf(loc) {
  if (!loc) return null;
  return (loc.floor || loc.shelf === 0) ? floorLockKey(loc.side) : `${loc.side}${loc.shelf}/${loc.lock}`;
}

function StorageView({ data }) {
  const storage = data.storage || {};
  const verifiedLockMap = storage.verifiedLockMap || {};
  const productLockMap  = storage.productLockMap  || {};
  const unassigned      = storage.unassigned      || [];
  const shelves         = storage.shelves         || { A: 10, B: 10, locksPerShelf: 15 };
  const products        = data.products           || [];

  const productMap = uM(() => {
    const m = {};
    products.forEach(p => { m[p.sku] = p; });
    return m;
  }, [products]);

  const [side, setSide] = uS('A');
  const [search, setSearch] = useProductSearchQuery("storage");
  const [searchLimit, setSearchLimit] = uS(12);
  uE(() => { setSearchLimit(12); }, [search]);
  const [selectedLock, setSelectedLock] = uS(null);

  // Quick-assign mode state
  const [qaMode, setQaMode]         = uS(false);
  const [qaSku, setQaSku]           = uS('');
  const [qaLockKey, setQaLockKey]   = uS('');
  const [qaLog, setQaLog]           = uS([]);
  const [qaSaving, setQaSaving]     = uS(false);
  const [qaToast, showQaToast, hideQaToast] = useToast();

  // Local overrides stored in localStorage
  const LS_LOCK_OV = "dmj_lock_overrides_v1";
  const [lockOv, setLockOv] = uS(() => {
    try { return JSON.parse(localStorage.getItem(LS_LOCK_OV) || "{}"); } catch { return {}; }
  });
  const saveLockOv = (next) => {
    setLockOv(next);
    localStorage.setItem(LS_LOCK_OV, JSON.stringify(next));
  };
  const handleUpdateLock = (key, skus) => {
    const next = { ...lockOv, [key]: skus };
    saveLockOv(next);
  };

  const lockData = uM(() => {
    const merged = {};
    Object.keys(productLockMap).forEach(key => {
      merged[key] = { skus: productLockMap[key], verified: false, entries: [], mismatch: false };
    });
    Object.keys(verifiedLockMap).forEach(key => {
      const verifiedSkus = verifiedLockMap[key].map(v => v.sku);
      // เปรียบจำนวนจริงกับระบบ — ไม่ใช้ string status เพราะอาจล้าสมัย
      const mismatch = verifiedLockMap[key].some(v => {
        const sysP = products.find(p => p.sku === v.sku);
        const sysQty = sysP ? whQty(sysP) : v.sysQty;
        return sysQty != null && v.qty != null && v.qty !== sysQty;
      });
      const allSkus = merged[key] ? [...new Set([...merged[key].skus, ...verifiedSkus])] : verifiedSkus;
      merged[key] = { skus: allSkus, verified: true, mismatch, entries: verifiedLockMap[key] };
    });
    // Apply local overrides
    Object.keys(lockOv).forEach(key => {
      const ovSkus = lockOv[key];
      if (!merged[key]) merged[key] = { skus: ovSkus, verified: false, entries: [], mismatch: false, localOnly: true };
      else merged[key] = { ...merged[key], skus: [...new Set([...merged[key].skus, ...ovSkus])] };
    });
    return merged;
  }, [verifiedLockMap, productLockMap, lockOv]);

  // +FLOOR_SIDES.length = ช่อง A0/B0 (ไม่ได้อยู่บนชั้น) นับเป็นตำแหน่งเก็บของด้วย
  const totalLocks    = (shelves.A + shelves.B) * shelves.locksPerShelf + FLOOR_SIDES.length;
  const usedCount     = Object.keys(lockData).length;
  const verifiedCount = Object.keys(verifiedLockMap).length;
  const mismatchCount = Object.values(lockData).filter(d => d.mismatch).length;

  const searchSku = search.trim().toUpperCase();
  // sku → [lockKey, ...] reverse map
  const skuToLocks = uM(() => {
    const m = {};
    Object.entries(lockData).forEach(([lk, d]) => {
      (d.skus || []).forEach(sku => {
        if (!m[sku]) m[sku] = [];
        m[sku].push(lk);
      });
    });
    return m;
  }, [lockData]);

  const searchResults = uM(() => {
    if (!searchSku) return [];
    return rankProductSearch(products, search).map(p => ({ p, locks: skuToLocks[p.sku] || [] }));
  }, [searchSku, search, products, skuToLocks]);

  const searchMatches = uM(() => {
    const matches = new Set(searchResults.flatMap(result => result.locks));
    if (searchSku && skuToLocks[searchSku]) skuToLocks[searchSku].forEach(lock => matches.add(lock));
    return matches;
  }, [searchResults, searchSku, skuToLocks]);

  // Quick-assign: save sku → lock
  const handleQuickAssign = async () => {
    const sku = qaSku.trim().toUpperCase();
    const lk  = qaLockKey.trim().toUpperCase();
    if (!sku || !lk) return;
    setQaSaving(true);
    const existingSkus = (lockData[lk]?.skus || []).filter(s => s !== sku);
    handleUpdateLock(lk, [...existingSkus, sku]);
    const prod   = productMap[sku];
    const qty    = prod ? whQty(prod) : 0;
    const result = await syncLockData(lk, [{ sku, qty, isNew: true }]);
    setQaSaving(false);
    if (result.success !== false) {
      setQaLog(prev => [
        { sku, lockKey: lk, name: prod?.name || '', ts: new Date() },
        ...prev.slice(0, 9),
      ]);
      setQaSku('');
      setQaLockKey('');
      showQaToast('success', `✅ ${sku} → ${lk}`, '💾');
    } else {
      showQaToast('error', 'บันทึกไม่สำเร็จ', '❌');
    }
  };

  const sides = side === 'all' ? ['A', 'B'] : [side];

  // ── QUICK ASSIGN MODE ─────────────────────────────────────────────
  if (qaMode) {
    const qaProduct = productMap[qaSku.trim().toUpperCase()];
    const canSave   = qaSku.trim() && qaLockKey.trim() && !qaSaving;
    return (
      <>
        <Toast toast={qaToast} onClose={hideQaToast}/>
        <div style={{display:'flex',flexDirection:'column',gap:16}}>

          {/* Header */}
          <div style={{display:'flex',alignItems:'center',gap:12}}>
            <button onClick={() => setQaMode(false)}
              style={{width:44,height:44,borderRadius:10,border:'1.5px solid var(--bdr)',
                      background:'#fff',cursor:'pointer',fontSize:20,fontFamily:'inherit',flexShrink:0}}>
              ←
            </button>
            <div>
              <div style={{fontSize:16,fontWeight:800}}>📥 {t("บันทึกตำแหน่งด่วน")}</div>
              <div style={{fontSize:12,color:'var(--muted)',marginTop:1}}>
                สแกน/พิมพ์ SKU แล้วระบุล็อค — บันทึกทันที
              </div>
            </div>
          </div>

          {/* Step 1 — SKU */}
          <Card padding={true}>
            <div style={{fontSize:12,fontWeight:700,color:'var(--muted)',marginBottom:8}}>
              ① สินค้าที่จะบันทึกตำแหน่ง
            </div>
            <div style={{display:'flex',gap:8,alignItems:'center'}}>
              <input autoFocus type="text"
                placeholder={t("พิมพ์หรือสแกน SKU...")}
                value={qaSku}
                onChange={e => setQaSku(e.target.value.toUpperCase())}
                onKeyDown={e => e.key === 'Enter' && document.getElementById('qa-lock-input')?.focus()}
                style={{flex:1,padding:'12px 14px',borderRadius:10,fontSize:14,fontWeight:700,
                        fontFamily:'monospace',border:'2px solid ' + (qaProduct ? '#1b5e20' : 'var(--bdr)'),
                        background: qaProduct ? '#f0fdf4' : '#fff'}}/>
              <ScanButton size={46} onScan={sku => setQaSku(sku.toUpperCase())}/>
              {qaSku && <button onClick={() => setQaSku('')}
                style={{width:46,height:46,borderRadius:10,border:'1.5px solid var(--bdr)',
                        background:'#fff',cursor:'pointer',fontSize:18,color:'var(--muted)',fontFamily:'inherit'}}>✕</button>}
            </div>
            {qaProduct && (
              <div style={{display:'flex',alignItems:'center',gap:10,marginTop:10,
                           padding:'10px 12px',background:'#f0fdf4',borderRadius:10}}>
                {qaProduct.imageUrl
                  ? <img src={qaProduct.imageUrl} alt={qaProduct.name}
                      style={{width:44,height:44,objectFit:'contain',borderRadius:8,background:'#fff',flexShrink:0}}/>
                  : <div style={{width:44,height:44,borderRadius:8,background:'#e8f5e9',
                                 display:'flex',alignItems:'center',justifyContent:'center',fontSize:22,flexShrink:0}}>
                      {CAT_EMOJI[qaProduct.cat] || '📦'}
                    </div>}
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontWeight:700,fontSize:13,color:'var(--g-800)',
                               overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                    {qaProduct.name}
                  </div>
                  <div style={{fontSize:11,color:'var(--muted)',marginTop:2}}>
                    คลัง {whQty(qaProduct)} ชิ้น
                    {(skuToLocks[qaSku.trim().toUpperCase()] || []).length > 0 && (
                      <span style={{marginLeft:8,color:'#1b5e20',fontWeight:700}}>
                        ปัจจุบัน: {(skuToLocks[qaSku.trim().toUpperCase()] || []).join(', ')}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
            {qaSku.trim() && !qaProduct && (
              <div style={{marginTop:8,fontSize:12,color:'var(--warn)',fontWeight:600}}>
                ⚠️ ไม่พบ SKU นี้ในระบบ — จะบันทึกตำแหน่งได้แต่ไม่มีข้อมูลสินค้า
              </div>
            )}
          </Card>

          {/* Step 2 — Lock */}
          <Card padding={true}>
            <div style={{fontSize:12,fontWeight:700,color:'var(--muted)',marginBottom:8}}>
              ② ตำแหน่งล็อคที่วางของ (เช่น A3/7 · ไม่ได้อยู่บนชั้นใส่ A0 หรือ B0)
            </div>
            <div style={{display:'flex',gap:8,alignItems:'center'}}>
              <input id="qa-lock-input" type="text"
                placeholder={t("พิมพ์ตำแหน่ง เช่น A3/7 หรือ A0...")}
                value={qaLockKey}
                onChange={e => setQaLockKey(e.target.value.toUpperCase())}
                onKeyDown={e => e.key === 'Enter' && canSave && handleQuickAssign()}
                style={{flex:1,padding:'12px 14px',borderRadius:10,fontSize:16,fontWeight:800,
                        fontFamily:'monospace',border:'2px solid ' + (qaLockKey.trim() ? '#1b5e20' : 'var(--bdr)'),
                        background: qaLockKey.trim() ? '#f0fdf4' : '#fff', letterSpacing:2}}/>
              {qaLockKey && <button onClick={() => setQaLockKey('')}
                style={{width:46,height:46,borderRadius:10,border:'1.5px solid var(--bdr)',
                        background:'#fff',cursor:'pointer',fontSize:18,color:'var(--muted)',fontFamily:'inherit'}}>✕</button>}
            </div>
            {/* Quick lock picker — tap shelf buttons */}
            <div style={{marginTop:10}}>
              <LockPicker shelves={shelves} value={qaLockKey} onChange={v => setQaLockKey(v)}/>
            </div>
          </Card>

          {/* Save button */}
          <button onClick={handleQuickAssign} disabled={!canSave}
            style={{width:'100%',padding:'16px',borderRadius:12,border:'none',
                    fontSize:16,fontWeight:800,fontFamily:'inherit',cursor: canSave ? 'pointer' : 'default',
                    background: canSave ? '#1b5e20' : 'var(--g-200)',
                    color: canSave ? '#fff' : 'var(--muted)',
                    transition:'background .15s'}}>
            {qaSaving ? '⏳ กำลังบันทึก...'
              : canSave ? `💾 บันทึก ${qaSku.trim().toUpperCase()} → ${qaLockKey.trim()}`
              : 'กรอก SKU และตำแหน่งก่อน'}
          </button>

          {/* Log of recent assignments */}
          {qaLog.length > 0 && (
            <Card title={`✅ ${t("บันทึกล่าสุด")}`} padding={true}>
              <div style={{display:'flex',flexDirection:'column',gap:6}}>
                {qaLog.map((entry, i) => (
                  <div key={i} style={{display:'flex',alignItems:'center',gap:10,
                                        padding:'8px 10px',background: i===0 ? '#f0fdf4' : '#f8fafc',
                                        borderRadius:8,border:'1px solid ' + (i===0?'#bbf7d0':'var(--bdr)')}}>
                    <span style={{fontSize:11,fontWeight:800,fontFamily:'monospace',
                                  color:'var(--g-500)',minWidth:80}}>{entry.sku}</span>
                    <span style={{fontSize:13,fontWeight:800,color:'#1b5e20',
                                  background:'#dcfce7',borderRadius:6,padding:'2px 8px',
                                  fontFamily:'monospace'}}>{entry.lockKey}</span>
                    <span style={{flex:1,fontSize:11,color:'var(--muted)',
                                  overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                      {entry.name}
                    </span>
                    <span style={{fontSize:10,color:'var(--muted)',flexShrink:0}}>
                      {entry.ts.getHours().toString().padStart(2,'0')}:{entry.ts.getMinutes().toString().padStart(2,'0')}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </>
    );
  }

  // ── NORMAL VIEW ───────────────────────────────────────────────────
  return (
    <div className="storage-view" style={{width:"100%",minWidth:0,boxSizing:"border-box"}}>

      {/* ── Prominent search + quick-assign button ── */}
      <div style={{display:'flex',gap:8,marginBottom:16,alignItems:'center'}}>
        <div style={{flex:1,position:'relative'}}>
          <input type="text" placeholder="🔍 ค้นหาสินค้า / สแกนบาร์โค้ด..."
            value={search} onChange={e => setSearch(e.target.value)}
            style={{width:'100%',padding:'12px 14px 12px 44px',borderRadius:12,
                    border:'2px solid ' + (search.trim() ? '#1b5e20' : 'var(--bdr)'),
                    fontSize:14,fontFamily:'inherit',background:'#fff',
                    boxSizing:'border-box'}}/>
          <span style={{position:'absolute',left:14,top:'50%',transform:'translateY(-50%)',
                        fontSize:18,pointerEvents:'none'}}>🔍</span>
          {search && <button onClick={() => setSearch('')}
            style={{position:'absolute',right:10,top:'50%',transform:'translateY(-50%)',
                    width:28,height:28,borderRadius:8,border:'none',background:'var(--g-100)',
                    cursor:'pointer',fontSize:14,color:'var(--muted)',fontFamily:'inherit'}}>✕</button>}
        </div>
        <ScanButton size={46} onScan={sku => setSearch(sku)}/>
        <button onClick={() => { setQaMode(true); setQaSku(''); setQaLockKey(''); }}
          style={{height:46,padding:'0 16px',borderRadius:12,border:'2px solid #1b5e20',
                  background:'#1b5e20',color:'#fff',fontWeight:700,fontSize:13,
                  cursor:'pointer',fontFamily:'inherit',flexShrink:0,whiteSpace:'nowrap'}}>
          📥 บันทึกตำแหน่ง
        </button>
      </div>

      {/* ── Search results panel (replaces grid while searching) ── */}
      {search.trim() && (
        <div style={{marginBottom:16}}>
          {searchResults.length === 0 ? (
            <div style={{padding:'20px',textAlign:'center',color:'var(--muted)',
                         background:'#fff',borderRadius:12,border:'1.5px solid var(--bdr)',fontSize:13}}>
              ไม่พบสินค้า "{search.trim().toUpperCase()}" ในระบบ
            </div>
          ) : (
            <div style={{display:'flex',flexDirection:'column',gap:8}}>
              <div style={{fontSize:11,color:'var(--muted)',fontWeight:600,paddingLeft:2}}>
                พบ {searchResults.length} รายการ
              </div>
              {searchResults.slice(0, searchLimit).map(({ p, locks }) => (
                <div key={p.sku}
                  onClick={() => locks.length > 0 ? setSelectedLock(locks[0]) : null}
                  style={{display:'flex',alignItems:'center',gap:12,padding:'12px 14px',
                          background:'#fff',borderRadius:12,
                          border:'2px solid ' + (locks.length > 0 ? '#1b5e20' : '#fbbf24'),
                          cursor: locks.length > 0 ? 'pointer' : 'default',
                          boxShadow:'0 1px 4px rgba(0,0,0,.05)'}}>
                  {p.imageUrl
                    ? <img src={p.imageUrl} alt={p.name} loading="lazy"
                        style={{width:52,height:52,objectFit:'contain',borderRadius:8,
                                background:'var(--g-50)',flexShrink:0}}/>
                    : <div style={{width:52,height:52,borderRadius:8,background:'var(--g-50)',
                                   display:'flex',alignItems:'center',justifyContent:'center',
                                   fontSize:26,flexShrink:0}}>
                        {CAT_EMOJI[p.cat] || '📦'}
                      </div>}
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap',marginBottom:3}}>
                      <span style={{fontSize:11,fontWeight:700,color:'var(--g-500)',fontFamily:'monospace'}}>
                        {p.sku}
                      </span>
                      {locks.length > 0 ? locks.map(lk => (
                        <span key={lk} style={{fontSize:12,fontWeight:800,color:'#fff',
                                               background:'#1b5e20',borderRadius:6,
                                               padding:'2px 8px',fontFamily:'monospace'}}>
                          📍 {lk}
                        </span>
                      )) : (
                        <span style={{fontSize:11,fontWeight:700,color:'#92400e',
                                      background:'#fef3c7',borderRadius:6,padding:'2px 8px'}}>
                          ⚠️ ยังไม่มีตำแหน่ง
                        </span>
                      )}
                    </div>
                    <div style={{fontSize:13,fontWeight:600,color:'var(--g-800)',
                                 overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                      {p.name}
                    </div>
                  </div>
                  <div style={{textAlign:'right',flexShrink:0}}>
                    <div style={{fontSize:15,fontWeight:800,color:'#1b5e20'}}>
                      {whQty(p)} <span style={{fontSize:10,fontWeight:500,color:'var(--muted)'}}>ชิ้น</span>
                    </div>
                    {locks.length === 0 && (
                      <button onClick={e => { e.stopPropagation(); setQaMode(true); setQaSku(p.sku); setQaLockKey(''); }}
                        style={{marginTop:4,fontSize:11,padding:'3px 8px',borderRadius:6,
                                border:'1px solid #1b5e20',background:'#fff',color:'#1b5e20',
                                cursor:'pointer',fontWeight:700,fontFamily:'inherit'}}>
                        + ระบุตำแหน่ง
                      </button>
                    )}
                    {locks.length > 0 && (
                      <div style={{fontSize:11,color:'var(--muted)',marginTop:2}}>{t("แตะเพื่อดูล็อค")}</div>
                    )}
                  </div>
                </div>
              ))}
              {searchLimit < searchResults.length && (
                <button type="button" className="btn ghost" onClick={() => setSearchLimit(value => value + 12)}>
                  ดูเพิ่ม ({fmtN(searchResults.length - searchLimit)})
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="row row-4" style={{marginBottom:16}}>
        <KPI label={`📦 ${t("ล็อคที่ใช้แล้ว")}`} value={`${fmtN(usedCount)}/${fmtN(totalLocks)}`}
             sub={t("{p}% ของคลัง", { p: (usedCount/totalLocks*100).toFixed(1) })}
             accent="#1f7f44" icon={I.package}/>
        <KPI label={`✅ ${t("เช็คแล้ว")}`} value={fmtN(verifiedCount)}
             sub={t("{p}% ของที่ใช้", { p: usedCount > 0 ? (verifiedCount/usedCount*100).toFixed(0) : 0 })}
             accent="#4fb472" icon={I.check}/>
        <KPI label={`❌ ${t("ไม่ตรงระบบ")}`} value={fmtN(mismatchCount)}
             sub={mismatchCount > 0 ? `⚠️ ${t("ต้องตรวจสอบ")}` : `✓ ${t("ปกติ")}`}
             accent={mismatchCount > 0 ? "#b8341c" : "#5c8a3c"} icon={I.warning}/>
        <KPI label={`🔍 ${t("ยังไม่ระบุล็อค")}`} value={fmtN(unassigned.length)}
             sub={t("ต้องไปเดินเช็ค")}
             accent="#a07417" icon={I.alert}/>
      </div>

      <Card title={`📍 ${t("แผนผังคลังสินค้า")}`}
            sub={`ฝั่ง A: ${shelves.A} ชั้น · ฝั่ง B: ${shelves.B} ชั้น · ${shelves.locksPerShelf} ล็อค/ชั้น · + ช่อง A0/B0 (ไม่ได้อยู่บนชั้น)`}
            action={
              <Seg value={side} onChange={setSide} options={[
                {value:'A',label:`🟩 ${t("ซอย A")}`},{value:'B',label:`🟦 ${t("ซอย B")}`},{value:'all',label:`🗂️ ${t("ทั้งหมด")}`},
              ]}/>
            }>
        {searchSku && (
          <div style={{marginBottom:12,padding:"8px 12px",background:"#fff8e1",
                       borderRadius:8,fontSize:12,border:"1px solid #ffe082"}}>
            {searchMatches.size > 0
              ? <>ไฮไลต์ <b>{searchMatches.size}</b> ตำแหน่งที่มี "{searchSku}" — กดช่องสีส้มเพื่อดูรายละเอียด</>
              : <span style={{color:"var(--muted)"}}>ไม่พบ "{searchSku}" ในล็อคใดเลย</span>}
          </div>
        )}

        <div style={{display:"flex",gap:14,fontSize:11,color:"var(--muted)",
                     marginBottom:14,flexWrap:"wrap"}}>
          <span><i className="lock-legend lock-verified"/> ✅ เช็คแล้ว (ตรง)</span>
          <span><i className="lock-legend lock-master"/> 📦 มีในระบบ</span>
          <span><i className="lock-legend lock-mismatch"/> ❌ ไม่ตรงระบบ</span>
          <span><i className="lock-legend lock-empty"/> ⬜ ว่าง</span>
          <span><i className="lock-legend lock-search"/> 🔍 ผลค้นหา</span>
          <span>📥 A0/B0 = ไม่ได้อยู่บนชั้น</span>
        </div>

        <div className="shelf-wrap">
          {sides.map(s => {
            const total = shelves[s] || 10;
            const locksN = shelves.locksPerShelf || 15;
            // Build bays: pair odd (right) with next even (left)
            // A1+A2, A3+A4, A5+A6, …
            const bays = [];
            for (let n = 1; n <= total; n += 2) {
              bays.push({ right: n, left: n + 1 <= total ? n + 1 : null });
            }
            return (
              <div key={s} className="shelf-side">
                <div className="shelf-side-label">
                  ซอย {s}
                  <span style={{fontSize:11,fontWeight:400,color:"var(--muted)",marginLeft:8}}>
                    ← ลึกเข้าไป · ทางเข้า →
                  </span>
                </div>
                <FloorSlot side={s} lockData={lockData}
                           searchMatches={searchMatches} onClick={setSelectedLock}/>
                <div className="aisle-bays">
                  {bays.map(({right, left}) => (
                    <div key={right} className="aisle-bay">
                      {/* Right shelf label + grid */}
                      <div className="bay-wall-label right-label">
                        ฝั่งขวา (ติดกำแพง) · {s}{right}
                      </div>
                      <ShelfBlock side={s} shelf={right} locks={locksN}
                                  lockData={lockData} searchMatches={searchMatches}
                                  onClick={setSelectedLock} allowEmpty={true} isRight={true}/>
                      {/* Aisle divider */}
                      <div className="bay-aisle-div">── ทางเดิน ──</div>
                      {/* Left shelf grid + label */}
                      {left && <>
                        <ShelfBlock side={s} shelf={left} locks={locksN}
                                    lockData={lockData} searchMatches={searchMatches}
                                    onClick={setSelectedLock} allowEmpty={true}/>
                        <div className="bay-wall-label left-label">
                          ฝั่งซ้าย · {s}{left}
                        </div>
                      </>}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <UnassignedProductCards
        products={products}
        lockData={lockData}
        shelves={shelves}
        onAssigned={(sku, lockKey) => handleUpdateLock(lockKey, [
          ...(lockData[lockKey]?.skus || []).filter(s => s !== sku), sku
        ])}
      />

      {selectedLock && (
        <LockModal lockKey={selectedLock}
                   data={lockData[selectedLock] || { skus:[], verified:false, entries:[], mismatch:false }}
                   productMap={productMap}
                   products={products}
                   lockOv={lockOv[selectedLock] || []}
                   onUpdateLock={(skus) => handleUpdateLock(selectedLock, skus)}
                   onClose={() => setSelectedLock(null)}/>
      )}

      <style>{`
        .shelf-wrap { display:flex; flex-direction:column; gap:32px; }
        .shelf-side-label { font-weight:700; font-size:14px; color:var(--g-700); margin-bottom:12px;
                            padding-bottom:6px; border-bottom:2px solid var(--g-100); }
        /* Bay layout — bays scroll horizontally, each bay = right shelf + aisle + left shelf */
        .aisle-bays { display:flex; flex-direction:column; gap:20px; }
        .aisle-bay { display:flex; flex-direction:column; align-items:stretch; }
        .bay-wall-label { font-size:10px; font-weight:700; padding:3px 6px; border-radius:4px;
                          text-align:center; }
        .right-label { background:#e8f5e9; color:#1b5e20; margin-bottom:5px; }
        .left-label  { background:#e3f2fd; color:#0d47a1; margin-top:5px; }
        .bay-aisle-div { text-align:center; font-size:10px; color:var(--muted);
                         padding:5px 0; border-top:1px dashed var(--bdr);
                         border-bottom:1px dashed var(--bdr); margin:4px 0; letter-spacing:1px; }
        /* ShelfBlock inside a bay takes full width */
        .aisle-bay .shelf-block { width:100%; box-sizing:border-box; }
        .lock-grid { display:grid; grid-template-columns:repeat(5, minmax(0, 1fr));
                     grid-auto-rows:20px; gap:2px; }
        .shelf-block { border:1px solid var(--bdr); border-radius:8px; padding:5px; background:#fff;
                       transition:box-shadow .15s; min-width:0; overflow:hidden; box-sizing:border-box; }
        .shelf-block:hover { box-shadow:0 2px 8px rgba(0,0,0,.05); }
        .shelf-label { font-weight:700; font-size:11px; text-align:center; padding:3px 4px;
                       background:var(--g-50); border-radius:5px; color:var(--g-700); margin-bottom:5px; }
        .lock-grid { display:grid; grid-template-columns:repeat(5, minmax(0, 1fr));
                     grid-auto-rows:18px; gap:2px; }
        .lock { display:flex; align-items:center; justify-content:center; font-size:9px; line-height:1;
                border:1px solid var(--bdr); border-radius:3px; cursor:pointer; position:relative;
                background:#fafafa; color:#aaa; transition:transform .1s; user-select:none;
                min-width:0; overflow:hidden; box-sizing:border-box; }
        .lock:hover { transform:scale(1.18); z-index:1; }
        .lock.empty { cursor:default; }
        .lock.empty:hover { transform:none; }
        .lock.master { background:#c8e6c9; color:#1b5e20; border-color:#81c784; font-weight:700; }
        .lock.verified { background:#66bb6a; color:#fff; border-color:#2e7d32; font-weight:700; }
        .lock.mismatch { background:#ef5350; color:#fff; border-color:#c62828; font-weight:700; }
        .lock.search { box-shadow:inset 0 0 0 2px #ff9800; z-index:2; }
        .lock-count { position:absolute; top:0; right:0; background:#0D2C54; color:#fff;
                      font-size:8px; padding:0 3px; border-radius:0 2px 0 4px; line-height:1.4;
                      font-weight:700; }
        .lock-legend { display:inline-block; width:14px; height:14px; border-radius:3px; margin-right:5px;
                       vertical-align:middle; border:1px solid var(--bdr); }
        .lock-legend.lock-verified { background:#66bb6a; border-color:#2e7d32; }
        .lock-legend.lock-master   { background:#c8e6c9; border-color:#81c784; }
        .lock-legend.lock-mismatch { background:#ef5350; border-color:#c62828; }
        .lock-legend.lock-empty    { background:#fafafa; }
        .lock-legend.lock-search   { background:#fff; box-shadow:0 0 0 2px #ff9800; }
        @media (max-width: 1100px) {
          .shelf-row { grid-template-columns:repeat(5, 1fr); }
        }
        @media (max-width: 768px) {
          .shelf-row { grid-template-columns:repeat(4, 1fr); }
          .shelf-wrap { overflow-x:auto; -webkit-overflow-scrolling:touch; }
          .aisle-bays { gap: 12px; }
        }
        @media (max-width: 600px) {
          .shelf-row { grid-template-columns:repeat(2, 1fr); }
          .lock-grid { grid-template-columns:repeat(5, minmax(0,1fr)); grid-auto-rows:16px; gap:1px; }
          .lock { font-size:8px; }
          .shelf-block { padding:3px; border-radius:6px; }
          .shelf-label { font-size:10px; padding:2px 3px; margin-bottom:3px; }
          .aisle-bays { gap:8px; }
        }
      `}</style>
    </div>
  );
}

// ─── UnassignedProductCards ───────────────────────────────────────────────────
// emoji symbols for each category (for workers who can't read Thai)
const PAGE_SIZE = 10;

// Inline 2-step lock picker: select shelf → select lock number from mini grid
function LockPicker({ shelves, value, onChange }) {
  // parse current value e.g. "A3/7" → shelf="A3", lock=7
  const parseVal = (v) => {
    if (!v) return { shelf: null, lock: null };
    const m = String(v).match(/^([A-B]\d+)\/(\d+)$/);
    return m ? { shelf: m[1], lock: parseInt(m[2]) } : { shelf: null, lock: null };
  };
  const { shelf: initShelf } = parseVal(value);
  const [selShelf, setSelShelf] = uS(initShelf);

  const shelfList = uM(() => {
    const list = [];
    ['A','B'].forEach(side => {
      const count = shelves[side] || 10;
      for (let n = 1; n <= count; n++) list.push(`${side}${n}`);
    });
    return list;
  }, [shelves]);

  // ช่อง "ไม่ได้อยู่บนชั้น" — เลือกแล้วจบเลย ไม่ต้องเลือกเลขล็อคต่อ (ไม่มีเลขล็อค)
  const handleFloor = (s) => { setSelShelf(null); onChange(floorLockKey(s)); };

  const locksN = shelves.locksPerShelf || 15;
  const cols = 5, rows = Math.ceil(locksN / cols);

  const handleShelf = (s) => {
    setSelShelf(s);
    // clear lock selection when shelf changes (รวมกรณีที่ค้างเป็นช่อง A0/B0 อยู่ —
    // ไม่ล้างแล้วจะเห็นชั้นใหม่ถูกเลือกแต่ค่าจริงยังเป็น A0 โดยไม่มีอะไรบอก)
    const { lock } = parseVal(value);
    if (lock || isFloorLock(value)) onChange(""); // reset
  };

  const handleLock = (n) => {
    onChange(`${selShelf}/${n}`);
  };

  const { lock: selLock } = parseVal(value);

  // even-numbered shelf = left wall, faces opposite direction → lock 1 at top-left
  const shelfNum = selShelf ? parseInt(selShelf.replace(/[A-Za-z]/g, '')) : 0;
  const isEven = shelfNum % 2 === 0;

  return (
    <div style={{fontSize:12}}>
      {/* Step 1: shelf buttons */}
      <div style={{marginBottom:6,fontSize:11,color:"var(--muted)",fontWeight:600}}>
        ① เลือกชั้น
      </div>
      <div style={{display:"flex",flexWrap:"wrap",gap:4,marginBottom:10}}>
        {shelfList.map(s => (
          <button key={s} onClick={() => handleShelf(s)}
                  style={{padding:"4px 8px",borderRadius:6,border:"1px solid",fontSize:11,
                          fontWeight:700,fontFamily:"monospace",cursor:"pointer",
                          background: selShelf===s ? "#1b5e20" : "#fff",
                          color: selShelf===s ? "#fff" : "var(--g-700)",
                          borderColor: selShelf===s ? "#1b5e20" : "var(--bdr)"}}>
            {s}
          </button>
        ))}
      </div>
      {/* ช่องไม่ได้อยู่บนชั้น (A0/B0) — เลือกแล้วได้ตำแหน่งเลย */}
      <div style={{display:"flex",flexWrap:"wrap",gap:4,marginBottom:10}}>
        {FLOOR_SIDES.map(sd => {
          const k = floorLockKey(sd);
          const picked = value === k;
          return (
            <button key={k} onClick={() => handleFloor(sd)}
                    style={{padding:"4px 8px",borderRadius:6,border:"1px dashed",fontSize:11,
                            fontWeight:700,cursor:"pointer",fontFamily:"inherit",
                            background: picked ? "#b45309" : "#fffbeb",
                            color: picked ? "#fff" : "#92400e",
                            borderColor: picked ? "#b45309" : "#fcd34d"}}>
              📥 {k} · ไม่อยู่บนชั้น (ซอย {sd})
            </button>
          );
        })}
      </div>
      {/* Step 2: lock grid */}
      {isFloorLock(value) && (
        <div style={{fontSize:11,color:"#92400e",fontWeight:700,textAlign:"center",
                     padding:"4px 0",background:"#fffbeb",borderRadius:5}}>
          เลือก: {value} — ไม่ต้องเลือกเลขล็อค
        </div>
      )}
      {selShelf && (
        <>
          <div style={{marginBottom:6,fontSize:11,color:"var(--muted)",fontWeight:600}}>
            ② เลือกล็อค ใน {selShelf}
            <span style={{marginLeft:6,fontSize:10,fontWeight:400}}>
              {isEven ? "ฝั่งซ้าย (1→ขวา)" : "ฝั่งขวา (1←ซ้าย)"}
            </span>
          </div>
          <div style={{display:"grid",gridTemplateColumns:`repeat(${cols},minmax(0,1fr))`,
                       gap:3,marginBottom:6}}>
            {Array.from({length: rows}, (_, row) =>
              Array.from({length: cols}, (_, col) => {
                const n = isEven
                  ? col * rows + row + 1
                  : (cols - 1 - col) * rows + row + 1;
                if (n > locksN) return <div key={`e${row}-${col}`}/>;
                const picked = selLock === n && value === `${selShelf}/${n}`;
                return (
                  <button key={n} onClick={() => handleLock(n)}
                          style={{padding:"5px 2px",borderRadius:5,border:"1px solid",
                                  fontSize:11,fontWeight:700,cursor:"pointer",textAlign:"center",
                                  background: picked ? "#1565c0" : "#f5f5f5",
                                  color: picked ? "#fff" : "#333",
                                  borderColor: picked ? "#1565c0" : "#ddd"}}>
                    {n}
                  </button>
                );
              })
            )}
          </div>
          {value && (
            <div style={{fontSize:11,color:"#1565c0",fontWeight:700,textAlign:"center",
                          padding:"3px 0",background:"#e3f2fd",borderRadius:5}}>
              เลือก: {value}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function UnassignedProductCards({ products, lockData, shelves, onAssigned }) {
  const assignedSkus = uM(() => {
    const s = new Set();
    Object.values(lockData).forEach(d => d.skus.forEach(sk => s.add(sk)));
    return s;
  }, [lockData]);

  const noLock = uM(() =>
    products
      .filter(p => whQty(p) > 0 && !assignedSkus.has(p.sku))
      .sort(compareSku),
    [products, assignedSkus]);

  // All categories in noLock list
  const cats = uM(() => {
    const s = new Set();
    noLock.forEach(p => { if (p.cat) s.add(p.cat); });
    return ["ALL", ...Array.from(s)];
  }, [noLock]);

  const [catFilter, setCatFilter] = uS("ALL");
  const [search, setSearch] = uS("");
  const [page, setPage] = uS(0);
  const [picks, setPicks] = uS({});
  const [saving, setSaving] = uS({});
  const [done, setDone] = uS({});
  const [openPicker, setOpenPicker] = uS(null);
  const [toast, showToast, hideToast] = useToast();

  // มาจากหน้า "งานคลังวันนี้" (แตะสินค้าที่ยังไม่มีตำแหน่ง) → seed ค้นหา + เปิดช่องระบุล็อคของ sku นั้นเลย
  uE(() => {
    const sku = window._dmjStorageSku;
    if (sku) {
      window._dmjStorageSku = null;
      setSearch(sku); setPage(0); setCatFilter("ALL"); setOpenPicker(sku);
    }
  }, []);

  const filtered = uM(() => {
    let f = catFilter === "ALL" ? noLock : noLock.filter(p => p.cat === catFilter);
    if (search.trim()) {
      const tokens = search.trim().toLowerCase().split(/\s+/);
      f = f.filter(p => {
        const hay = ((p.sku||"") + " " + (p.name||"")).toLowerCase();
        return tokens.every(t => hay.includes(t));
      });
    }
    return f;
  }, [noLock, catFilter, search]);

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const paginated = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  const handleCatFilter = (cat) => { setCatFilter(cat); setPage(0); setSearch(""); };
  const handleSearch = (val) => { setSearch(val); setPage(0); };
  const setPick = (sku, val) => setPicks(p => ({ ...p, [sku]: val }));

  const handleAssign = async (sku) => {
    const lockKey = picks[sku];
    if (!lockKey) return;
    setSaving(s => ({ ...s, [sku]: true }));
    // 1. บันทึก localStorage ทันที
    onAssigned(sku, lockKey);
    // 2. บันทึกขึ้น Google Sheet
    const prod = products.find(p => p.sku === sku);
    const qty = prod ? whQty(prod) : 0;
    const result = await syncLockData(lockKey, [{ sku, qty, isNew: true }]);
    setSaving(s => ({ ...s, [sku]: false }));
    if (result.success !== false) {
      setDone(d => ({ ...d, [sku]: lockKey }));
      setOpenPicker(null);
      showToast("success", `บันทึก ${sku} → ล็อค ${lockKey}`, "💾");
    } else {
      showToast("error", "บันทึก Sheet ไม่สำเร็จ — ลองใหม่อีกครั้ง", "❌");
    }
  };

  if (noLock.length === 0) return null;

  return (
    <>
    <Toast toast={toast} onClose={hideToast}/>
    <Card title={`📦 สินค้าในคลังที่ยังไม่มีตำแหน่งล็อค (${noLock.length} รายการ)`}
          sub="ของมีอยู่ที่คลัง แต่ยังไม่ระบุตำแหน่ง — กดการ์ดเพื่อระบุล็อค"
          style={{marginTop:16}}>

      {/* Search + scan */}
      <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:12}}>
        <input type="text" placeholder="🔍 ค้นหา SKU หรือชื่อสินค้า..."
               value={search} onChange={e => handleSearch(e.target.value)}
               style={{flex:1,padding:"8px 12px",borderRadius:9,border:"1.5px solid var(--bdr)",
                       fontSize:13,fontFamily:"inherit"}}/>
        <ScanButton onScan={sku => { handleSearch(sku); setOpenPicker(sku); }}/>
      </div>

      {/* Category filter */}
      <div style={{display:"flex",flexWrap:"wrap",gap:6,marginBottom:14}}>
        {cats.map(cat => {
          const emoji = CAT_EMOJI[cat] || "";
          const count = cat === "ALL" ? noLock.length : noLock.filter(p => p.cat === cat).length;
          const active = catFilter === cat;
          return (
            <button key={cat} onClick={() => handleCatFilter(cat)}
                    style={{padding:"5px 10px",borderRadius:20,border:"1px solid",fontSize:12,
                            fontWeight: active ? 700 : 400, cursor:"pointer",
                            background: active ? "#1b5e20" : "#fff",
                            color: active ? "#fff" : "var(--g-700)",
                            borderColor: active ? "#1b5e20" : "var(--bdr)"}}>
              {emoji && <span style={{marginRight:4}}>{emoji}</span>}
              {cat === "ALL" ? "ทั้งหมด" : cat}
              <span style={{marginLeft:5,fontSize:10,
                            color: active ? "rgba(255,255,255,.8)" : "var(--muted)"}}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Product cards */}
      <div className="storage-product-grid" style={{display:"grid",gridTemplateColumns:"repeat(2, 1fr)",gap:12}}>
        {paginated.map(p => {
          const pWhQty = whQty(p);
          const isDone = !!done[p.sku];
          const isSaving = !!saving[p.sku];
          const isOpen = openPicker === p.sku;
          const picked = picks[p.sku] || "";
          const emoji = CAT_EMOJI[p.cat] || "";

          return (
            <div key={p.sku} style={{
              border:`2px solid ${isDone ? "#81c784" : isOpen ? "#1565c0" : "var(--bdr)"}`,
              borderRadius:12, overflow:"hidden", background: isDone ? "#f1f8f1" : "#fff",
              display:"flex", flexDirection:"column", transition:"border-color .15s",
              boxShadow: isOpen ? "0 4px 16px rgba(21,101,192,.15)" : "none"
            }}>
              {/* Product image */}
              {p.imageUrl ? (
                <img src={p.imageUrl} alt={p.name} loading="lazy"
                     style={{width:"100%",height:140,objectFit:"contain",display:"block",background:"var(--g-50)"}}/>
              ) : (
                <div style={{width:"100%",height:100,background:"var(--g-50)",
                              display:"flex",flexDirection:"column",alignItems:"center",
                              justifyContent:"center",gap:4}}>
                  <span style={{fontSize:32}}>{emoji || "📦"}</span>
                  <span style={{fontSize:10,color:"var(--muted)"}}>ไม่มีรูป</span>
                </div>
              )}

              <div style={{padding:"10px 12px",display:"flex",flexDirection:"column",gap:6,flex:1}}>
                {/* SKU + qty */}
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                  <span style={{fontSize:10,fontWeight:700,color:"var(--g-500)",
                                fontFamily:"monospace"}}>
                    {p.sku}
                  </span>
                  <span style={{fontSize:11,fontWeight:700,color:"#1b5e20",
                                background:"#e8f5e9",padding:"1px 7px",borderRadius:12}}>
                    คลัง {pWhQty}
                  </span>
                </div>

                {/* Name */}
                <div style={{fontSize:12,fontWeight:600,color:"var(--g-800)",lineHeight:1.35,
                              overflow:"hidden",display:"-webkit-box",WebkitLineClamp:2,
                              WebkitBoxOrient:"vertical"}}>
                  {emoji && <span style={{marginRight:4}}>{emoji}</span>}{p.name || "-"}
                </div>

                {/* Done state */}
                {isDone ? (
                  <div style={{fontSize:12,color:"#2e7d32",fontWeight:700,textAlign:"center",
                                padding:"6px",background:"#e8f5e9",borderRadius:8,marginTop:"auto"}}>
                    ✓ บันทึกล็อค {done[p.sku]} แล้ว
                  </div>
                ) : (
                  <>
                    {/* Toggle picker button */}
                    <button onClick={() => setOpenPicker(isOpen ? null : p.sku)}
                            style={{padding:"6px",borderRadius:8,border:"1px solid",fontSize:12,
                                    fontWeight:700,cursor:"pointer",marginTop:"auto",
                                    background: isOpen ? "#e3f2fd" : "#fff",
                                    color: isOpen ? "#1565c0" : "var(--g-700)",
                                    borderColor: isOpen ? "#1565c0" : "var(--bdr)"}}>
                      {picked ? `📍 ${picked}` : "📍 ระบุตำแหน่งล็อค"}
                    </button>

                    {/* Inline lock picker */}
                    {isOpen && (
                      <div style={{marginTop:6,padding:10,background:"#f8f9ff",
                                    borderRadius:8,border:"1px solid #e3f2fd"}}>
                        <LockPicker shelves={shelves} value={picked}
                                    onChange={(v) => setPick(p.sku, v)}/>
                        <button onClick={() => handleAssign(p.sku)}
                                disabled={!picked || isSaving}
                                style={{width:"100%",marginTop:8,padding:"8px",
                                        borderRadius:8,border:"none",fontWeight:700,
                                        fontSize:13,cursor: picked ? "pointer" : "default",
                                        background: picked ? "#1b5e20" : "var(--g-200)",
                                        color: picked ? "#fff" : "var(--muted)"}}>
                          {isSaving ? "กำลังบันทึก…" : picked ? `✓ บันทึก ${picked}` : "เลือกล็อคก่อน"}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{display:"flex",justifyContent:"center",alignItems:"center",
                     gap:8,marginTop:16,flexWrap:"wrap"}}>
          <button onClick={() => setPage(p => Math.max(0, p-1))} disabled={page===0}
                  style={{padding:"5px 14px",borderRadius:8,border:"1px solid var(--bdr)",
                          background:"#fff",cursor:page===0?"default":"pointer",fontSize:13,
                          color:page===0?"var(--muted)":"var(--g-800)"}}>
            ‹ ก่อนหน้า
          </button>
          {Array.from({length: totalPages}, (_,i) => (
            <button key={i} onClick={() => setPage(i)}
                    style={{padding:"5px 10px",borderRadius:8,border:"1px solid",
                            fontSize:12,fontWeight:700,cursor:"pointer",
                            background: page===i ? "#1b5e20" : "#fff",
                            color: page===i ? "#fff" : "var(--g-700)",
                            borderColor: page===i ? "#1b5e20" : "var(--bdr)"}}>
              {i+1}
            </button>
          ))}
          <button onClick={() => setPage(p => Math.min(totalPages-1, p+1))} disabled={page===totalPages-1}
                  style={{padding:"5px 14px",borderRadius:8,border:"1px solid var(--bdr)",
                          background:"#fff",cursor:page===totalPages-1?"default":"pointer",fontSize:13,
                          color:page===totalPages-1?"var(--muted)":"var(--g-800)"}}>
            ถัดไป ›
          </button>
          <span style={{fontSize:12,color:"var(--muted)"}}>
            หน้า {page+1}/{totalPages} ({filtered.length} รายการ)
          </span>
        </div>
      )}
    </Card>
    </>
  );
}

// ─── FloorSlot — ช่อง "ไม่ได้อยู่บนชั้น" ของซอยหนึ่ง (A0 / B0) ────────────────
// ทำเป็นแถบกว้างเต็มซอย ไม่ใช่ช่องเล็กในตาราง เพราะไม่มีเลขล็อคให้ไล่หา
// props: side · lockData · searchMatches (Set|null) · onClick (null = ดูอย่างเดียว) · highlightKey
function FloorSlot({ side, lockData, searchMatches, onClick, highlightKey }) {
  const key      = floorLockKey(side);
  const d        = (lockData || {})[key];
  const n        = d ? d.skus.length : 0;
  const isSearch = searchMatches ? searchMatches.has(key) : false;
  const isHL     = highlightKey === key;
  const tone = isHL     ? { bg:'#4ade80', bd:'#16a34a', fg:'#14532d' }
             : d && d.mismatch ? { bg:'#ef5350', bd:'#c62828', fg:'#fff' }
             : d && d.verified ? { bg:'#66bb6a', bd:'#2e7d32', fg:'#fff' }
             : d              ? { bg:'#c8e6c9', bd:'#81c784', fg:'#1b5e20' }
             :                  { bg:'#fafafa', bd:'var(--bdr)', fg:'var(--muted)' };
  return (
    <div onClick={onClick ? () => onClick(key) : undefined}
         data-hlkey={isHL ? key : undefined}
         title={`${key} · ของที่ไม่ได้อยู่บนชั้นวางในซอย ${side}` + (n ? ` · ${n} SKU` : ' · ว่าง')}
         style={{
           display:'flex', alignItems:'center', gap:8, marginBottom:10,
           padding:'8px 10px', borderRadius:8, cursor: onClick ? 'pointer' : 'default',
           background: tone.bg, color: tone.fg,
           border: '1.5px solid ' + tone.bd,
           boxShadow: isSearch ? 'inset 0 0 0 2px #ff9800' : (isHL ? '0 0 0 3px #86efac' : 'none'),
         }}>
      <span style={{fontSize:15}}>📥</span>
      <span style={{fontWeight:800, fontSize:12, fontFamily:'monospace'}}>{key}</span>
      <span style={{fontSize:11, fontWeight:600, flex:1, minWidth:0,
                    overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
        ไม่ได้อยู่บนชั้น (วางพื้น/นอกชั้นวาง)
      </span>
      <span style={{fontSize:11, fontWeight:700, flexShrink:0}}>
        {n > 0 ? `${n} SKU` : 'ว่าง'}
      </span>
    </div>
  );
}

function ShelfBlock({ side, shelf, locks, lockData, searchMatches, onClick, allowEmpty, isRight }) {
  // ฝั่งซ้าย (isRight=false):   ฝั่งขวา (isRight=true):
  // 15 12  9  6  3              13 10  7  4  1
  // 14 11  8  5  2              14 11  8  5  2
  // 13 10  7  4  1              15 12  9  6  3
  const cols = 5, rows = 3;
  const cells = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const num = isRight
        ? (cols - 1 - col) * rows + (row + 1)        // ขวา: 1 บนขวา, 15 ล่างซ้าย
        : (cols - 1 - col) * rows + (rows - row);    // ซ้าย: 15 บนซ้าย, 1 ล่างขวา
      if (num > locks) { cells.push(<div key={`e${row}-${col}`} style={{visibility:'hidden'}}/>); continue; }
      const key = `${side}${shelf}/${num}`;
      const d = lockData[key];
      const isSearch = searchMatches.has(key);
      let cls = 'lock empty';
      if (d) {
        if (d.mismatch)      cls = 'lock mismatch';
        else if (d.verified) cls = 'lock verified';
        else                 cls = 'lock master';
      }
      if (isSearch) cls += ' search';
      cells.push(
        <div key={num} className={cls}
             onClick={() => (d || allowEmpty) && onClick(key)}
             style={!d && allowEmpty ? {cursor:"pointer"} : undefined}
             title={d ? `${key} · ${d.skus.length} SKU${d.mismatch?' · สต๊อกไม่ตรง':''}` : `${key} · ว่าง (กดเพื่อเพิ่มสินค้า)`}>
          {num}
          {d && d.skus.length > 1 && <span className="lock-count">{d.skus.length}</span>}
        </div>
      );
    }
  }
  return (
    <div className="shelf-block">
      <div className="shelf-label">{side}{shelf}</div>
      <div className="lock-grid">{cells}</div>
    </div>
  );
}

// ─── WarehouseMapModal ────────────────────────────────────────────────────────
// แสดงแผนผังคลังสินค้าเหมือน StorageView แต่ไฮไลต์ล็อคที่ระบุ
// props: open, onClose, highlightKey (เช่น "A3/7"), lockData, shelves, productName, sku
function WarehouseMapModal({ open, onClose, highlightKey, lockData, shelves, productName, sku }) {
  useBackHandler(open ? onClose : null); // Android back = ปิด modal
  const [side, setSide] = uS('all');

  // auto-select ฝั่งที่มี highlight แล้ว scroll ไปหาแถวนั้น
  uE(() => {
    if (!open || !highlightKey) return;
    const m = highlightKey.match(/^([AB])/);
    if (m) setSide(m[1]);
    // scroll ไปหา highlighted cell หลัง render
    const t = setTimeout(() => {
      const el = document.querySelector('[data-hlkey="' + highlightKey + '"]');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
    return () => clearTimeout(t);
  }, [open, highlightKey]);

  if (!open) return null;

  const safeShelf = shelves || { A: 10, B: 10, locksPerShelf: 15 };
  const sides = side === 'all' ? ['A', 'B'] : [side];

  // highlight set — key เดียวแต่ใส่ใน Set เพื่อใช้กับ ShelfBlock
  const highlightSet = uM(() => {
    const s = new Set();
    if (highlightKey) s.add(highlightKey);
    return s;
  }, [highlightKey]);

  return (
    <div onClick={onClose} style={{
      position:"fixed", inset:0, zIndex:2000,
      background:"rgba(0,0,0,.72)", backdropFilter:"blur(4px)",
      display:"flex", alignItems:"flex-end", justifyContent:"center",
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        background:"#f8fafc", borderRadius:"18px 18px 0 0",
        width:"100%", maxWidth:600, maxHeight:"90vh",
        display:"flex", flexDirection:"column",
        boxShadow:"0 -4px 32px rgba(0,0,0,.25)",
      }}>
        {/* Header */}
        <div style={{
          display:"flex", alignItems:"center", gap:12,
          padding:"16px 16px 10px", borderBottom:"1px solid var(--bdr)",
          flexShrink:0,
        }}>
          <div style={{flex:1, minWidth:0}}>
            <div style={{fontSize:11, color:"var(--muted)", fontFamily:"monospace"}}>{sku}</div>
            <div style={{fontSize:15, fontWeight:800, lineHeight:1.2,
                         overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}>
              📍 {highlightKey || "—"}
              {productName ? <span style={{fontSize:12, fontWeight:500, color:"var(--muted)",
                                          marginLeft:8}}>{productName}</span> : null}
            </div>
          </div>
          <Seg value={side} onChange={setSide} options={[
            {value:'A', label:'ซอย A'},
            {value:'B', label:'ซอย B'},
            {value:'all', label:'ทั้งหมด'},
          ]}/>
          <button onClick={onClose} style={{
            width:44, height:44, borderRadius:10, border:"1.5px solid var(--bdr)",
            background:"#fff", cursor:"pointer", fontSize:20, fontFamily:"inherit",
            flexShrink:0, display:"flex", alignItems:"center", justifyContent:"center",
          }}>✕</button>
        </div>

        {/* Map body */}
        <div style={{overflow:"auto", padding:"12px 16px 24px", flex:1}}>
          {/* Legend */}
          <div style={{display:'flex', gap:10, fontSize:10, color:'var(--muted)', marginBottom:10, flexWrap:'wrap'}}>
            <span><i className="lock-legend lock-verified"/> เช็คแล้ว</span>
            <span><i className="lock-legend lock-master"/> มีในระบบ</span>
            <span><i className="lock-legend lock-mismatch"/> ไม่ตรง</span>
            <span><i className="lock-legend lock-empty"/> ว่าง</span>
            <span style={{display:"inline-flex", alignItems:"center", gap:3}}>
              <span style={{display:"inline-block", width:14, height:14, borderRadius:3,
                            background:"#4ade80", border:"2px solid #16a34a",
                            verticalAlign:"middle", marginRight:3}}/>
              ตำแหน่งสินค้า
            </span>
          </div>

          <div className="shelf-wrap">
            {sides.map(s => {
              const total = safeShelf[s] || 10;
              const locksN = safeShelf.locksPerShelf || 15;
              const bays = [];
              for (let n = 1; n <= total; n += 2) {
                bays.push({ right: n, left: n + 1 <= total ? n + 1 : null });
              }
              return (
                <div key={s} className="shelf-side">
                  <div className="shelf-side-label">ซอย {s}</div>
                  <FloorSlot side={s} lockData={lockData || {}} highlightKey={highlightKey}/>
                  <div className="aisle-bays">
                    {bays.map(({right, left}) => (
                      <div key={right} className="aisle-bay">
                        <div className="bay-wall-label right-label">ฝั่งขวา · {s}{right}</div>
                        <ShelfBlockHighlight
                          side={s} shelf={right} locks={locksN}
                          lockData={lockData || {}} highlightKey={highlightKey}
                          isRight={true}/>
                        <div className="bay-aisle-div">── ทางเดิน ──</div>
                        {left && <>
                          <ShelfBlockHighlight
                            side={s} shelf={left} locks={locksN}
                            lockData={lockData || {}} highlightKey={highlightKey}/>
                          <div className="bay-wall-label left-label">ฝั่งซ้าย · {s}{left}</div>
                        </>}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Close button (large, มือถือ) */}
        <div style={{padding:"12px 16px 20px", flexShrink:0}}>
          <button onClick={onClose} style={{
            width:"100%", padding:"14px", borderRadius:12, border:"none",
            background:"var(--g-700)", color:"#fff", fontWeight:700, fontSize:15,
            fontFamily:"inherit", cursor:"pointer", minHeight:48,
          }}>ปิด</button>
        </div>
      </div>
      <style>{`
        .shelf-wrap{display:flex;flex-direction:column;gap:32px}
        .shelf-side-label{font-weight:700;font-size:14px;color:var(--g-700);margin-bottom:12px;padding-bottom:6px;border-bottom:2px solid var(--g-100)}
        .aisle-bays{display:flex;flex-direction:column;gap:20px}
        .aisle-bay{display:flex;flex-direction:column;align-items:stretch}
        .bay-wall-label{font-size:10px;font-weight:700;padding:3px 6px;border-radius:4px;text-align:center}
        .right-label{background:#e8f5e9;color:#1b5e20;margin-bottom:5px}
        .left-label{background:#e3f2fd;color:#0d47a1;margin-top:5px}
        .bay-aisle-div{text-align:center;font-size:10px;color:var(--muted);padding:5px 0;border-top:1px dashed var(--bdr);border-bottom:1px dashed var(--bdr);margin:4px 0;letter-spacing:1px}
        .aisle-bay .shelf-block{width:100%;box-sizing:border-box}
        .lock-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));grid-auto-rows:20px;gap:2px}
        .shelf-block{border:1px solid var(--bdr);border-radius:8px;padding:5px;background:#fff;min-width:0;overflow:hidden;box-sizing:border-box}
        .shelf-label{font-weight:700;font-size:11px;text-align:center;padding:3px 4px;background:var(--g-50);border-radius:5px;color:var(--g-700);margin-bottom:5px}
        .lock{display:flex;align-items:center;justify-content:center;font-size:9px;line-height:1;border:1px solid var(--bdr);border-radius:3px;cursor:pointer;position:relative;background:#fafafa;color:#aaa;user-select:none;min-width:0;overflow:hidden;box-sizing:border-box}
        .lock.empty{cursor:default}
        .lock.master{background:#c8e6c9;color:#1b5e20;border-color:#81c784;font-weight:700}
        .lock.verified{background:#66bb6a;color:#fff;border-color:#2e7d32;font-weight:700}
        .lock.mismatch{background:#ef5350;color:#fff;border-color:#c62828;font-weight:700}
        .lock-count{position:absolute;top:0;right:0;background:#0D2C54;color:#fff;font-size:8px;padding:0 3px;border-radius:0 2px 0 4px;line-height:1.4;font-weight:700}
        .lock-legend{display:inline-block;width:14px;height:14px;border-radius:3px;margin-right:5px;vertical-align:middle;border:1px solid var(--bdr)}
        .lock-legend.lock-verified{background:#66bb6a;border-color:#2e7d32}
        .lock-legend.lock-master{background:#c8e6c9;border-color:#81c784}
        .lock-legend.lock-mismatch{background:#ef5350;border-color:#c62828}
        .lock-legend.lock-empty{background:#fafafa}
        @media(max-width:600px){.lock-grid{grid-auto-rows:16px;gap:1px}.lock{font-size:8px}.shelf-block{padding:3px;border-radius:6px}.shelf-label{font-size:10px;padding:2px 3px;margin-bottom:3px}.aisle-bays{gap:8px}}
      `}</style>
    </div>
  );
}

// ShelfBlock สำหรับ WarehouseMapModal — เหมือน ShelfBlock แต่ไฮไลต์ highlightKey ด้วยสีเขียวสด
function ShelfBlockHighlight({ side, shelf, locks, lockData, highlightKey, isRight }) {
  const cols = 5, rows = 3;
  const cells = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const num = isRight
        ? (cols - 1 - col) * rows + (row + 1)
        : (cols - 1 - col) * rows + (rows - row);
      if (num > locks) { cells.push(<div key={`e${row}-${col}`} style={{visibility:'hidden'}}/>); continue; }
      const key = `${side}${shelf}/${num}`;
      const d = lockData[key];
      const isHL = key === highlightKey;
      let cls = 'lock empty';
      if (isHL) cls = 'lock'; // override ด้วย inline style ด้านล่าง
      else if (d) {
        if (d.mismatch)      cls = 'lock mismatch';
        else if (d.verified) cls = 'lock verified';
        else                 cls = 'lock master';
      }
      const hlStyle = isHL ? {
        background:"#4ade80", borderColor:"#16a34a", color:"#14532d",
        fontWeight:900, boxShadow:"0 0 0 3px #86efac",
        animation:"wh-pulse 1s ease-in-out infinite",
        zIndex:3, transform:"scale(1.25)",
      } : undefined;
      cells.push(
        <div key={num} className={cls} style={hlStyle}
             data-hlkey={isHL ? key : undefined}
             title={isHL ? `${key} · ตำแหน่งสินค้า` : (d ? `${key} · ${d.skus.length} SKU` : `${key} · ว่าง`)}>
          {num}
          {d && !isHL && d.skus.length > 1 && <span className="lock-count">{d.skus.length}</span>}
        </div>
      );
    }
  }
  return (
    <div className="shelf-block">
      <div className="shelf-label">{side}{shelf}</div>
      <div className="lock-grid">{cells}</div>
      <style>{`@keyframes wh-pulse{0%,100%{box-shadow:0 0 0 3px #86efac}50%{box-shadow:0 0 0 6px #4ade80}}`}</style>
    </div>
  );
}

function ImageLightbox({ url, name, onClose }) {
  useBackHandler(onClose); // Android back = ปิดรูป
  return (
    <div onClick={onClose} style={{
      position:"fixed", inset:0, zIndex:2000,
      background:"rgba(0,0,0,.82)", backdropFilter:"blur(6px)",
      display:"flex", alignItems:"center", justifyContent:"center",
      cursor:"zoom-out"
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        display:"flex", flexDirection:"column", alignItems:"center", gap:12,
        maxWidth:"90vw", maxHeight:"90vh"
      }}>
        <img src={url} alt={name}
             style={{maxWidth:"80vw", maxHeight:"75vh",
                     borderRadius:12, boxShadow:"0 8px 40px rgba(0,0,0,.5)",
                     objectFit:"contain", background:"#fff", padding:8}}/>
        <div style={{color:"#fff", fontSize:13, fontWeight:500, textAlign:"center",
                     background:"rgba(255,255,255,.12)", padding:"6px 14px",
                     borderRadius:20, backdropFilter:"blur(4px)"}}>
          {name}
        </div>
      </div>
      <button onClick={onClose} style={{
        position:"absolute", top:16, right:16,
        background:"rgba(255,255,255,.15)", border:"1px solid rgba(255,255,255,.3)",
        color:"#fff", borderRadius:10, width:48, height:48,
        cursor:"pointer", fontSize:24, fontFamily:"inherit"
      }}>×</button>
    </div>
  );
}

// ─── ProductInfoModal: ขยายรูป + ข้อมูลสินค้าเต็ม (ใช้ซ้ำทุก view) ───
// รับ product (จาก data.products — มี imageUrl/qty/price/soldQty ฯลฯ) · ไม่มีรูป → ปุ่มดึงจาก ZORT
function ProductInfoModal({ product, onClose }) {
  useBackHandler(onClose);
  const p = product || {};
  const [imgOverride, setImgOverride] = uS(null);
  const [fetching, setFetching] = uS(false);
  const [imgErr, setImgErr] = uS("");
  const eff = imgOverride || p.imageUrl;
  const fmt = (n) => (Number(n) || 0).toLocaleString("th-TH", { maximumFractionDigits: 0 });
  const doFetch = async () => {
    if (fetching || !p.sku) return;
    setFetching(true); setImgErr("");
    const r = await syncFetchProductImage(p.sku);
    setFetching(false);
    if (r && r.success && r.data && r.data.imageUrl) setImgOverride(r.data.imageUrl);
    else setImgErr((r && r.error) || "ดึงรูปไม่สำเร็จ");
  };
  const stock = (p.qtyWH || 0) + (p.qtyStore || 0);
  const info = [
    ["ราคา", p.price > 0 ? fmt(p.price) + " ฿" : "—"],
    ["สต๊อกคลัง", fmt(p.qtyWH || 0)],
    ["สต๊อกหน้าร้าน", fmt(p.qtyStore || 0)],
    ["ขายได้ (สะสม)", (p.soldQty != null ? fmt(p.soldQty) + " ชิ้น" : "—")],
  ];
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 2000, background: "rgba(0,0,0,.7)", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ width: "100%", maxWidth: 400, maxHeight: "88vh", overflow: "auto", background: "var(--paper)", borderRadius: 16, boxShadow: "0 12px 48px rgba(0,0,0,.4)" }}>
        <div style={{ padding: 12, background: "linear-gradient(180deg,var(--g-50),var(--paper))", position: "relative" }}>
          {eff ? (
            <div onClick={() => setImgOverride(imgOverride)} style={{ width: "100%", aspectRatio: "1/1", borderRadius: 12, backgroundImage: `url("${eff}")`, backgroundSize: "contain", backgroundPosition: "center", backgroundRepeat: "no-repeat", backgroundColor: "#fff", border: "1px solid var(--bdr)" }}/>
          ) : (
            <div style={{ width: "100%", aspectRatio: "1/1", borderRadius: 12, border: "1px dashed var(--bdr)", background: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10 }}>
              <div style={{ fontSize: 40, opacity: .3 }}>🖼️</div>
              <div style={{ fontSize: 11, color: "var(--muted)" }}>ยังไม่มีรูป</div>
              <button onClick={doFetch} disabled={fetching} style={{ padding: "6px 14px", borderRadius: 999, cursor: fetching ? "default" : "pointer", fontSize: 12, fontWeight: 700, fontFamily: "inherit", border: "1.5px solid var(--g-500)", background: "#fff", color: "var(--g-700)", opacity: fetching ? .6 : 1 }}>
                {fetching ? "กำลังดึง…" : "🔄 ดึงรูปจาก ZORT"}
              </button>
              {imgErr && <div style={{ fontSize: 10, color: "var(--dang)", maxWidth: 200, textAlign: "center" }}>{imgErr}</div>}
            </div>
          )}
        </div>
        <div style={{ padding: "12px 16px 18px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
            <span className="skucode">{p.sku || "—"}</span>
            {p.color && <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, color: "var(--muted)" }}><span style={{ width: 10, height: 10, borderRadius: "50%", background: p.color.hex, border: "1px solid rgba(0,0,0,.1)" }}/>{p.color.name}</span>}
          </div>
          <div style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.35, marginBottom: 2 }}>{p.name || p.sku || "—"}</div>
          {p.cat && <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 12 }}>{p.cat}</div>}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {info.map(([k, v]) => (
              <div key={k} style={{ background: "var(--g-50)", borderRadius: 10, padding: "8px 12px" }}>
                <div style={{ fontSize: 10, color: "var(--muted)", fontWeight: 700 }}>{k}</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: "var(--text)" }}>{v}</div>
              </div>
            ))}
          </div>
        </div>
        <button onClick={onClose} style={{ position: "absolute", top: 18, right: 22, background: "rgba(0,0,0,.45)", border: "none", color: "#fff", borderRadius: 10, width: 40, height: 40, cursor: "pointer", fontSize: 22, fontFamily: "inherit" }}>×</button>
      </div>
    </div>
  );
}

// ─── ProductThumb: รูปเล็ก กดแล้วเปิด ProductInfoModal (รูปใหญ่+ข้อมูล) — ใช้ทุกที่ที่โชว์สินค้า ───
function ProductThumb({ product, size }) {
  const [open, setOpen] = uS(false);
  const p = product || {};
  const sz = size || 42;
  const img = p.imageUrl;
  return (
    <>
      <div onClick={(e) => { e.stopPropagation(); setOpen(true); }} title="กดดูรูป + ข้อมูลสินค้า"
        style={{ width: sz, height: sz, borderRadius: 8, flexShrink: 0, cursor: "pointer", border: "1px solid var(--bdr)", position: "relative",
                 backgroundImage: img ? `url("${img}")` : "none", backgroundSize: "contain", backgroundPosition: "center", backgroundRepeat: "no-repeat", backgroundColor: "#fff",
                 display: "flex", alignItems: "center", justifyContent: "center" }}>
        {!img && <span style={{ fontSize: sz * 0.42, opacity: .3 }}>🖼️</span>}
        <span style={{ position: "absolute", bottom: -2, right: -2, background: "var(--g-600)", color: "#fff", borderRadius: 5, fontSize: 9, lineHeight: 1, padding: "2px 3px", boxShadow: "0 1px 2px rgba(0,0,0,.2)" }}>🔍</span>
      </div>
      {open && <ProductInfoModal product={p} onClose={() => setOpen(false)}/>}
    </>
  );
}

// ─── QR Scanner (html5-qrcode — รองรับทุก browser: iOS Safari, Android, Desktop) ───
function QRScanModal({ onDetected, onClose }) {
  const scannerRef = React.useRef(null);
  const containerId = React.useMemo(() => `qr-reader-${Math.random().toString(36).slice(2,9)}`, []);
  const [err, setErr] = uS(null);
  const [lastSku, setLastSku] = uS(null);
  const [ready, setReady] = uS(false);
  const lastDetectRef = React.useRef({ sku:null, t:0 });

  uE(() => {
    if (!window.Html5Qrcode) {
      setErr("ไม่สามารถโหลด library scanner ได้\nกรุณาตรวจสอบ internet แล้วโหลดหน้านี้ใหม่");
      return;
    }
    let h5q;
    let cancelled = false;
    const start = async () => {
      try {
        h5q = new window.Html5Qrcode(containerId, {
          formatsToSupport: [
            window.Html5QrcodeSupportedFormats.QR_CODE,
            window.Html5QrcodeSupportedFormats.CODE_128,
            window.Html5QrcodeSupportedFormats.CODE_39,
            window.Html5QrcodeSupportedFormats.CODE_93,
            window.Html5QrcodeSupportedFormats.EAN_13,
            window.Html5QrcodeSupportedFormats.EAN_8,
            window.Html5QrcodeSupportedFormats.UPC_A,
            window.Html5QrcodeSupportedFormats.UPC_E,
            window.Html5QrcodeSupportedFormats.DATA_MATRIX,
            window.Html5QrcodeSupportedFormats.ITF,
          ],
          // ใช้ native BarcodeDetector ของ OS ถ้ารองรับ (Android/Chrome สมัยใหม่)
          // เร็ว/ทนกว่าตัว decode แบบ JS มาก — ถ้าไม่รองรับ library fallback ไป JS ให้เอง
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        });
        scannerRef.current = h5q;
        await h5q.start(
          { facingMode: "environment" },
          {
            fps: 15, // จาก 10 → 15 ลองถอดรหัสถี่ขึ้น
            // qrbox ปรับตามขนาดจอ (เดิม fixed 220 เล็ก/ใหญ่ไม่พอดีแต่ละเครื่อง) — สี่เหลี่ยมจตุรัส
            // 75% ของด้านสั้น เล็งง่ายขึ้นทั้ง QR (label เราเอง) และบาร์โค้ดสินค้า
            qrbox: function (vw, vh) {
              const size = Math.floor(Math.min(vw, vh) * 0.75);
              return { width: size, height: size };
            },
          },
          (decoded) => {
            const sku = String(decoded || "").trim().toUpperCase();
            if (!sku) return;
            const now = Date.now();
            if (lastDetectRef.current.sku === sku && now - lastDetectRef.current.t < 1500) return;
            lastDetectRef.current = { sku, t: now };
            setLastSku(sku);
            onDetected(sku);
          },
          () => { /* ignore decode errors */ }
        );
        if (!cancelled) setReady(true);
      } catch (e) {
        if (!cancelled) {
          const msg = e?.name || e?.message || String(e);
          const friendly =
            msg.includes("NotAllowed") || msg.includes("Permission")
              ? "🚫 ไม่ได้รับอนุญาตใช้กล้อง — กดอนุญาต (Allow) ใน browser แล้วลองใหม่"
            : msg.includes("NotFound") || msg.includes("Devices")
              ? "📵 ไม่พบกล้อง — ตรวจสอบว่าอุปกรณ์มีกล้องและเสียบแล้ว"
            : msg.includes("NotReadable") || msg.includes("busy")
              ? "⚠️ กล้องถูกใช้งานอยู่ — ปิดแอปอื่นที่ใช้กล้องแล้วลองใหม่"
            : msg.includes("https") || msg.includes("secure")
              ? "🔒 ต้องการ HTTPS — ไม่สามารถใช้กล้องบน HTTP ได้"
              : "❌ เปิดกล้องไม่ได้ — ลองรีโหลดหน้าหรือเปลี่ยน browser";
          setErr(friendly);
        }
      }
    };
    start();
    return () => {
      cancelled = true;
      const s = scannerRef.current;
      if (s) s.stop().then(() => s.clear()).catch(() => {});
    };
  }, []);

  const handleClose = async () => {
    const s = scannerRef.current;
    scannerRef.current = null;
    try { if (s) { await s.stop(); s.clear(); } } catch(e) {}
    onClose();
  };

  useBackHandler(handleClose); // Android back = ปิด scanner

  return (
    <div onClick={handleClose} style={{
      position:"fixed",inset:0,background:"rgba(0,0,0,.88)",
      display:"flex",alignItems:"center",justifyContent:"center",
      zIndex:1100,padding:20,
    }}>
      <div className="qr-scan-modal-inner" onClick={e=>e.stopPropagation()} style={{
        background:"#fff",borderRadius:16,padding:20,
        maxWidth:400,width:"100%",
      }}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
          <div style={{fontWeight:700,fontSize:16,display:"flex",alignItems:"center",gap:8}}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                 strokeLinecap="round" strokeLinejoin="round" style={{width:18,height:18,color:"var(--g-600)"}}>
              <path d="M4 8 V4 H8"/><path d="M16 4 H20 V8"/>
              <path d="M20 16 V20 H16"/><path d="M8 20 H4 V16"/>
              <path d="M3 12 H21"/>
            </svg>
            สแกน Barcode / QR Code
          </div>
          <button onClick={handleClose} style={{
            border:"1px solid var(--bdr)",background:"none",borderRadius:8,
            width:44,height:44,cursor:"pointer",fontSize:22,color:"var(--muted)",fontFamily:"inherit"
          }}>×</button>
        </div>

        {err ? (
          <div style={{
            padding:20,textAlign:"center",background:"#fee2e2",
            borderRadius:10,color:"#e53e3e",fontSize:13,whiteSpace:"pre-line"
          }}>{err}</div>
        ) : (
          <div style={{position:"relative",borderRadius:10,overflow:"hidden",background:"#000",minHeight:260}}>
            <div id={containerId} style={{width:"100%"}}/>
            {!ready && (
              <div style={{
                position:"absolute",inset:0,display:"flex",alignItems:"center",
                justifyContent:"center",color:"#fff",fontSize:13,
              }}>กำลังเปิดกล้อง…</div>
            )}
          </div>
        )}

        {lastSku && (
          <div style={{
            marginTop:12,padding:"8px 14px",background:"#e8f5e9",borderRadius:8,
            fontSize:13,fontWeight:700,color:"var(--g-700)",textAlign:"center",
          }}>
            ✓ สแกนได้: {lastSku}
          </div>
        )}
        <div style={{marginTop:10,fontSize:11,color:"var(--muted)",textAlign:"center"}}>
          สแกนสำเร็จแล้วกล้องจะปิดอัตโนมัติ · รองรับ iPhone/Android/PC
        </div>
      </div>
    </div>
  );
}

// ─── Reusable ScanButton ───
function ScanButton({ onScan, continuous = false, size = 36, style: extraStyle }) {
  const [open, setOpen] = uS(false);
  const handleDetected = (sku) => {
    onScan(sku.trim().toUpperCase());
    if (!continuous) setOpen(false);
  };
  const iconSize = Math.round(size * 0.52);
  return (
    <>
      <button onClick={() => setOpen(true)} title="สแกน Barcode / QR Code" style={{
        width:size, height:size, borderRadius:8,
        border:"1.5px solid var(--bdr)", background:"#fff",
        cursor:"pointer", display:"flex", alignItems:"center",
        justifyContent:"center", color:"var(--g-700)",
        flexShrink:0, ...extraStyle,
      }}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
             strokeLinecap="round" strokeLinejoin="round"
             style={{width:iconSize,height:iconSize}}>
          <path d="M4 8 V4 H8"/><path d="M16 4 H20 V8"/>
          <path d="M20 16 V20 H16"/><path d="M8 20 H4 V16"/>
          <path d="M3 12 H21"/>
        </svg>
      </button>
      {open && <QRScanModal onDetected={handleDetected} onClose={() => setOpen(false)}/>}
    </>
  );
}

// ─── sync front store data ───
// ⚠️ เดิมฟังก์ชันนี้ `await dmjFetch(...)` แล้ว **คืน success:true ทุกครั้ง** โดยไม่เคยอ่านคำตอบเลย
//    → GAS ล่ม/ลิงก์หมดอายุ (ตอบหน้า HTML กลับมา) fetch ก็ไม่ throw หน้าจอจึงขึ้น
//    "✅ บันทึกหน้าร้าน N ชิ้น เข้าระบบ + ZORT แล้ว" ทั้งที่ไม่มีอะไรถูกบันทึกจริง — ยอดที่พนักงาน
//    อุตส่าห์นับหายเงียบ ๆ · ตอนนี้อ่านคำตอบจริงผ่าน dmjJson แล้ว (แนวเดียวกับ syncXxx ตัวอื่น)
async function syncFrontStoreData(entries) {
  if (!SHEET_DEPLOY_URL) { console.warn("SHEET_DEPLOY_URL not set"); return { success: false, error: "ไม่พบ URL" }; }
  try {
    const res = await dmjFetch(SHEET_DEPLOY_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        updateFrontStore: true,
        datetime: new Date().toLocaleString("th-TH", { timeZone: "Asia/Bangkok" }),
        entries,
        actor: window._currentUser || sessionStorage.getItem("dmj_role") || "พนักงาน",
      }),
    });
    const d = await dmjJson(res);
    if (d && d.success === false) return { success: false, error: d.error || "บันทึกไม่สำเร็จ" };
    return { success: true, data: d && d.data };
  } catch (err) { return { success: false, error: dmjErrText(err) }; }
}

// ─── ล้างค่านับหน้าร้านเก่าที่ไม่ตรงกับระบบ (ไม่แตะสต็อก/ZORT) ───
async function syncClearFrontStoreChecks(skus) {
  if (!SHEET_DEPLOY_URL) { console.warn("SHEET_DEPLOY_URL not set"); return { success: false, error: "ไม่พบ URL" }; }
  try {
    const res = await dmjFetch(SHEET_DEPLOY_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        clearFrontStoreChecks: true,
        skus,
        actor: window._currentUser || sessionStorage.getItem("dmj_role") || "พนักงาน",
      }),
    });
    const d = await dmjJson(res);
    if (d && d.success === false) return { success: false, error: d.error || "ล้างไม่สำเร็จ" };
    return { success: true, cleared: d && d.data ? d.data.cleared : undefined };
  } catch (err) { return { success: false, error: dmjErrText(err) }; }
}

// ─── เพิ่มสินค้าใหม่เข้า ZORT ───
async function syncAddProduct(product) {
  if (!SHEET_DEPLOY_URL) { console.warn("SHEET_DEPLOY_URL not set"); return { success: false, error: "ไม่พบ URL" }; }
  try {
    const res = await dmjFetch(SHEET_DEPLOY_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        addNewProduct: true,
        product,
        actor: window._currentUser || sessionStorage.getItem("dmj_role") || "พนักงาน",
      }),
    });
    return await dmjJson(res); // { success, data } | { success:false, error }
  } catch (err) { return { success: false, error: dmjErrText(err) }; }
}

// ─── ซื้อสินค้าเข้า/เติมสต็อก → สร้าง PO จริงใน ZORT ───
// purchase = { supplier, warehousecode, date, items:[{sku,name,qty,unitPrice}] }
async function syncPurchaseIn(purchase) {
  if (!SHEET_DEPLOY_URL) return { success: false, error: "ไม่พบ URL" };
  try {
    const res = await dmjFetch(SHEET_DEPLOY_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        addPurchaseIn: true,
        purchase,
        actor: window._currentUser || sessionStorage.getItem("dmj_role") || "พนักงาน",
      }),
    });
    return await dmjJson(res);
  } catch (err) { return { success: false, error: dmjErrText(err) }; }
}

// ดึงรูปเฉพาะ SKU เดียวจาก ZORT (หลังอัปรูปในแอป ZORT) → คืน { success, data:{imageUrl} }
async function syncFetchProductImage(sku) {
  if (!SHEET_DEPLOY_URL) return { success: false, error: "ไม่พบ URL" };
  try {
    const res = await dmjFetch(SHEET_DEPLOY_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ fetchProductImage: true, sku }),
    });
    return await dmjJson(res);
  } catch (err) { return { success: false, error: dmjErrText(err) }; }
}

// เช็ค SKU ซ้ำฝั่ง server (authoritative) ก่อนกดบันทึก
async function checkSkuExistsRemote(sku) {
  if (!SHEET_DEPLOY_URL) return { success: false };
  try {
    const res = await dmjFetch(SHEET_DEPLOY_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ checkSkuExists: true, sku }),
    });
    return await dmjJson(res);
  } catch (err) { return { success: false, error: dmjErrText(err) }; }
}

// ── ย่อรูปก่อนส่ง — กัน payload ใหญ่จน GAS timeout (ตั้งใจให้ ~60-120KB) ──
//    self-contained ในไฟล์นี้ (ไม่พึ่ง attShrinkImage ของ views-attendance.jsx ที่โหลดทีหลัง)
function productShrinkImage(file, maxW) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("อ่านไฟล์รูปไม่สำเร็จ"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("เปิดรูปไม่สำเร็จ"));
      img.onload = () => {
        try {
          const w = Math.min(maxW || 800, img.width || (maxW || 800));
          const h = Math.round((img.height || w) * (w / (img.width || w)));
          const c = document.createElement("canvas");
          c.width = w; c.height = h;
          c.getContext("2d").drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL("image/jpeg", 0.72));
        } catch (e) { reject(e); }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// อัปรูปชั่วคราวให้สินค้า (ใหม่/ที่ยังไม่มีรูป) → เก็บ Drive ฝั่ง GAS · คืน { success, data:{imageUrl} }
async function syncUploadProductPhoto(sku, photoBase64) {
  if (!SHEET_DEPLOY_URL) return { success: false, error: "ไม่พบ URL" };
  try {
    const res = await dmjFetch(SHEET_DEPLOY_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        uploadProductPhoto: true, sku, photoBase64,
        actor: window._currentUser || sessionStorage.getItem("dmj_role") || "พนักงาน",
      }),
    });
    return await dmjJson(res);
  } catch (err) { return { success: false, error: dmjErrText(err) }; }
}

// ═══════════════════════════════════════════════════════════════════════════
// PHASE C — ADD PRODUCT TWO-TRACK (Work 8 · D05/D07/D08/D09/D11)
// ───────────────────────────────────────────────────────────────────────────
// เส้นทางใหม่ที่ขับด้วย Product Registry — พนักงาน "ไม่พิมพ์ Prefix/Model/Variant
// code ดิบ" อีกต่อไป · ระบบจอง Model ฝั่ง ERP (reserveForm · D05) · Variant เลือก
// เป็น "ค่าที่อ่านได้" แล้ว map เป็นรหัส · SAFE ROLLOUT: ทั้งก้อนนี้จะเงียบสนิท
// (dispatcher เรนเดอร์ LegacyAddProductView แทน) เมื่อ registry ยัง OFF
// ⚠️ ไม่แตะ SKU/Barcode เดิม · สร้างสินค้าจริงผ่าน syncAddProduct (addNewProduct)
//    เส้นทาง ZORT เดิมเป๊ะ (barcode=sku · D01) — Phase C แค่ "ประกอบ SKU ให้ถูกที่มา"
// ═══════════════════════════════════════════════════════════════════════════

// ── sync helpers (POST ผ่าน dmjFetch → อ่านด้วย dmjJson เสมอ · บทเรียนข้อ 13) ──
async function syncListRegistry_(action) {
  if (!SHEET_DEPLOY_URL) return { success: false, error: "ไม่พบ URL" };
  try {
    const res = await dmjFetch(SHEET_DEPLOY_URL, {
      method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action }),
    });
    return await dmjJson(res);
  } catch (err) { return { success: false, error: dmjErrText(err) }; }
}
async function syncListPrefixRegistry()  { return syncListRegistry_("listPrefixRegistry"); }
async function syncListFamilyRegistry()  { return syncListRegistry_("listFamilyRegistry"); }
async function syncListFormRegistry()    { return syncListRegistry_("listFormRegistry"); }
async function syncListVariantRegistry() { return syncListRegistry_("listVariantRegistry"); }

async function syncPostRegistry_(payload) {
  if (!SHEET_DEPLOY_URL) return { success: false, error: "ไม่พบ URL" };
  try {
    const res = await dmjFetch(SHEET_DEPLOY_URL, {
      method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(Object.assign(
        { actor: window._currentUser || sessionStorage.getItem("dmj_role") || "พนักงาน" }, payload)),
    });
    return await dmjJson(res);
  } catch (err) { return { success: false, error: dmjErrText(err) }; }
}
async function syncSavePrefixRegistry(o)  { return syncPostRegistry_(Object.assign({ action: "savePrefixRegistry" }, o)); }
async function syncSaveFamilyRegistry(o)  { return syncPostRegistry_(Object.assign({ action: "saveFamilyRegistry" }, o)); }
async function syncSaveVariantRegistry(o) { return syncPostRegistry_(Object.assign({ action: "saveVariantRegistry" }, o)); }
// reserveForm — จองแบบ+เลข Model (idempotent ด้วย formReqId) → { formId, prefix, model, axis, ... }
async function syncReserveForm(o) { return syncPostRegistry_(Object.assign({ action: "reserveForm" }, o)); }

// ── pure client helpers (เทสต์ eval จากไฟล์นี้ตรง ๆ · mirror .gs) ──
// ประกอบ SKU จาก prefix + variantCode + model (grammar D05) — ไม่ครบ → ""  (mirror composeSku_)
function registryComposeSku(prefix, variantCode, model) {
  const p = String(prefix || "").trim().toUpperCase();
  let v = String(variantCode || "").trim(); if (/^\d$/.test(v)) v = "0" + v;
  const m = String(model || "").trim();
  if (!/^[A-Z]{1,3}$/.test(p) || !/^\d{2}$/.test(v) || !/^\d{3}$/.test(m)) return "";
  return p + v + m;
}
// variant code ที่แบบ (prefix+model) นี้ "มีสินค้าจริงอยู่แล้ว" — กันสร้างซ้ำใน Track 2
function registryTakenVariants(products, prefix, model) {
  const pfx = String(prefix || "").trim().toUpperCase();
  const mdl = String(model || "").trim();
  const s = new Set();
  (products || []).forEach(p => {
    const q = parseSkuParts(p && p.sku);
    if (q && q.prefix === pfx && q.model === mdl) s.add(q.variant);
  });
  return s;
}
// ตัวเลือก Variant ที่ "อ่านได้" ต่อ axis — จากทะเบียน Variant (ACTIVE เท่านั้น) · axis NONE = ไม่มี
function registryVariantOptions(variants, axis) {
  const ax = String(axis || "NONE").trim().toUpperCase();
  if (ax === "NONE") return [];
  const list = (variants && variants[ax]) || [];
  return list.filter(v => (v.status || "ACTIVE").toUpperCase() === "ACTIVE");
}
const REGISTRY_AXIS_LABEL = { COLOR: "สี", SIZE: "ขนาด", MATERIAL: "วัสดุ", STYLE: "ลาย/แบบ", NONE: "ไม่มี (สินค้าเดียว)" };
const REGISTRY_NONE_VARIANT = "00";   // axis NONE → variant code คงที่ "00" (grammar ต้องมี 2 หลัก)

// ── RegistryAdminPanel — จัดการทะเบียน (Owner/Admin เท่านั้น · D06 governance) ──
function RegistryAdminPanel({ reg, onChanged, showToast, onClose }) {
  const [tab, setTab] = uS("prefix");     // prefix | family | variant
  const [busy, setBusy] = uS(false);
  // Prefix form
  const [pfx, setPfx] = uS(""); const [pfxStatus, setPfxStatus] = uS("ACTIVE"); const [pfxLabel, setPfxLabel] = uS("");
  // Family form
  const [famName, setFamName] = uS("");
  // Variant form
  const [vAxis, setVAxis] = uS("COLOR"); const [vCode, setVCode] = uS(""); const [vLabel, setVLabel] = uS("");

  const inp = { width: "100%", padding: "10px 12px", borderRadius: 9, border: "1.5px solid var(--bdr)",
                fontSize: 14, fontFamily: "inherit", background: "#fff", boxSizing: "border-box", minWidth: 0 };
  const lbl = { fontSize: 12, fontWeight: 700, color: "var(--muted)", marginBottom: 4, display: "block" };

  const savePrefix = async () => {
    const p = pfx.trim().toUpperCase();
    if (!/^[A-Z]{1,3}$/.test(p)) { showToast("error", "Prefix ต้องเป็นตัวอักษร A-Z 1-3 ตัว", "❌", 4000); return; }
    if (p === "L" && pfxStatus === "ACTIVE") { showToast("error", "L ถูกแช่แข็ง (FREEZE) — ตั้ง ACTIVE ไม่ได้", "🔒", 5000); return; }
    setBusy(true);
    const r = await syncSavePrefixRegistry({ prefix: p, status: pfxStatus, label: pfxLabel.trim() });
    setBusy(false);
    if (r && r.success) { showToast("success", `บันทึก Prefix ${p} แล้ว`, "✅", 3500); setPfx(""); setPfxLabel(""); onChanged && onChanged(); }
    else showToast("error", (r && r.error) || "บันทึกไม่สำเร็จ", "❌", 5000);
  };
  const saveFamily = async () => {
    if (!famName.trim()) { showToast("error", "กรุณาระบุชื่อ Family", "❌", 3500); return; }
    setBusy(true);
    const r = await syncSaveFamilyRegistry({ name: famName.trim() });
    setBusy(false);
    if (r && r.success) { showToast("success", "บันทึก Family แล้ว", "✅", 3500); setFamName(""); onChanged && onChanged(); }
    else showToast("error", (r && r.error) || "บันทึกไม่สำเร็จ", "❌", 5000);
  };
  const saveVariant = async () => {
    const c = vCode.trim();
    if (!/^\d{2}$/.test(c)) { showToast("error", "รหัส Variant ต้องเป็นเลข 2 หลัก", "❌", 3500); return; }
    if (!vLabel.trim()) { showToast("error", "กรุณาระบุชื่อที่อ่านได้", "❌", 3500); return; }
    setBusy(true);
    const r = await syncSaveVariantRegistry({ axis: vAxis, code: c, label: vLabel.trim() });
    setBusy(false);
    if (r && r.success) { showToast("success", `บันทึก ${REGISTRY_AXIS_LABEL[vAxis] || vAxis} ${c} แล้ว`, "✅", 3500); setVCode(""); setVLabel(""); onChanged && onChanged(); }
    else showToast("error", (r && r.error) || "บันทึกไม่สำเร็จ", "❌", 5000);
  };

  const prefixes = (reg.prefixes || []);
  const families = (reg.families || []);
  const vOpts = ((reg.variants || {})[vAxis] || []);

  return (
    <Card padding={true}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <div style={{ fontSize: 15, fontWeight: 800 }}>⚙️ จัดการทะเบียนสินค้า (ผู้ดูแล)</div>
        <button type="button" onClick={onClose}
          style={{ border: "none", background: "transparent", cursor: "pointer", fontSize: 14, fontWeight: 700, color: "var(--muted)", fontFamily: "inherit" }}>✕ ปิด</button>
      </div>
      <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
        {[{ v: "prefix", l: "🔤 Prefix" }, { v: "family", l: "🏷️ Family" }, { v: "variant", l: "🎨 Variant" }].map(o => (
          <button key={o.v} type="button" onClick={() => setTab(o.v)}
            style={{ flex: 1, minHeight: 42, borderRadius: 9, cursor: "pointer", fontSize: 13, fontWeight: 700, fontFamily: "inherit",
                     border: "1.5px solid " + (tab === o.v ? "var(--g-500)" : "var(--bdr)"),
                     background: tab === o.v ? "var(--g-50)" : "#fff", color: tab === o.v ? "var(--g-700)" : "var(--text)" }}>{o.l}</button>
        ))}
      </div>

      {tab === "prefix" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>Prefix = ประเภทสินค้า (OL=มะกอก, R=กุหลาบ) · ต้อง ACTIVE ถึงใช้สร้างของใหม่ได้ · L แช่แข็งถาวร</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {prefixes.map(p => (
              <span key={p.prefix} style={{ fontSize: 12, fontWeight: 700, padding: "5px 10px", borderRadius: 999,
                border: "1.5px solid " + (p.status === "ACTIVE" ? "var(--g-500)" : "#f59e0b"),
                background: p.status === "ACTIVE" ? "var(--g-50)" : "#fffbeb",
                color: p.status === "ACTIVE" ? "var(--g-700)" : "#b45309" }}>
                {p.prefix} · {p.status === "ACTIVE" ? "ใช้ได้" : "แช่แข็ง"}{p.label ? " · " + p.label : ""}
              </span>
            ))}
            {prefixes.length === 0 && <span style={{ fontSize: 12, color: "var(--muted)" }}>ยังไม่มี Prefix</span>}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 90px", minWidth: 0 }}><label style={lbl}>Prefix</label>
              <input style={inp} value={pfx} onChange={e => setPfx(e.target.value.toUpperCase())} maxLength={3} placeholder="เช่น OL" /></div>
            <div style={{ flex: "1 1 110px", minWidth: 0 }}><label style={lbl}>สถานะ</label>
              <select style={inp} value={pfxStatus} onChange={e => setPfxStatus(e.target.value)}>
                <option value="ACTIVE">ACTIVE (ใช้ได้)</option><option value="FROZEN">FROZEN (แช่แข็ง)</option></select></div>
          </div>
          <div><label style={lbl}>ชื่อกำกับ (ไม่บังคับ)</label>
            <input style={inp} value={pfxLabel} onChange={e => setPfxLabel(e.target.value)} placeholder="เช่น มะกอก" /></div>
          <button type="button" onClick={savePrefix} disabled={busy}
            style={{ minHeight: 46, borderRadius: 10, border: "none", cursor: busy ? "default" : "pointer", fontSize: 14, fontWeight: 800,
                     fontFamily: "inherit", background: "var(--g-600)", color: "#fff", opacity: busy ? 0.6 : 1 }}>💾 บันทึก Prefix</button>
        </div>
      )}

      {tab === "family" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>Business Family = กลุ่มธุรกิจ/ตระกูลสินค้า (ไม่บังคับผูกกับสินค้า)</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {families.map(f => (
              <span key={f.familyId} style={{ fontSize: 12, fontWeight: 700, padding: "5px 10px", borderRadius: 999,
                border: "1.5px solid var(--bdr)", background: "#f8fafc", color: "var(--text)" }}>{f.name}</span>
            ))}
            {families.length === 0 && <span style={{ fontSize: 12, color: "var(--muted)" }}>ยังไม่มี Family</span>}
          </div>
          <div><label style={lbl}>ชื่อ Family ใหม่</label>
            <input style={inp} value={famName} onChange={e => setFamName(e.target.value)} placeholder="เช่น ดอกไม้ประดิษฐ์" /></div>
          <button type="button" onClick={saveFamily} disabled={busy}
            style={{ minHeight: 46, borderRadius: 10, border: "none", cursor: busy ? "default" : "pointer", fontSize: 14, fontWeight: 800,
                     fontFamily: "inherit", background: "var(--g-600)", color: "#fff", opacity: busy ? 0.6 : 1 }}>💾 บันทึก Family</button>
        </div>
      )}

      {tab === "variant" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>ค่า Variant ที่ "อ่านได้" ต่อชนิด (สี/ขนาด/วัสดุ/ลาย) → map เป็นรหัส 2 หลัก · สี seed มาแล้ว 99 รหัส</div>
          <div><label style={lbl}>ชนิด (axis)</label>
            <select style={inp} value={vAxis} onChange={e => setVAxis(e.target.value)}>
              {["COLOR", "SIZE", "MATERIAL", "STYLE"].map(a => <option key={a} value={a}>{REGISTRY_AXIS_LABEL[a]} ({a})</option>)}</select></div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, maxHeight: 150, overflowY: "auto" }}>
            {vOpts.map(v => (
              <span key={v.code} style={{ fontSize: 11.5, fontWeight: 600, padding: "4px 8px", borderRadius: 8,
                border: "1px solid var(--bdr)", background: "#f8fafc" }}>{v.code} {v.label}</span>
            ))}
            {vOpts.length === 0 && <span style={{ fontSize: 12, color: "var(--muted)" }}>ยังไม่มีค่าในชนิดนี้</span>}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <div style={{ flex: "0 0 90px" }}><label style={lbl}>รหัส 2 หลัก</label>
              <input style={inp} value={vCode} onChange={e => setVCode(e.target.value.replace(/\D/g, "").slice(0, 2))} placeholder="เช่น 01" /></div>
            <div style={{ flex: 1, minWidth: 0 }}><label style={lbl}>ชื่อที่อ่านได้</label>
              <input style={inp} value={vLabel} onChange={e => setVLabel(e.target.value)} placeholder="เช่น แดง / เล็ก" /></div>
          </div>
          <button type="button" onClick={saveVariant} disabled={busy}
            style={{ minHeight: 46, borderRadius: 10, border: "none", cursor: busy ? "default" : "pointer", fontSize: 14, fontWeight: 800,
                     fontFamily: "inherit", background: "var(--g-600)", color: "#fff", opacity: busy ? 0.6 : 1 }}>💾 บันทึก Variant</button>
        </div>
      )}
    </Card>
  );
}

// ── RegistryAddProduct — ฟอร์มเพิ่มสินค้าใหม่ 2 เส้นทาง (Track 1 แบบใหม่ · Track 2 สีใหม่) ──
function RegistryAddProduct({ data, reg, onAdded, showToast, reloadRegistries }) {
  const products = data.products || [];
  const isAdmin = !!(reg.me && reg.me.admin);
  const [showAdmin, setShowAdmin] = uS(false);
  const [topMode, setTopMode] = uS("add");      // "add"=เพิ่มสินค้าใหม่ · "buy"=ซื้อเข้า/เติมสต็อก (คงของเดิม)
  const [track, setTrack] = uS("new");          // "new" = Track 1 · "variant" = Track 2

  // ── Track 1 — ข้อมูลแบบ (Form) ──
  const activePrefixes = uM(() => (reg.prefixes || []).filter(p => p.status === "ACTIVE"), [reg.prefixes]);
  const [t1Prefix, setT1Prefix] = uS("");
  const [t1BaseName, setT1BaseName] = uS("");
  const [t1Category, setT1Category] = uS("");
  const [t1Axis, setT1Axis] = uS("COLOR");
  const [t1FamilyId, setT1FamilyId] = uS("");
  const [reserved, setReserved] = uS(null);      // { formId, prefix, model, axis, familyId, baseName }
  const [reserving, setReserving] = uS(false);
  const reqIdRef = React.useRef("");             // idempotency — คงที่ตลอดการลองใหม่ครั้งเดียวกัน

  // ── Track 2 — เลือกแบบเดิม ──
  const [formSearch, setFormSearch] = uS("");
  const [selForm, setSelForm] = uS(null);        // form object จากทะเบียน

  // ── ช่องสินค้า (ใช้ร่วมทั้ง 2 track) ──
  const [variantCode, setVariantCode] = uS("");  // "" = ยังไม่เลือก (axis NONE จะ set เป็น "00")
  const [variantSearch, setVariantSearch] = uS("");
  const [name, setName] = uS("");
  const [price, setPrice] = uS("");
  const [qty, setQty] = uS("");
  const [supplier, setSupplier] = uS("");
  const [wh, setWh] = uS("W0002");
  const [photo, setPhoto] = uS(""); const [photoBusy, setPhotoBusy] = uS(false);
  const photoInputRef = React.useRef(null);
  const [saving, setSaving] = uS(false);

  const allCats = uM(() => {
    const cnt = {};
    products.forEach(p => {
      const c = (p.category || p.cat || "").trim();
      if (c && c !== "ไม่มีรหัสสินค้า" && !c.includes("Made to Order")) cnt[c] = (cnt[c] || 0) + 1;
    });
    return Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
  }, [products]);
  const allSuppliers = uM(() => {
    const cnt = {};
    products.forEach(p => { const v = (p.lastSupplier || p.vendor || "").trim(); if (v) cnt[v] = (cnt[v] || 0) + 1; });
    return Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
  }, [products]);

  // แบบที่กำลังใช้อยู่ (จองแล้ว หรือ เลือกจากทะเบียน) → prefix/model/axis/baseName/category/family
  const activeForm = track === "new" ? reserved : selForm;
  const axis = activeForm ? (activeForm.axis || "NONE") : t1Axis;
  const variantOpts = uM(() => registryVariantOptions(reg.variants, axis), [reg.variants, axis]);
  const variantOptsFiltered = uM(() => {
    const q = variantSearch.trim().toLowerCase();
    if (!q) return variantOpts;
    return variantOpts.filter(v => v.label.toLowerCase().includes(q) || v.code.includes(q));
  }, [variantOpts, variantSearch]);
  const variantLabel = uM(() => {
    const v = variantOpts.find(x => x.code === variantCode);
    return v ? v.label : "";
  }, [variantOpts, variantCode]);

  // variant ที่แบบนี้มีสินค้าจริงอยู่แล้ว (กันซ้ำ)
  const takenVariants = uM(() => activeForm ? registryTakenVariants(products, activeForm.prefix, activeForm.model) : new Set(),
    [products, activeForm]);

  // axis NONE → variant คงที่ "00" อัตโนมัติ
  uE(() => {
    if (axis === "NONE" && variantCode !== REGISTRY_NONE_VARIANT) setVariantCode(REGISTRY_NONE_VARIANT);
    if (axis !== "NONE" && variantCode === REGISTRY_NONE_VARIANT) setVariantCode("");
  }, [axis]); // eslint-disable-line

  const effVariant = axis === "NONE" ? REGISTRY_NONE_VARIANT : variantCode;
  const previewSku = activeForm ? registryComposeSku(activeForm.prefix, effVariant, activeForm.model) : "";
  const skuTaken = previewSku && (takenVariants.has(effVariant) ||
    products.some(p => String(p.sku || "").trim().toUpperCase() === previewSku));

  const RETAIL_MULT = 1.25;
  const wholesale = Number(price) || 0;
  const retailPrice = wholesale > 0 ? Math.round(wholesale * RETAIL_MULT * 100) / 100 : 0;
  const baseNm = activeForm ? (activeForm.baseName || "") : "";
  const composedName = [name.trim() || baseNm, variantLabel, wholesale > 0 ? String(wholesale) : ""].filter(Boolean).join(" ");
  const effCategory = (activeForm && activeForm.category) ? activeForm.category : t1Category;

  const inputStyle = { width: "100%", padding: "11px 13px", borderRadius: 10, border: "1.5px solid var(--bdr)",
                       fontSize: 15, fontFamily: "inherit", background: "#fff", boxSizing: "border-box", minWidth: 0 };
  const labelStyle = { fontSize: 13, fontWeight: 700, color: "var(--text)", marginBottom: 6, display: "block" };

  const canReserve = !reserving && /^[A-Z]{1,3}$/.test(t1Prefix) && t1BaseName.trim() !== "";
  const doReserve = async () => {
    if (!canReserve) return;
    if (!reqIdRef.current) reqIdRef.current = "form-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
    setReserving(true);
    const r = await syncReserveForm({
      prefix: t1Prefix, baseName: t1BaseName.trim(), category: t1Category.trim(),
      axis: t1Axis, familyId: t1FamilyId || "", formReqId: reqIdRef.current,
    });
    setReserving(false);
    if (r && r.success && r.data) {
      setReserved(r.data);
      setVariantCode(""); setVariantSearch("");
      showToast("success", `จองแบบสำเร็จ · รหัสรุ่น ${r.data.prefix}${r.data.model}`, "🔒", 4000);
    } else showToast("error", (r && r.error) || "จองแบบไม่สำเร็จ", "❌", 6000);
  };

  const pickPhoto = async (e) => {
    const file = e.target.files && e.target.files[0]; e.target.value = "";
    if (!file) return;
    setPhotoBusy(true);
    try { setPhoto(await productShrinkImage(file, 800)); }
    catch (err) { showToast("error", "เปิดรูปไม่สำเร็จ ลองใหม่", "❌", 4000); }
    setPhotoBusy(false);
  };

  const canCreate = !saving && !!activeForm && previewSku !== "" && !skuTaken &&
    composedName.trim() !== "" && effCategory.trim() !== "" && (axis === "NONE" || variantCode !== "");

  const doCreate = async () => {
    if (!canCreate) return;
    setSaving(true);
    const r = await syncAddProduct({
      sku: previewSku, name: composedName, sellprice: retailPrice, category: effCategory,
      qty: Math.max(0, Math.floor(Number(qty) || 0)), warehousecode: wh, supplier: supplier.trim(),
      photoBase64: photo || "",
    });
    setSaving(false);
    if (r && r.success) {
      showToast("success", `เพิ่มสินค้า ${previewSku} สำเร็จ 🎉`, "✅", 5000);
      // เคลียร์เฉพาะช่องสินค้า — คงแบบไว้ให้เพิ่ม variant ถัดไปต่อได้ทันที
      setName(""); setPrice(""); setQty(""); setPhoto("");
      if (axis !== "NONE") setVariantCode("");
      if (track === "new") setTrack("variant");   // Track 1 เสร็จ → พร้อมเพิ่มสีอื่นของแบบเดียวกัน
      if (track === "new" && reserved) setSelForm(reserved);
      onAdded && onAdded();
    } else showToast("error", (r && r.error) || "เพิ่มไม่สำเร็จ", "❌", 6000);
  };

  const startOverTrack1 = () => {
    setReserved(null); reqIdRef.current = "";
    setT1Prefix(""); setT1BaseName(""); setT1Category(""); setT1Axis("COLOR"); setT1FamilyId("");
    setVariantCode(""); setName(""); setPrice(""); setQty(""); setPhoto("");
  };

  const forms = (reg.forms || []);
  const formMatches = uM(() => {
    const q = formSearch.trim().toLowerCase();
    const toks = q ? q.split(/\s+/).filter(Boolean) : [];
    const out = [];
    for (const f of forms) {
      const hay = (f.prefix + f.model + " " + (f.baseName || "") + " " + (f.category || "")).toLowerCase();
      if (toks.length && !toks.every(tk => hay.includes(tk))) continue;
      if (f.status && f.status !== "ACTIVE") continue;
      out.push(f);
      if (out.length >= 20) break;
    }
    return out;
  }, [forms, formSearch]);

  const familyName = (id) => { const f = (reg.families || []).find(x => x.familyId === id); return f ? f.name : ""; };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 560, margin: "0 auto", width: "100%" }}>
      <div>
        <div style={{ fontSize: 17, fontWeight: 800 }}>
          {topMode === "add" ? "➕ เพิ่มสินค้าใหม่" : "📥 ซื้อสินค้าเข้า (เติมสต็อก)"}
          {topMode === "add" && <span style={{ fontSize: 12, color: "var(--g-600)", fontWeight: 700 }}> · ระบบทะเบียน</span>}
        </div>
        <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
          {topMode === "add"
            ? "ระบบจองรหัสรุ่นให้อัตโนมัติ · เลือกสี/ขนาดจากรายการ — ไม่ต้องพิมพ์รหัสเอง"
            : "เติมของสินค้าเดิม — สร้างใบสั่งซื้อจริงใน ZORT + รับเข้าคลังทันที"}
        </div>
      </div>

      {/* สลับโหมด: เพิ่มสินค้าใหม่ / ซื้อเข้า (คงพฤติกรรมเดิมของ Legacy) */}
      <div style={{ display: "flex", border: "1.5px solid var(--bdr)", borderRadius: 12, overflow: "hidden" }}>
        {[{ v: "add", l: "➕ เพิ่มสินค้าใหม่" }, { v: "buy", l: "📥 ซื้อเข้า/เติมสต็อก" }].map(o => (
          <button key={o.v} type="button" onClick={() => setTopMode(o.v)}
            style={{ flex: 1, minHeight: 48, border: "none", cursor: "pointer", fontSize: 14, fontWeight: 800, fontFamily: "inherit",
                     background: topMode === o.v ? "var(--g-600)" : "#fff", color: topMode === o.v ? "#fff" : "var(--muted)" }}>{o.l}</button>
        ))}
      </div>

      {topMode === "buy" && <PurchaseInPanel data={data} showToast={showToast} onDone={onAdded} />}

      {topMode === "add" && isAdmin && (
        <button type="button" onClick={() => setShowAdmin(s => !s)}
          style={{ alignSelf: "flex-start", minHeight: 40, padding: "6px 14px", borderRadius: 999, cursor: "pointer",
                   fontSize: 12.5, fontWeight: 700, fontFamily: "inherit", border: "1.5px solid var(--bdr)", background: "#fff", color: "var(--muted)" }}>
          {showAdmin ? "▾ ซ่อนการจัดการทะเบียน" : "⚙️ จัดการทะเบียน (Prefix/Family/Variant)"}
        </button>
      )}
      {topMode === "add" && isAdmin && showAdmin && (
        <RegistryAdminPanel reg={reg} showToast={showToast} onClose={() => setShowAdmin(false)}
          onChanged={() => reloadRegistries && reloadRegistries()} />
      )}

      {topMode === "add" && activePrefixes.length === 0 && (
        <Card padding={true}>
          <div style={{ fontSize: 14, fontWeight: 700, color: "#b45309" }}>⚠️ ยังไม่มี Prefix ที่ใช้งานได้</div>
          <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 6 }}>
            {isAdmin ? "กด \"⚙️ จัดการทะเบียน\" ด้านบน เพื่อเพิ่ม Prefix ที่ ACTIVE ก่อนสร้างสินค้า"
                     : "ให้ผู้ดูแล (เจ้าของ/แอดมิน) ตั้งค่า Prefix ให้ก่อน จึงจะเพิ่มสินค้าใหม่ได้"}
          </div>
        </Card>
      )}

      {topMode === "add" && activePrefixes.length > 0 && (
      <>
      {/* สลับ Track */}
      <div style={{ display: "flex", border: "1.5px solid var(--bdr)", borderRadius: 12, overflow: "hidden" }}>
        {[{ v: "new", l: "🆕 แบบใหม่" }, { v: "variant", l: "🎨 สี/ขนาดใหม่ของแบบเดิม" }].map(o => (
          <button key={o.v} type="button" onClick={() => setTrack(o.v)}
            style={{ flex: 1, minHeight: 48, border: "none", cursor: "pointer", fontSize: 13.5, fontWeight: 800, fontFamily: "inherit",
                     background: track === o.v ? "var(--g-600)" : "#fff", color: track === o.v ? "#fff" : "var(--muted)" }}>{o.l}</button>
        ))}
      </div>

      <Card padding={true}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

          {/* ── Track 1: สร้างแบบ + จองรุ่น ── */}
          {track === "new" && !reserved && (
            <>
              <div>
                <label style={labelStyle}>ประเภทสินค้า (Prefix) *</label>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {activePrefixes.map(p => (
                    <button key={p.prefix} type="button" onClick={() => setT1Prefix(p.prefix)}
                      data-reg-prefix={p.prefix}
                      style={{ minHeight: 42, padding: "6px 14px", borderRadius: 999, cursor: "pointer", fontSize: 13, fontWeight: 700, fontFamily: "inherit",
                               border: "1.5px solid " + (t1Prefix === p.prefix ? "var(--g-500)" : "var(--bdr)"),
                               background: t1Prefix === p.prefix ? "var(--g-50)" : "#fff", color: t1Prefix === p.prefix ? "var(--g-700)" : "var(--text)" }}>
                      {p.prefix}{p.label ? " · " + p.label : ""}</button>
                  ))}
                </div>
              </div>
              <div>
                <label style={labelStyle}>ชื่อแบบสินค้า *</label>
                <input style={inputStyle} value={t1BaseName} onChange={e => setT1BaseName(e.target.value)} placeholder="เช่น กุหลาบก้านยาว" />
              </div>
              <div>
                <label style={labelStyle}>หมวดหมู่</label>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                  {allCats.slice(0, 10).map(c => (
                    <button key={c} type="button" onClick={() => setT1Category(c)}
                      style={{ minHeight: 38, padding: "5px 11px", borderRadius: 999, cursor: "pointer", fontSize: 12, fontWeight: 600, fontFamily: "inherit",
                               border: "1.5px solid " + (t1Category === c ? "var(--g-500)" : "var(--bdr)"),
                               background: t1Category === c ? "var(--g-50)" : "#fff", color: t1Category === c ? "var(--g-700)" : "var(--text)" }}>{c}</button>
                  ))}
                </div>
                <input style={inputStyle} value={t1Category} onChange={e => setT1Category(e.target.value)} placeholder="…หรือพิมพ์หมวดใหม่" />
              </div>
              <div>
                <label style={labelStyle}>ชนิดของ Variant (แบบนี้แยกด้วยอะไร)</label>
                <select style={inputStyle} value={t1Axis} onChange={e => setT1Axis(e.target.value)}>
                  {["COLOR", "SIZE", "MATERIAL", "STYLE", "NONE"].map(a => <option key={a} value={a}>{REGISTRY_AXIS_LABEL[a]} ({a})</option>)}
                </select>
              </div>
              {(reg.families || []).length > 0 && (
                <div>
                  <label style={labelStyle}>Business Family <span style={{ fontWeight: 400, color: "var(--muted)" }}>(ไม่บังคับ)</span></label>
                  <select style={inputStyle} value={t1FamilyId} onChange={e => setT1FamilyId(e.target.value)}>
                    <option value="">— ไม่ระบุ —</option>
                    {(reg.families || []).map(f => <option key={f.familyId} value={f.familyId}>{f.name}</option>)}
                  </select>
                </div>
              )}
              <button type="button" onClick={doReserve} disabled={!canReserve}
                style={{ minHeight: 52, borderRadius: 12, border: "none", cursor: canReserve ? "pointer" : "default", fontSize: 15, fontWeight: 800,
                         fontFamily: "inherit", background: canReserve ? "var(--g-600)" : "#e5e7eb", color: canReserve ? "#fff" : "#9ca3af" }}>
                {reserving ? "กำลังจอง…" : "🔒 จองแบบ + เลขรุ่น ▸"}
              </button>
            </>
          )}

          {/* ── Track 2: เลือกแบบเดิม ── */}
          {track === "variant" && !selForm && (
            <>
              <div>
                <label style={labelStyle}>ค้นหาแบบสินค้าเดิม</label>
                <input style={inputStyle} value={formSearch} onChange={e => setFormSearch(e.target.value)} placeholder="🔍 ชื่อแบบ / รหัส / หมวด" />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 320, overflowY: "auto" }}>
                {formMatches.map(f => (
                  <button key={f.formId} type="button" onClick={() => { setSelForm(f); setVariantCode(""); setVariantSearch(""); }}
                    data-reg-form={f.formId}
                    style={{ textAlign: "left", padding: "10px 12px", borderRadius: 10, cursor: "pointer", fontFamily: "inherit",
                             border: "1.5px solid var(--bdr)", background: "#fff" }}>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{f.baseName || "(ไม่มีชื่อแบบ)"}</div>
                    <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                      รหัสรุ่น {f.prefix}{f.model} · {REGISTRY_AXIS_LABEL[f.axis] || f.axis}{f.category ? " · " + f.category : ""}{f.familyId ? " · " + familyName(f.familyId) : ""}
                    </div>
                  </button>
                ))}
                {formMatches.length === 0 && <div style={{ fontSize: 12.5, color: "var(--muted)", padding: 8 }}>
                  {forms.length === 0 ? "ยังไม่มีแบบสินค้าในทะเบียน — สร้างที่ \"แบบใหม่\" ก่อน" : "ไม่พบแบบที่ค้นหา"}</div>}
              </div>
            </>
          )}

          {/* ── ขั้นเลือก Variant + กรอกข้อมูลสินค้า (ใช้ร่วม) ── */}
          {activeForm && (
            <>
              <div style={{ background: "var(--g-50)", border: "1.5px solid var(--g-500)", borderRadius: 10, padding: "10px 12px" }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: "var(--g-700)" }}>
                  {track === "new" ? "🔒 จองแบบแล้ว" : "🎨 แบบเดิม"}: {activeForm.baseName || activeForm.formId}
                </div>
                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                  รหัสรุ่น {activeForm.prefix}{activeForm.model} · variant = {REGISTRY_AXIS_LABEL[axis] || axis}
                </div>
                <button type="button" onClick={() => { if (track === "new") startOverTrack1(); else { setSelForm(null); setVariantCode(""); } }}
                  style={{ marginTop: 8, border: "none", background: "transparent", cursor: "pointer", fontSize: 12, fontWeight: 700, color: "var(--muted)", fontFamily: "inherit", padding: 0 }}>
                  ↺ เปลี่ยนแบบ
                </button>
              </div>

              {axis !== "NONE" && (
                <div>
                  <label style={labelStyle}>เลือก{REGISTRY_AXIS_LABEL[axis] || "Variant"} *</label>
                  <input style={{ ...inputStyle, marginBottom: 8 }} value={variantSearch} onChange={e => setVariantSearch(e.target.value)}
                    placeholder={`🔍 ค้นหา${REGISTRY_AXIS_LABEL[axis] || ""}`} />
                  {variantOpts.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: "#b45309" }}>
                      ยังไม่มีค่า {REGISTRY_AXIS_LABEL[axis]} ในทะเบียน — {isAdmin ? "เพิ่มที่ \"จัดการทะเบียน\"" : "แจ้งผู้ดูแลเพิ่มก่อน"}
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, maxHeight: 200, overflowY: "auto" }}>
                      {variantOptsFiltered.map(v => {
                        const taken = takenVariants.has(v.code);
                        const sel = variantCode === v.code;
                        return (
                          <button key={v.code} type="button" disabled={taken}
                            onClick={() => setVariantCode(v.code)} data-reg-variant={v.code}
                            style={{ minHeight: 40, padding: "6px 12px", borderRadius: 999, cursor: taken ? "not-allowed" : "pointer",
                                     fontSize: 12.5, fontWeight: 600, fontFamily: "inherit",
                                     border: "1.5px solid " + (sel ? "var(--g-500)" : "var(--bdr)"),
                                     background: taken ? "#f3f4f6" : (sel ? "var(--g-50)" : "#fff"),
                                     color: taken ? "#9ca3af" : (sel ? "var(--g-700)" : "var(--text)"),
                                     textDecoration: taken ? "line-through" : "none" }}>
                            {v.label} <span style={{ opacity: 0.6 }}>({v.code})</span>{taken ? " ✓มีแล้ว" : ""}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label style={labelStyle}>ชื่อสินค้า <span style={{ fontWeight: 400, color: "var(--muted)" }}>(เว้นว่าง = ใช้ชื่อแบบ)</span></label>
                <input style={inputStyle} value={name} onChange={e => setName(e.target.value)} placeholder={baseNm} />
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <label style={labelStyle}>ราคาส่ง (บาท)</label>
                  <input style={inputStyle} type="number" inputMode="decimal" value={price}
                    onFocus={ev => ev.target.select()} onChange={e => setPrice(e.target.value)} placeholder="0" />
                  {retailPrice > 0 && <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 4 }}>ราคาขาย (ปลีก ×1.25) = {retailPrice}</div>}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <label style={labelStyle}>จำนวนเข้า</label>
                  <input style={inputStyle} type="number" inputMode="numeric" value={qty}
                    onFocus={ev => ev.target.select()} onChange={e => setQty(e.target.value)} placeholder="0" />
                </div>
              </div>
              <div>
                <label style={labelStyle}>คลังที่รับเข้า</label>
                <div style={{ display: "flex", gap: 8 }}>
                  {[{ v: "W0002", l: "🏭 คลังสาย5" }, { v: "W0001", l: "🏪 หน้าร้าน" }].map(o => (
                    <button key={o.v} type="button" onClick={() => setWh(o.v)}
                      style={{ flex: 1, minHeight: 44, borderRadius: 10, cursor: "pointer", fontSize: 13, fontWeight: 700, fontFamily: "inherit",
                               border: "1.5px solid " + (wh === o.v ? "var(--g-500)" : "var(--bdr)"),
                               background: wh === o.v ? "var(--g-50)" : "#fff", color: wh === o.v ? "var(--g-700)" : "var(--text)" }}>{o.l}</button>
                  ))}
                </div>
              </div>
              <div>
                <label style={labelStyle}>ซัพพลายเออร์ (TAG) <span style={{ fontWeight: 400, color: "var(--muted)" }}>(ไม่บังคับ)</span></label>
                <input style={inputStyle} value={supplier} onChange={e => setSupplier(e.target.value)} placeholder="เช่น GX2312" />
                {allSuppliers.length > 0 && (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                    {allSuppliers.slice(0, 6).map(s => (
                      <button key={s} type="button" onClick={() => setSupplier(s)}
                        style={{ fontSize: 11.5, padding: "4px 10px", borderRadius: 999, cursor: "pointer", fontFamily: "inherit",
                                 border: "1px solid var(--bdr)", background: "#f8fafc", color: "var(--muted)" }}>{s}</button>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label style={labelStyle}>รูปสินค้า <span style={{ fontWeight: 400, color: "var(--muted)" }}>(ไม่บังคับ)</span></label>
                <input ref={photoInputRef} type="file" accept="image/*" onChange={pickPhoto} style={{ display: "none" }} />
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <button type="button" onClick={() => photoInputRef.current && photoInputRef.current.click()} disabled={photoBusy}
                    style={{ minHeight: 44, padding: "0 16px", borderRadius: 10, cursor: "pointer", fontSize: 13, fontWeight: 700, fontFamily: "inherit",
                             border: "1.5px solid var(--bdr)", background: "#fff", color: "var(--text)" }}>
                    {photoBusy ? "กำลังเปิด…" : (photo ? "🔄 เปลี่ยนรูป" : "📷 ถ่าย/เลือกรูป")}</button>
                  {photo && <img src={photo} alt="" style={{ width: 48, height: 48, borderRadius: 8, objectFit: "cover" }} />}
                </div>
              </div>

              {/* Preview + Confirm (D11) */}
              <div style={{ background: "#f8fafc", border: "1.5px dashed var(--bdr)", borderRadius: 10, padding: "12px 14px" }}>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>รหัส SKU ที่จะสร้าง (= บาร์โค้ด)</div>
                <div data-reg-preview-sku style={{ fontSize: 22, fontWeight: 900, letterSpacing: 1, color: previewSku ? "var(--g-700)" : "#9ca3af" }}>
                  {previewSku || "— เลือก" + (axis === "NONE" ? "ข้อมูลให้ครบ" : REGISTRY_AXIS_LABEL[axis] || "variant") + " —"}
                </div>
                {composedName && <div style={{ fontSize: 13, marginTop: 4 }}>ชื่อ: <b>{composedName}</b></div>}
                {skuTaken && <div style={{ fontSize: 12.5, color: "#dc2626", fontWeight: 700, marginTop: 6 }}>⚠️ รหัสนี้มีสินค้าอยู่แล้ว — เลือก{REGISTRY_AXIS_LABEL[axis] || "variant"}อื่น</div>}
              </div>
              <button type="button" onClick={doCreate} disabled={!canCreate}
                style={{ minHeight: 54, borderRadius: 12, border: "none", cursor: canCreate ? "pointer" : "default", fontSize: 16, fontWeight: 800,
                         fontFamily: "inherit", background: canCreate ? "var(--g-600)" : "#e5e7eb", color: canCreate ? "#fff" : "#9ca3af" }}>
                {saving ? "กำลังสร้าง…" : "✅ สร้างสินค้า"}
              </button>
            </>
          )}
        </div>
      </Card>
      </>
      )}
    </div>
  );
}

// ─── AddProductView — dispatcher ───
// พนักงานใช้ "ฟอร์มเพิ่มสินค้าเดิม" (Legacy) เสมอ — เวิร์กโฟลว์ที่เรียนรู้กันมาแล้ว:
//   หา Prefix จากชื่อ/ชิปของสินค้าเดิม · จองเลข Model อัตโนมัติฝั่ง client · เลือกสีจากตาราง
//   มาตรฐาน 99 รหัส · เพิ่มสีใหม่ของแบบเดิมจาก "สินค้าจริง" · คิว batch 10 ตัว · SKU=barcode
// ── ระบบทะเบียน (Prefix/Family/Form/Variant Registry) + การจองรหัสฝั่ง ERP (reserveForm)
//    เป็น "โครงสร้างพื้นฐานหลังบ้าน/แอดมิน" ไม่ใช่ขั้นตอนที่พนักงานต้องทำหรือเห็น —
//    พนักงานไม่ต้องเลือก/สร้าง Prefix, ไม่ต้องสร้าง Family, ไม่ต้องเลือก Variant Axis,
//    ไม่ต้องกดจองแบบ · handler/ชีต/variant master ฝั่ง .gs ยังอยู่ครบ ทำงานเงียบ ๆ ได้
//    (RegistryAddProduct/RegistryAdminPanel คงไว้ในซอร์สแบบ dormant เผื่อทำหน้าแอดมินแยกภายหลัง —
//     ห้ามนำกลับมาเป็นเส้นทางของพนักงานโดยไม่มีการตัดสินใจใหม่จากเจ้าของ)
function AddProductView({ data, role, onAdded }) {
  return <LegacyAddProductView data={data} role={role} onAdded={onAdded} />;
}

// ─── LegacyAddProductView — ฟอร์มเพิ่มสินค้าใหม่ (client-side SKU builder เดิม) ───
// ✅ เส้นทางของพนักงานเสมอ — `AddProductView` ด้านบนเรนเดอร์ตัวนี้ทุกกรณี
//    (ระบบทะเบียน/reserveForm เป็นโครงสร้างหลังบ้าน ไม่แทนที่ฟอร์มนี้)
function LegacyAddProductView({ data, role, onAdded }) {
  const products = data.products || [];
  const [toast, showToast, hideToast] = useToast();
  const [topMode, setTopMode] = uS("add");   // "add"=เพิ่มสินค้าใหม่ · "buy"=ซื้อเข้า/เติมสต็อก

  // ── คิวเพิ่มสินค้าหลายตัวพร้อมกัน (batch สูงสุด 10) ──
  const MAX_BATCH = 10;
  const [queue, setQueue] = uS([]);   // [{ sku, name, sellprice, category, qty, warehousecode, supplier }]
  // รวม products จริง + ตัวที่พักในคิว → ใช้เช็ค SKU ซ้ำ/รันเลข Model ให้ไม่ชนกันเองในคิว
  const skuKnown = uM(
    () => products.concat(queue.map(q => ({ sku: q.sku, name: q.name, category: q.category }))),
    [products, queue]
  );
  // เซ็ตสำหรับวิเคราะห์รหัส (Model/Prefix/สี/แบบ) — ตัดหมวด "ไม่มีรหัสสินค้า"/MTO ออก
  //   (พวกนั้นไม่ใช่ SKU มาตรฐานของบริษัท ไม่ควรดันเลข Model เช่น L ควรอยู่ 263 ไม่ใช่ 999)
  //   หมายเหตุ: การเช็ค SKU ซ้ำ (skuSet) ยังใช้ skuKnown เต็ม กันชนรหัสจริงทุกกรณี
  const skuForCode = uM(
    () => skuKnown.filter(p => {
      const c = (p.category || p.cat || "").trim();
      return c !== "ไม่มีรหัสสินค้า" && !c.includes("Made to Order");
    }),
    [skuKnown]
  );

  // หมวดหมู่ที่มีอยู่ (ไม่รวม MTO/ไม่มีรหัส) เรียงตามความถี่
  const allCats = uM(() => {
    const cnt = {};
    products.forEach(p => {
      const c = (p.category || p.cat || "").trim();
      if (c && c !== "ไม่มีรหัสสินค้า" && !c.includes("Made to Order")) cnt[c] = (cnt[c] || 0) + 1;
    });
    return Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
  }, [products]);

  const skuSet = uM(() => {
    const s = new Set();
    skuKnown.forEach(p => { if (p.sku) s.add(String(p.sku).trim().toUpperCase()); });
    return s;
  }, [skuKnown]);

  // ซัพพลายเออร์ที่เคยใช้ (เรียงตามความถี่) — ใช้เป็นชิปแนะนำในฟอร์ม
  const allSuppliers = uM(() => {
    const cnt = {};
    products.forEach(p => {
      const v = (p.lastSupplier || p.vendor || "").trim();
      if (v) cnt[v] = (cnt[v] || 0) + 1;
    });
    return Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
  }, [products]);

  const [category, setCategory]   = uS("");
  const [catInput, setCatInput]   = uS("");   // พิมพ์หมวดใหม่
  // ── SKU builder ตาม business rule [Prefix][Variant 2 หลัก][Model 3 หลัก] ──
  const [skuMode, setSkuMode]       = uS("new");   // "new"=แบบใหม่ · "color"=สีใหม่ของแบบเดิม
  const [prefix, setPrefix]         = uS("");       // ตัวอักษรนำ (โหมดแบบใหม่)
  const [prefixNameSearch, setPrefixNameSearch] = uS(""); // พิมพ์ชื่อสินค้า → หา Prefix (เช่น มะกอก → OL)
  const [baseDesignSku, setBaseDesignSku] = uS(""); // SKU แบบเดิมที่เลือก (โหมดสีใหม่) — ล็อค prefix+model
  const [designSearch, setDesignSearch]   = uS(""); // ค้นหาแบบเดิม
  const [variantSrc, setVariantSrc] = uS("color");  // "color"=เลือกจากตารางสี · "manual"=พิมพ์เอง (ขนาด/ลำดับ)
  const [variantCode, setVariantCode] = uS("");     // Variant Code 2 หลัก (ผลลัพธ์)
  const [colorSearch, setColorSearch] = uS("");     // ค้นหาสีในตาราง
  // โหมดแบบใหม่: ล็อกเลข Model ไว้หลังเพิ่มสีแรก → เพิ่มสีอื่นของแบบเดียวกันต่อได้ (เลขไม่รันหนี)
  const [heldDesign, setHeldDesign] = uS(null);     // { prefix, model } | null
  const [name, setName]           = uS("");
  const [price, setPrice]         = uS("");
  const [qty, setQty]             = uS("");
  const [supplier, setSupplier]   = uS("");   // TAG ระบุซัพพลายเออร์ (ไม่บังคับ)
  const [wh, setWh]               = uS("W0002"); // default คลังสาย5
  const [saving, setSaving]       = uS(false);
  const [serverCheck, setServerCheck] = uS(null); // { checking, exists }
  const [photo, setPhoto]         = uS("");       // dataURL รูปที่ถ่าย/เลือก (ชั่วคราว) — ไม่บังคับ
  const [photoBusy, setPhotoBusy] = uS(false);
  const photoInputRef = React.useRef(null);

  const effectiveCat = catInput.trim() || category;

  // Prefix ที่เคยใช้ (แยกในหมวดที่เลือกก่อน) — ชิปเลือก Prefix โหมดแบบใหม่
  const prefixInfo = uM(() => {
    const cnt = {}, catCnt = {};
    skuForCode.forEach(p => {
      const m = String(p.sku || "").trim().toUpperCase().match(/^([A-Z]{1,3})\d/);
      if (!m) return;
      cnt[m[1]] = (cnt[m[1]] || 0) + 1;
      const c = (p.category || p.cat || "").trim();
      if (c && c === effectiveCat) catCnt[m[1]] = (catCnt[m[1]] || 0) + 1;
    });
    const inCat  = Object.keys(catCnt).sort((a, b) => catCnt[b] - catCnt[a]);
    const others = Object.keys(cnt).filter(p => !catCnt[p]).sort((a, b) => cnt[b] - cnt[a]);
    return { inCat, others };
  }, [skuForCode, effectiveCat]);

  // พิมพ์ชื่อสินค้า (เช่น "มะกอก") → หา Prefix จากสินค้าเดิมที่ชื่อคล้ายกัน (เช่น OL)
  //   ⚠️ หมวดหมู่คือตัวกรองอันดับแรกเสมอ — ค้นหาเฉพาะสินค้าในหมวดที่เลือกไว้ (effectiveCat) เท่านั้น
  //   "กุหลาบ" ในหมวดอื่นห้ามมาเป็นตัวกำหนด Prefix ของหมวดที่กำลังเพิ่มอยู่ (ยังไม่เลือกหมวด = ยังหา Prefix ไม่ได้)
  //   จับคู่ทุก token ในชื่อ · จัดกลุ่มตาม prefix · โชว์ตัวอย่างชื่อ + จำนวน เรียงจากที่ใช้บ่อยสุด
  const prefixByName = uM(() => {
    const q = prefixNameSearch.trim().toLowerCase();
    if (q.length < 2 || !effectiveCat) return [];
    const toks = q.split(/\s+/).filter(Boolean);
    const byPfx = {}; // prefix → { count, sample }
    skuForCode.forEach(p => {
      const c = (p.category || p.cat || "").trim();
      if (c !== effectiveCat) return;   // ข้ามหมวดอื่นเสมอ — ห้ามยืมชื่อจากหมวดอื่นมาแนะนำ Prefix
      const m = String(p.sku || "").trim().toUpperCase().match(/^([A-Z]{1,3})\d/);
      if (!m) return;
      const nm = String(p.name || "").toLowerCase();
      if (!toks.every(t => nm.includes(t))) return;
      const pfx = m[1];
      if (!byPfx[pfx]) byPfx[pfx] = { prefix: pfx, count: 0, sample: p.name || "" };
      byPfx[pfx].count++;
    });
    return Object.values(byPfx).sort((a, b) => b.count - a.count).slice(0, 6);
  }, [prefixNameSearch, skuForCode, effectiveCat]);

  // ข้อมูลแบบเดิมที่เลือก (โหมดสีใหม่) — prefix, model + variant/สีที่มีอยู่แล้ว (กันสร้างซ้ำ)
  const designInfo = uM(() => {
    const parts = parseSkuParts(baseDesignSku);
    if (!parts) return null;
    const taken = [];
    skuForCode.forEach(p => {
      const q = parseSkuParts(p.sku);
      if (q && q.prefix === parts.prefix && q.model === parts.model) {
        taken.push({ variant: q.variant, name: p.name || "", sku: String(p.sku).toUpperCase() });
      }
    });
    taken.sort((a, b) => a.variant.localeCompare(b.variant));
    return { prefix: parts.prefix, model: parts.model, taken };
  }, [baseDesignSku, skuForCode]);

  // ค้นหาแบบเดิม (โหมดสีใหม่) — เฉพาะ SKU รูปแบบมาตรฐาน, ยุบเป็น 1 รายการต่อแบบ (prefix+model)
  const designMatches = uM(() => {
    const q = designSearch.trim().toLowerCase();
    const toks = q ? q.split(/\s+/).filter(Boolean) : [];
    const seen = new Set(), out = [];
    for (const p of skuForCode) {
      const parts = parseSkuParts(p.sku);
      if (!parts) continue;
      const key = parts.prefix + parts.model;
      if (seen.has(key)) continue;
      const hay = String(p.sku).toLowerCase() + " " + String(p.name || "").toLowerCase();
      if (toks.length && !toks.every(t => hay.includes(t))) continue;
      seen.add(key);
      out.push({ key, sku: String(p.sku).toUpperCase(), name: p.name || "", prefix: parts.prefix, model: parts.model });
      if (out.length >= 12) break;
    }
    return out;
  }, [designSearch, skuForCode]);

  // ค้นหาสีในตารางมาตรฐาน
  const colorMatches = uM(() => {
    const q = colorSearch.trim().toLowerCase();
    if (!q) return VARIANT_COLOR_CODES;
    return VARIANT_COLOR_CODES.filter(c => c.name.toLowerCase().includes(q) || c.code.includes(q));
  }, [colorSearch]);

  // Model Number: แบบใหม่ = เลขถัดไปของ prefix (หรือเลขที่ล็อกไว้ถ้ากำลังเพิ่มสีของแบบใหม่)
  //              · สีใหม่ = คงเลขของแบบเดิม
  const newModelNext = uM(() => (skuMode === "new" ? nextModelForPrefix(prefix, skuForCode) : ""), [skuMode, prefix, skuForCode]);
  const effPrefix = skuMode === "color" ? (designInfo ? designInfo.prefix : "") : prefix.trim().toUpperCase();
  // ถ้าล็อกแบบไว้และ prefix ตรงกัน → ใช้เลข Model ที่ล็อก (เพิ่มสีอื่นของแบบเดียวกัน เลขไม่รันหนี)
  const held = (skuMode === "new" && heldDesign && heldDesign.prefix === effPrefix) ? heldDesign.model : null;
  const effModel  = skuMode === "color" ? (designInfo ? designInfo.model  : "") : (held || newModelNext);
  const variantCode2 = /^\d$/.test(variantCode) ? "0" + variantCode : variantCode;
  const assembledSku = (/^[A-Z]{1,3}$/.test(effPrefix) && /^\d{2}$/.test(variantCode2) && /^\d{3}$/.test(effModel))
    ? effPrefix + variantCode2 + effModel : "";

  // สี/variant ที่แบบนี้ (effPrefix+effModel) มีแล้ว — ใช้ disable ตัวเลือก + เตือนกันซ้ำ ทั้ง 2 โหมด
  const effTaken = uM(() => {
    if (!/^[A-Z]{1,3}$/.test(effPrefix) || !/^\d{3}$/.test(effModel)) return [];
    const out = [];
    skuForCode.forEach(p => {
      const q = parseSkuParts(p.sku);
      if (q && q.prefix === effPrefix && q.model === effModel) out.push(q.variant);
    });
    return out;
  }, [skuForCode, effPrefix, effModel]);
  const effTakenSet = uM(() => new Set(effTaken), [effTaken]);

  const skuUp = assembledSku;
  const dupLocal = skuUp !== "" && skuSet.has(skuUp);

  // เช็คซ้ำฝั่ง server แบบ debounce (กันเคสมีใน ZORT แต่ยังไม่ sync เข้าเครื่องนี้)
  uE(() => {
    if (!skuUp || dupLocal) { setServerCheck(null); return; }
    setServerCheck({ checking: true, exists: false });
    const t = setTimeout(async () => {
      const r = await checkSkuExistsRemote(skuUp);
      if (r && r.success && r.data) setServerCheck({ checking: false, exists: !!r.data.exists });
      else setServerCheck(null);
    }, 600);
    return () => clearTimeout(t);
  }, [skuUp, dupLocal]);

  const dupRemote = serverCheck && !serverCheck.checking && serverCheck.exists;
  const isDup = dupLocal || dupRemote;
  const canSave = !saving && skuUp !== "" && name.trim() !== "" && effectiveCat !== "" && !isDup && !(serverCheck && serverCheck.checking);

  // ── ราคา: กรอก "ราคาส่ง" → ช่องราคาขาย (sellprice) = ปลีก = ส่ง × 1.25 (ปัดจำนวนเต็ม) ──
  const RETAIL_MULT = 1.25;
  const wholesale = Number(price) || 0;
  // ราคาปลีก = ส่ง × 1.25 — ไม่ปัดเป็นจำนวนเต็ม (เก็บทศนิยม) · ปัดแค่ 2 ตำแหน่งกัน float เพี้ยน
  const retailPrice = wholesale > 0 ? Math.round(wholesale * RETAIL_MULT * 100) / 100 : 0;
  // ชื่อสีจากรหัส variant (เฉพาะโหมดเลือกจากตารางสี) — โหมดพิมพ์เอง (ขนาด/ลำดับ) ไม่มีชื่อสี
  const colorName = (variantSrc === "color") ? (VARIANT_CODE_TO_NAME[variantCode2] || "") : "";
  // ชื่อเต็มที่จะบันทึก = ชื่อ + สี + "ราคาส่ง" (เลขที่กรอก) เช่น "ยิปโซแห้ง เขียว 68"
  //   ⚠️ ตัวเลขในชื่อ = ราคาส่ง (ไม่ใช่ปลีก) · sellprice ที่บันทึกจริง = ปลีก (×1.25)
  const composedName = [name.trim(), colorName, wholesale > 0 ? String(wholesale) : ""]
    .filter(Boolean).join(" ");

  // สร้าง object สินค้าจากค่าในฟอร์มปัจจุบัน (name = ชื่อเต็มประกอบ, sellprice = ราคาปลีก)
  const buildCurrentProduct = () => ({
    sku: skuUp,
    name: composedName,
    sellprice: retailPrice,
    category: effectiveCat,
    qty: Math.max(0, Math.floor(Number(qty) || 0)),
    warehousecode: wh,
    supplier: supplier.trim(),
    photoBase64: photo || "",   // รูปชั่วคราว (ไม่บังคับ) — GAS เก็บ Drive → col D ชีต imageUrl
  });

  // เคลียร์เฉพาะช่องที่เปลี่ยนต่อรายการ (คงหมวด/โหมด/Prefix/แบบเดิม/คลัง/ซัพพลายเออร์ไว้)
  const resetItemFields = () => {
    setName(""); setPrice(""); setQty(""); setServerCheck(null);
    setVariantCode(""); setColorSearch(""); setPhoto("");
  };

  // ถ่าย/เลือกรูป → ย่อขนาดก่อนเก็บเป็น dataURL (ส่งไปกับ product ตอนบันทึก)
  const pickPhoto = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";   // ให้เลือกไฟล์เดิมซ้ำได้
    if (!file) return;
    setPhotoBusy(true);
    try { setPhoto(await productShrinkImage(file, 800)); }
    catch (err) { showToast("error", "เปิดรูปไม่สำเร็จ ลองใหม่อีกครั้ง", "❌", 4000); }
    setPhotoBusy(false);
  };

  const canQueue = canSave && queue.length < MAX_BATCH;

  // ➕ พักรายการปัจจุบันเข้าคิว (ยังไม่บันทึกจริง) — กรอกตัวถัดไปต่อได้
  const handleAddToQueue = () => {
    if (!canQueue) return;
    const product = buildCurrentProduct();
    const savedPrefix = effPrefix, savedModel = effModel;
    setQueue(qs => [...qs, product]);
    // โหมดแบบใหม่: ล็อกเลข Model → เพิ่มสีอื่นของแบบเดียวกันต่อได้ (เลขไม่รันหนี)
    if (skuMode === "new") setHeldDesign({ prefix: savedPrefix, model: savedModel });
    resetItemFields();
  };

  const removeFromQueue = (idx) => setQueue(qs => qs.filter((_, i) => i !== idx));

  // 💾 บันทึกทั้งหมด — รวมตัวที่กรอกค้างในฟอร์ม (ถ้า valid) เข้ากับคิว แล้วส่งทีละตัว
  //    ตัวไหนพลาด (SKU ซ้ำ/ZORT error) → ข้าม ทำตัวที่เหลือต่อ, เก็บตัวพลาดไว้ในคิวให้แก้
  const handleSaveAll = async () => {
    const items = [...queue];
    if (canSave) items.push(buildCurrentProduct());
    if (items.length === 0 || saving) return;
    setSaving(true);
    const ok = [], failed = [];
    for (const it of items) {
      const r = await syncAddProduct(it);
      if (r && r.success) ok.push(it);
      else failed.push({ item: it, error: (r && r.error) || "ไม่สำเร็จ" });
    }
    setSaving(false);
    setQueue(failed.map(f => f.item));   // เหลือเฉพาะตัวที่พลาด
    if (ok.length) { setHeldDesign(null); resetItemFields(); }
    if (failed.length === 0) {
      showToast("success", `เพิ่มสำเร็จ ${ok.length} รายการ 🎉`, "✅", 5000);
    } else if (ok.length === 0) {
      showToast("error", `เพิ่มไม่สำเร็จ — ${failed[0].item.sku}: ${failed[0].error}`, "❌", 6000);
    } else {
      showToast("warn", `สำเร็จ ${ok.length} · พลาด ${failed.length} (${failed.map(f => f.item.sku).join(", ")}) — ตัวที่พลาดยังอยู่ในรายการ`, "⚠️", 7000);
    }
    if (onAdded) onAdded();
  };

  const totalToSave = queue.length + (canSave ? 1 : 0);

  const inputStyle = {
    width: "100%", padding: "11px 13px", borderRadius: 10,
    border: "1.5px solid var(--bdr)", fontSize: 15, fontFamily: "inherit",
    background: "#fff", boxSizing: "border-box", minWidth: 0,
  };
  const labelStyle = { fontSize: 13, fontWeight: 700, color: "var(--text)", marginBottom: 6, display: "block" };

  return (
    <>
      <Toast toast={toast} onClose={hideToast} />
      <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 560, margin: "0 auto", width: "100%" }}>
        <div>
          <div style={{ fontSize: 17, fontWeight: 800 }}>
            {topMode === "add" ? "➕ เพิ่มสินค้าใหม่" : "📥 ซื้อสินค้าเข้า (เติมสต็อก)"}
          </div>
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
            {topMode === "add"
              ? "สร้างสินค้าใหม่เข้า ZORT — รหัส SKU ห้ามซ้ำ · หน่วย = ชิ้น"
              : "เติมของสินค้าเดิม — สร้างใบสั่งซื้อจริงใน ZORT + รับเข้าคลังทันที"}
          </div>
        </div>

        {/* สลับโหมด: เพิ่มสินค้าใหม่ / ซื้อเข้า */}
        <div style={{ display: "flex", border: "1.5px solid var(--bdr)", borderRadius: 12, overflow: "hidden" }}>
          {[{ v: "add", l: "➕ เพิ่มสินค้าใหม่" }, { v: "buy", l: "📥 ซื้อเข้า/เติมสต็อก" }].map(o => (
            <button key={o.v} type="button" onClick={() => setTopMode(o.v)}
              style={{
                flex: 1, minHeight: 48, border: "none", cursor: "pointer",
                fontSize: 14, fontWeight: 800, fontFamily: "inherit",
                background: topMode === o.v ? "var(--g-600)" : "#fff",
                color: topMode === o.v ? "#fff" : "var(--muted)",
              }}>{o.l}</button>
          ))}
        </div>

        {topMode === "buy" && (
          <PurchaseInPanel data={data} showToast={showToast} onDone={onAdded} />
        )}

        {topMode === "add" && (
        <Card padding={true}>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

            {/* หมวดหมู่ */}
            <div>
              <label style={labelStyle}>{t("หมวดหมู่ *")}</label>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                {allCats.slice(0, 12).map(c => (
                  <button key={c} type="button"
                    onClick={() => { setCategory(c); setCatInput(""); }}
                    style={{
                      minHeight: 40, padding: "6px 12px", borderRadius: 999, cursor: "pointer",
                      fontSize: 12.5, fontWeight: 600, fontFamily: "inherit",
                      border: "1.5px solid " + (effectiveCat === c ? "var(--g-500)" : "var(--bdr)"),
                      background: effectiveCat === c ? "var(--g-50)" : "#fff",
                      color: effectiveCat === c ? "var(--g-700)" : "var(--text)",
                    }}>{c}</button>
                ))}
              </div>
              <input type="text" placeholder={t("…หรือพิมพ์หมวดใหม่")}
                value={catInput}
                onChange={e => { setCatInput(e.target.value); setCategory(""); }}
                style={inputStyle} />
            </div>

            {/* SKU builder — ตาม business rule [Prefix][Variant 2 หลัก][Model 3 หลัก] */}
            <div>
              <label style={labelStyle}>
                รหัส SKU * <span style={{ fontWeight: 400, color: "var(--muted)" }}>(= บาร์โค้ด · สร้างตามมาตรฐานบริษัท)</span>
              </label>

              {/* โหมด: แบบใหม่ / สีใหม่ของแบบเดิม */}
              <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                {[{ v: "new", l: "🆕 แบบใหม่" }, { v: "color", l: "🎨 สีใหม่ของแบบเดิม" }].map(o => (
                  <button key={o.v} type="button" onClick={() => { setSkuMode(o.v); setVariantCode(""); setHeldDesign(null); }}
                    style={{
                      flex: 1, minHeight: 46, borderRadius: 10, cursor: "pointer",
                      fontSize: 13.5, fontWeight: 700, fontFamily: "inherit",
                      border: "1.5px solid " + (skuMode === o.v ? "var(--g-500)" : "var(--bdr)"),
                      background: skuMode === o.v ? "var(--g-50)" : "#fff",
                      color: skuMode === o.v ? "var(--g-700)" : "var(--text)",
                    }}>{o.l}</button>
                ))}
              </div>

              {/* ขั้น 1: Prefix (แบบใหม่) หรือ เลือกแบบเดิม (สีใหม่) */}
              {skuMode === "new" ? (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>
                    1) ตัวอักษรนำ (Prefix) — ประเภทสินค้า เช่น OL=มะกอก, R=กุหลาบ
                  </div>

                  {/* พิมพ์ชื่อสินค้า → หา Prefix จากของเดิมที่ชื่อคล้ายกัน */}
                  <input type="text" placeholder={`🔍 ${t("พิมพ์ชื่อสินค้าเพื่อหารหัส (เช่น มะกอก → OL)")}`}
                    value={prefixNameSearch} onChange={e => setPrefixNameSearch(e.target.value)}
                    style={{ ...inputStyle, marginBottom: 8 }} />
                  {prefixByName.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10,
                                  border: "1.5px solid var(--g-500)", borderRadius: 10, background: "var(--g-50)", padding: 6 }}>
                      {prefixByName.map(pb => (
                        <button key={pb.prefix} type="button"
                          onClick={() => { setPrefix(pb.prefix); setHeldDesign(null); setPrefixNameSearch(""); }}
                          style={{ display: "flex", alignItems: "center", gap: 8, textAlign: "left",
                                   background: "#fff", border: "1px solid var(--bdr)", borderRadius: 8,
                                   padding: "8px 10px", cursor: "pointer", fontFamily: "inherit", minHeight: 42 }}>
                          <span style={{ fontFamily: "monospace", fontWeight: 800, fontSize: 15, color: "var(--g-700)", flexShrink: 0 }}>{pb.prefix}</span>
                          <span style={{ flex: 1, minWidth: 0, fontSize: 12, color: "var(--muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {pb.sample} · {pb.count} รายการ
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  {prefixNameSearch.trim().length >= 2 && !effectiveCat && (
                    <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 10 }}>
                      ⚠️ เลือกหมวดหมู่ด้านบนก่อน — ระบบแนะนำ Prefix จากสินค้าในหมวดนั้นเท่านั้น
                    </div>
                  )}
                  {prefixNameSearch.trim().length >= 2 && effectiveCat && prefixByName.length === 0 && (
                    <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 10 }}>
                      ไม่พบสินค้าเดิมในหมวด “{effectiveCat}” ที่ชื่อคล้าย “{prefixNameSearch.trim()}” — ถ้าเป็นประเภทใหม่ เลือก/พิมพ์ Prefix เองด้านล่าง
                    </div>
                  )}

                  {(prefixInfo.inCat.length > 0 || prefixInfo.others.length > 0) && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                      {prefixInfo.inCat.map(px => (
                        <button key={px} type="button" onClick={() => { setPrefix(px); setHeldDesign(null); }}
                          style={{
                            minHeight: 40, padding: "6px 12px", borderRadius: 999, cursor: "pointer",
                            fontSize: 13, fontWeight: 700, fontFamily: "monospace",
                            border: "1.5px solid " + (prefix === px ? "var(--g-500)" : "var(--g-300)"),
                            background: prefix === px ? "var(--g-50)" : "var(--g-50)",
                            color: prefix === px ? "var(--g-700)" : "var(--g-600)",
                          }}>{px}</button>
                      ))}
                      {prefixInfo.others.slice(0, 8).map(px => (
                        <button key={px} type="button" onClick={() => { setPrefix(px); setHeldDesign(null); }}
                          style={{
                            minHeight: 40, padding: "6px 12px", borderRadius: 999, cursor: "pointer",
                            fontSize: 13, fontWeight: 700, fontFamily: "monospace",
                            border: "1.5px solid " + (prefix === px ? "var(--g-500)" : "var(--bdr)"),
                            background: prefix === px ? "var(--g-50)" : "#fff",
                            color: prefix === px ? "var(--g-700)" : "var(--text)",
                          }}>{px}</button>
                      ))}
                    </div>
                  )}
                  <input type="text" placeholder={t("พิมพ์ Prefix เช่น OL")}
                    value={prefix}
                    onChange={e => { setPrefix(e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3)); setHeldDesign(null); }}
                    style={{ ...inputStyle, fontFamily: "monospace", fontWeight: 700, maxWidth: 200 }} />
                  {/^[A-Z]{1,3}$/.test(prefix) && (
                    held ? (
                      <div style={{ marginTop: 8, padding: "8px 12px", borderRadius: 10, background: "#eff6ff", border: "1.5px solid #93c5fd",
                                    display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 12, color: "#1d4ed8", fontWeight: 600 }}>
                          🔒 กำลังเพิ่มสีของแบบใหม่ <b style={{ fontFamily: "monospace" }}>{effPrefix}·{effModel}</b> — เลือกสีถัดไปได้เลย (เลขแบบเดิม)
                        </span>
                        <button type="button" onClick={() => { setHeldDesign(null); setVariantCode(""); }}
                          style={{ flexShrink: 0, border: "1.5px solid #93c5fd", background: "#fff", borderRadius: 8, padding: "6px 10px",
                                   cursor: "pointer", fontSize: 12, fontWeight: 700, fontFamily: "inherit", color: "#1d4ed8" }}>{t("ขึ้นแบบใหม่ ▸")}</button>
                      </div>
                    ) : (
                      <div style={{ fontSize: 12, marginTop: 6, color: "var(--muted)" }}>
                        เลขแบบ (Model) ถัดไปของ <b style={{ fontFamily: "monospace" }}>{prefix}</b>: <b style={{ color: "var(--g-700)", fontFamily: "monospace" }}>{newModelNext}</b>
                      </div>
                    )
                  )}
                </div>
              ) : (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>
                    1) เลือก "แบบเดิม" ที่จะเพิ่มสี — คงเลขแบบเดิม เปลี่ยนแค่รหัสสี
                  </div>
                  {designInfo ? (
                    <div style={{ padding: "10px 12px", borderRadius: 10, background: "var(--g-50)", border: "1.5px solid var(--g-500)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                        <div>
                          <div style={{ fontSize: 11, color: "var(--muted)", fontWeight: 600 }}>แบบเดิมที่เลือก (Model {designInfo.model})</div>
                          <div style={{ fontFamily: "monospace", fontWeight: 800, fontSize: 16, color: "var(--g-700)" }}>{baseDesignSku}</div>
                        </div>
                        <button type="button" onClick={() => { setBaseDesignSku(""); setDesignSearch(""); setVariantCode(""); }}
                          style={{ flexShrink: 0, border: "none", background: "none", cursor: "pointer", color: "var(--muted)", fontSize: 13, fontFamily: "inherit", fontWeight: 600 }}>{t("เปลี่ยน ✕")}</button>
                      </div>
                      {/* โครงรหัสใหม่: prefix + [ช่องรหัสสี] + model — ให้เห็นชัดว่าเปลี่ยนแค่ 2 หลักกลาง */}
                      <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 4, fontFamily: "monospace", fontWeight: 800, fontSize: 18 }}>
                        <span style={{ color: "var(--g-700)" }}>{designInfo.prefix}</span>
                        <span style={{ padding: "1px 8px", borderRadius: 6, border: "1.5px dashed var(--g-500)", background: "#fff",
                                       color: variantCode2.length === 2 ? "var(--g-700)" : "var(--muted)", fontSize: 15 }}>
                          {variantCode2.length === 2 ? variantCode2 : "รหัสสี"}
                        </span>
                        <span style={{ color: "var(--g-700)" }}>{designInfo.model}</span>
                      </div>
                      <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 6 }}>
                        สีที่มีแล้ว: {designInfo.taken.length
                          ? designInfo.taken.map(t => t.variant + (VARIANT_CODE_TO_NAME[t.variant] ? "·" + VARIANT_CODE_TO_NAME[t.variant] : "")).join(", ")
                          : "—"}
                      </div>
                    </div>
                  ) : (
                    <>
                      <input type="text" placeholder={`🔍 ${t("ค้นหาแบบเดิม (รหัส/ชื่อ)")}`}
                        value={designSearch} onChange={e => setDesignSearch(e.target.value)} style={inputStyle} />
                      {designMatches.length > 0 && (
                        <div style={{ marginTop: 6, border: "1.5px solid var(--bdr)", borderRadius: 10, overflow: "hidden", maxHeight: 240, overflowY: "auto" }}>
                          {designMatches.map(d => (
                            <button key={d.key} type="button" onClick={() => setBaseDesignSku(d.sku)}
                              style={{
                                display: "block", width: "100%", textAlign: "left", padding: "10px 12px",
                                border: "none", borderBottom: "1px solid var(--g-50)", background: "#fff",
                                cursor: "pointer", fontFamily: "inherit", fontSize: 13,
                              }}>
                              <b style={{ fontFamily: "monospace", color: "var(--g-700)" }}>{d.sku}</b>
                              <span style={{ color: "var(--muted)", marginLeft: 8 }}>{d.name}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {designSearch.trim() && designMatches.length === 0 && (
                        <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>
                          ไม่พบแบบที่ตรง — ถ้าเป็นสินค้าแบบใหม่จริง กดโหมด "🆕 แบบใหม่"
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* ขั้น 2: Variant Code — แสดงเมื่อเลือก Prefix/แบบ แล้ว */}
              {(skuMode === "new" ? /^[A-Z]{1,3}$/.test(prefix) : !!designInfo) && (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>
                    2) รหัส Variant (2 หลัก) — ดอกไม้สีเยอะใช้รหัสสี · ใบไม้/ขนาดพิมพ์เลขเอง
                  </div>
                  <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                    {[{ v: "color", l: "🎨 เลือกจากรหัสสี" }, { v: "manual", l: "✏️ พิมพ์เอง (ขนาด/ลำดับ)" }].map(o => (
                      <button key={o.v} type="button" onClick={() => { setVariantSrc(o.v); setVariantCode(""); }}
                        style={{
                          flex: 1, minHeight: 42, borderRadius: 9, cursor: "pointer",
                          fontSize: 12.5, fontWeight: 700, fontFamily: "inherit",
                          border: "1.5px solid " + (variantSrc === o.v ? "var(--g-500)" : "var(--bdr)"),
                          background: variantSrc === o.v ? "var(--g-50)" : "#fff",
                          color: variantSrc === o.v ? "var(--g-700)" : "var(--text)",
                        }}>{o.l}</button>
                    ))}
                  </div>
                  {variantSrc === "manual" ? (
                    <div>
                      <input type="text" inputMode="numeric" placeholder={t("เช่น 01")}
                        value={variantCode}
                        onChange={e => setVariantCode(e.target.value.replace(/\D/g, "").slice(0, 2))}
                        onBlur={() => { if (variantCode.length === 1) setVariantCode(variantCode.padStart(2, "0")); }}
                        style={{ ...inputStyle, fontFamily: "monospace", fontWeight: 700, maxWidth: 120, textAlign: "center", fontSize: 18 }} />
                      <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 6 }}>
                        เช่น หมวดขนาด: เล็ก=01 กลาง=02 ใหญ่=03 · หรือรหัสลำดับ 01, 02, 03…
                      </div>
                    </div>
                  ) : (
                    <>
                      {variantCode && VARIANT_CODE_TO_NAME[variantCode] && (
                        <div style={{ marginBottom: 6, fontSize: 13.5, fontWeight: 700, color: "var(--g-700)" }}>
                          เลือกสี: <span style={{ fontFamily: "monospace" }}>{variantCode}</span> · {VARIANT_CODE_TO_NAME[variantCode]}
                        </div>
                      )}
                      <input type="text" placeholder={`🔍 ${t("ค้นหาสี (เช่น แดง, ชมพู) หรือพิมพ์รหัส")}`}
                        value={colorSearch} onChange={e => setColorSearch(e.target.value)} style={inputStyle} />
                      <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 6, maxHeight: 190, overflowY: "auto" }}>
                        {colorMatches.slice(0, 80).map(c => {
                          const taken = effTakenSet.has(c.code); // สีที่แบบนี้ (prefix+model) มีแล้ว — ทั้งโหมดใหม่/สีใหม่
                          const sel = variantCode === c.code;
                          return (
                            <button key={c.code} type="button" disabled={taken}
                              onClick={() => setVariantCode(c.code)}
                              style={{
                                minHeight: 38, padding: "5px 10px", borderRadius: 999,
                                cursor: taken ? "not-allowed" : "pointer",
                                fontSize: 12, fontWeight: 600, fontFamily: "inherit",
                                border: "1.5px solid " + (sel ? "var(--g-500)" : "var(--bdr)"),
                                background: sel ? "var(--g-50)" : "#fff",
                                color: taken ? "var(--muted)" : (sel ? "var(--g-700)" : "var(--text)"),
                                opacity: taken ? 0.5 : 1, textDecoration: taken ? "line-through" : "none",
                              }}>
                              <b style={{ fontFamily: "monospace" }}>{c.code}</b> {c.name}{taken ? " (มีแล้ว)" : ""}
                            </button>
                          );
                        })}
                        {colorMatches.length === 0 && (
                          <div style={{ fontSize: 12, color: "var(--muted)" }}>
                            ไม่พบสีนี้ในตารางมาตรฐาน — ถ้าเป็นสีใหม่จริง แจ้งเจ้าของเพิ่มลงตารางก่อน (ห้ามสร้างรหัสสีเอง)
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* ผลลัพธ์ SKU + สถานะซ้ำ */}
              <div style={{
                padding: "10px 12px", borderRadius: 10,
                border: "1.5px solid " + (isDup ? "var(--dang)" : (skuUp ? "var(--g-500)" : "var(--bdr)")),
                background: skuUp ? (isDup ? "#fff5f5" : "var(--g-50)") : "#fafafa",
              }}>
                <div style={{ fontSize: 11, color: "var(--muted)", fontWeight: 600 }}>{t("รหัส SKU ที่จะสร้าง")}</div>
                <div style={{ fontFamily: "monospace", fontSize: 22, fontWeight: 800, letterSpacing: ".04em", color: skuUp ? (isDup ? "var(--dang)" : "var(--g-700)") : "var(--muted)" }}>
                  {skuUp || "———"}
                </div>
                <div style={{ fontSize: 12, marginTop: 4, minHeight: 18, fontWeight: 600 }}>
                  {dupLocal ? <span style={{ color: "var(--dang)" }}>⚠️ {t("SKU นี้มีอยู่แล้วในระบบ")}</span>
                    : serverCheck && serverCheck.checking ? <span style={{ color: "var(--muted)" }}>⏳ {t("กำลังตรวจรหัสซ้ำ…")}</span>
                    : dupRemote ? <span style={{ color: "var(--dang)" }}>⚠️ {t("SKU นี้มีใน ZORT แล้ว (ยังไม่ sync)")}</span>
                    : skuUp ? <span style={{ color: "var(--g-600)" }}>✓ {t("รหัสนี้ใช้ได้")}</span>
                    : <span style={{ color: "var(--muted)" }}>{t("เลือก Prefix/แบบ + Variant ให้ครบ")}</span>}
                </div>
              </div>
            </div>

            {/* ชื่อ — ใส่แค่ชื่อ (สี+ราคาต่อให้อัตโนมัติ) */}
            <div>
              <label style={labelStyle}>
                ชื่อสินค้า * <span style={{ fontWeight: 400, color: "var(--muted)" }}>(ใส่แค่ชื่อ — สี/ราคาต่อท้ายให้อัตโนมัติ)</span>
              </label>
              <input type="text" placeholder={t("เช่น ป๊อปปี้B.")}
                value={name} onChange={e => setName(e.target.value)} style={inputStyle} />
            </div>

            {/* ราคาส่ง → ตั้งราคาปลีก ×1.25 อัตโนมัติ */}
            <div>
              <label style={labelStyle}>{t("ราคาส่ง (บาท)")}</label>
              <input type="number" inputMode="decimal" min="0" placeholder="0"
                value={price} onChange={e => setPrice(e.target.value)} style={inputStyle} />
              <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>
                {wholesale > 0
                  ? <>ราคาปลีกที่จะตั้ง (×1.25): <b style={{ color: "var(--g-700)" }}>฿{retailPrice.toLocaleString()}</b></>
                  : "ใส่ราคาส่ง → ระบบคูณ 1.25 เป็นราคาปลีกให้อัตโนมัติ"}
              </div>
            </div>

            {/* ชื่อเต็มที่จะบันทึกจริง = ชื่อ + สี + ราคาปลีก */}
            {composedName && (
              <div style={{ padding: "10px 12px", borderRadius: 10, background: "var(--g-50)", border: "1.5px solid var(--g-500)" }}>
                <div style={{ fontSize: 11, color: "var(--muted)", fontWeight: 600 }}>ชื่อที่จะบันทึกจริง (ชื่อ + สี + ราคาส่ง)</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: "var(--g-700)" }}>{composedName}</div>
              </div>
            )}

            {/* ซัพพลายเออร์ (TAG) — ไม่บังคับ */}
            <div>
              <label style={labelStyle}>
                ซัพพลายเออร์ (TAG) <span style={{ fontWeight: 400, color: "var(--muted)" }}>· ร้านที่ซื้อมา · ไม่บังคับ</span>
              </label>
              {allSuppliers.length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                  {allSuppliers.slice(0, 10).map(s => (
                    <button key={s} type="button"
                      onClick={() => setSupplier(supplier.trim() === s ? "" : s)}
                      style={{
                        minHeight: 40, padding: "6px 12px", borderRadius: 999, cursor: "pointer",
                        fontSize: 12.5, fontWeight: 600, fontFamily: "inherit",
                        border: "1.5px solid " + (supplier.trim() === s ? "var(--g-500)" : "var(--bdr)"),
                        background: supplier.trim() === s ? "var(--g-50)" : "#fff",
                        color: supplier.trim() === s ? "var(--g-700)" : "var(--text)",
                      }}>{s}</button>
                  ))}
                </div>
              )}
              <input type="text" placeholder={`🏪 ${t("พิมพ์ชื่อร้าน/ซัพพลายเออร์ (ถ้ามี)")}`}
                value={supplier} onChange={e => setSupplier(e.target.value)} style={inputStyle} />
            </div>

            {/* รูปสินค้า (ถ่าย/เลือก) — ชั่วคราว จนกว่า ZORT จะมีรูป · ไม่บังคับ */}
            <div>
              <label style={labelStyle}>
                รูปสินค้า <span style={{ fontWeight: 400, color: "var(--muted)" }}>· ถ่ายรูปสินค้าใหม่ · ไม่บังคับ</span>
              </label>
              <input ref={photoInputRef} type="file" accept="image/*" capture="environment"
                onChange={pickPhoto} style={{ display: "none" }} />
              {photo ? (
                <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                  <div style={{ width: 88, height: 88, borderRadius: 12, flexShrink: 0, border: "1.5px solid var(--g-500)",
                                backgroundImage: `url("${photo}")`, backgroundSize: "cover", backgroundPosition: "center" }} />
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12, color: "var(--g-700)", fontWeight: 700 }}>✓ พร้อมใช้เป็นรูปสินค้า</div>
                    <div style={{ fontSize: 11, color: "var(--muted)" }}>
                      พอมีรูปใน ZORT แล้ว ระบบจะเปลี่ยนไปใช้รูป ZORT ให้อัตโนมัติ
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button type="button" onClick={() => photoInputRef.current && photoInputRef.current.click()} disabled={photoBusy}
                        style={{ minHeight: 40, padding: "6px 12px", borderRadius: 999, cursor: "pointer",
                                 fontSize: 12.5, fontWeight: 700, fontFamily: "inherit",
                                 border: "1.5px solid var(--bdr)", background: "#fff", color: "var(--text)" }}>🔄 เปลี่ยนรูป</button>
                      <button type="button" onClick={() => setPhoto("")}
                        style={{ minHeight: 40, padding: "6px 12px", borderRadius: 999, cursor: "pointer",
                                 fontSize: 12.5, fontWeight: 700, fontFamily: "inherit",
                                 border: "1.5px solid var(--bdr)", background: "#fff", color: "var(--dang)" }}>🗑️ เอาออก</button>
                    </div>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => photoInputRef.current && photoInputRef.current.click()} disabled={photoBusy}
                  style={{ width: "100%", minHeight: 88, borderRadius: 12, cursor: photoBusy ? "default" : "pointer",
                           border: "1.5px dashed var(--g-500)", background: "var(--g-50)", color: "var(--g-700)",
                           fontSize: 14, fontWeight: 700, fontFamily: "inherit", display: "flex",
                           alignItems: "center", justifyContent: "center", gap: 8 }}>
                  {photoBusy
                    ? <><span className="spin" style={{ width: 14, height: 14, borderWidth: 2 }} /> กำลังเปิดรูป…</>
                    : "📷 ถ่ายรูป / เลือกรูปสินค้า"}
                </button>
              )}
            </div>

            {/* จำนวนเริ่มต้น + คลัง */}
            <div>
              <label style={labelStyle}>{t("จำนวนเริ่มต้น + คลังที่เก็บ")}</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input type="number" inputMode="numeric" min="0" placeholder="0"
                  value={qty} onChange={e => setQty(e.target.value)}
                  style={{ ...inputStyle, flex: "0 0 40%" }} />
                <div style={{ display: "flex", flex: 1, border: "1.5px solid var(--bdr)", borderRadius: 10, overflow: "hidden" }}>
                  {[{ v: "W0002", l: "🏭 คลังสาย5" }, { v: "W0001", l: "🏪 หน้าร้าน" }].map(o => (
                    <button key={o.v} type="button" onClick={() => setWh(o.v)}
                      style={{
                        flex: 1, minHeight: 46, border: "none", cursor: "pointer",
                        fontSize: 12.5, fontWeight: 700, fontFamily: "inherit",
                        background: wh === o.v ? "var(--g-600)" : "#fff",
                        color: wh === o.v ? "#fff" : "var(--muted)",
                      }}>{o.l}</button>
                  ))}
                </div>
              </div>
              <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 6 }}>
                เว้นว่างได้ถ้ายังไม่มีของ — ค่อยเพิ่มสต็อกทีหลังผ่านหน้านับ/รับของ
              </div>
            </div>

            {/* รายการที่พักไว้ (คิว batch) */}
            {queue.length > 0 && (
              <div style={{ border: "1.5px solid var(--g-500)", borderRadius: 12, background: "var(--g-50)", padding: 12 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: "var(--g-700)", marginBottom: 8 }}>
                  📋 รายการที่จะบันทึก ({queue.length}/{MAX_BATCH})
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {queue.map((q, i) => (
                    <div key={q.sku + i} style={{
                      display: "flex", alignItems: "center", gap: 8, background: "#fff",
                      border: "1px solid var(--bdr)", borderRadius: 9, padding: "8px 10px",
                    }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          <span style={{ fontFamily: "monospace", color: "var(--g-700)" }}>{q.sku}</span> · {q.name}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--muted)" }}>
                          {q.category} · {q.qty} ชิ้น · {q.warehousecode === "W0001" ? "🏪 หน้าร้าน" : "🏭 คลังสาย5"}
                          {q.sellprice ? ` · ฿${q.sellprice}` : ""}{q.supplier ? ` · ${q.supplier}` : ""}{q.photoBase64 ? " · 📷" : ""}
                        </div>
                      </div>
                      <button type="button" onClick={() => removeFromQueue(i)} disabled={saving}
                        style={{ flexShrink: 0, width: 32, height: 32, borderRadius: 8, border: "1px solid var(--bdr)",
                                 background: "#fff", cursor: "pointer", fontSize: 16, color: "var(--muted)", lineHeight: 1 }}>×</button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ปุ่ม: พักไว้เพิ่มอีกตัว + บันทึก */}
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={handleAddToQueue} disabled={!canQueue} type="button"
                style={{ flex: "0 0 auto", padding: "14px 16px", fontSize: 15, fontWeight: 800, borderRadius: 12,
                         border: "1.5px solid var(--g-500)", background: "#fff", color: "var(--g-700)",
                         cursor: canQueue ? "pointer" : "default", opacity: canQueue ? 1 : 0.4, fontFamily: "inherit" }}
                title={queue.length >= MAX_BATCH ? `เพิ่มได้สูงสุด ${MAX_BATCH} รายการ` : "พักไว้ แล้วกรอกตัวถัดไป"}>
                ➕ {t("เพิ่มอีก")}
              </button>
              <button onClick={handleSaveAll} disabled={saving || totalToSave === 0} className="btn primary"
                style={{ flex: 1, padding: "14px 0", fontSize: 16, fontWeight: 800, opacity: (saving || totalToSave === 0) ? 0.45 : 1 }}>
                {saving
                  ? <><span className="spin" style={{ width: 15, height: 15, borderWidth: 2, marginRight: 8 }} /> {t("กำลังบันทึก…")}</>
                  : (queue.length > 0 ? `💾 บันทึกทั้งหมด (${totalToSave})` : "➕ เพิ่มสินค้าเข้า ZORT")}
              </button>
            </div>
            {queue.length === 0 && (
              <div style={{ fontSize: 11, color: "var(--muted)", marginTop: -6, textAlign: "center" }}>
                จะเพิ่มหลายตัว? กด <b>➕ เพิ่มอีก</b> เพื่อพักไว้ก่อน แล้วค่อยกดบันทึกทีเดียว (สูงสุด {MAX_BATCH})
              </div>
            )}
          </div>
        </Card>
        )}
      </div>
    </>
  );
}

// ─── PurchaseInPanel — ซื้อสินค้าเข้า/เติมสต็อก (สร้าง PO จริงใน ZORT) ───
// ค้นหาสินค้าที่มีอยู่ → ใส่ลงตะกร้า (จำนวน+ราคาต่อหน่วย) → เลือกซัพพลายเออร์+คลัง+วันที่ → บันทึก
function PurchaseInPanel({ data, showToast, onDone }) {
  const products = data.products || [];
  const [search, setSearch]     = uS("");
  const [cart, setCart]         = uS([]);   // [{ sku, name, qty, unitPrice }]
  const [supplier, setSupplier] = uS("");
  const [wh, setWh]             = uS("W0002");
  const [dateStr, setDateStr]   = uS(() => new Date().toISOString().slice(0, 10));
  const [saving, setSaving]     = uS(false);

  const [showAllSup, setShowAllSup] = uS(false);
  const [supSearch, setSupSearch]   = uS("");   // ค้นหาต่อในลิสต์สินค้าของร้านที่เลือก
  const [modalP, setModalP]         = uS(null); // สินค้าที่กดดูรูป/รายละเอียด (ProductModal)
  const MAX_CART = 20;   // เพิ่มได้สูงสุด 20 SKU ต่อครั้ง (ตะกร้าซื้อเข้ารอบเดียว)

  // lookup สินค้าเต็ม (สำหรับเปิด ProductModal ดูรูปใหญ่/รายละเอียด)
  const prodBySku = uM(() => {
    const m = {};
    products.forEach(p => { const k = String(p.sku || "").trim().toUpperCase(); if (k) m[k] = p; });
    return m;
  }, [products]);
  const openDetail = (sku) => { const full = prodBySku[String(sku||"").trim().toUpperCase()]; if (full) setModalP(full); };

  // ซัพพลายเออร์ที่เคยใช้ + จำนวนสินค้าต่อราย (ใช้ทั้งชิปเลือกและ guide)
  const supplierCount = uM(() => {
    const cnt = {};
    products.forEach(p => {
      const v = (p.lastSupplier || p.vendor || "").trim();
      if (v) cnt[v] = (cnt[v] || 0) + 1;
    });
    return cnt;
  }, [products]);
  const allSuppliers = uM(
    () => Object.keys(supplierCount).sort((a, b) => supplierCount[b] - supplierCount[a]),
    [supplierCount]
  );

  const cartSkus = uM(() => new Set(cart.map(c => c.sku)), [cart]);

  // guide: สินค้าทั้งหมดของซัพพลายเออร์ที่เลือก — เวลาของเข้าจะได้เห็นว่ามี SKU ไหนบ้าง แล้วแตะใส่ตะกร้า
  const supplierProducts = uM(() => {
    const sup = supplier.trim();
    if (!sup) return [];
    return products
      .filter(p => {
        const v = (p.lastSupplier || p.vendor || "").trim();
        if (v !== sup) return false;
        const cat = String(p.category || p.cat || "");
        return !cat.includes("Made to Order");
      })
      .map(p => ({ sku: String(p.sku || "").trim().toUpperCase(), name: p.name || "",
                   qtyWH: p.qtyWH || 0, qtyStore: p.qtyStore || 0, imageUrl: p.imageUrl || "" }))
      .filter(p => p.sku)
      .sort((a, b) => a.sku.localeCompare(b.sku));
  }, [supplier, products]);

  // ค้นหาต่อในลิสต์ร้านที่เลือก (multi-token AND กับ SKU+ชื่อ)
  const supplierProductsFiltered = uM(() => {
    const q = supSearch.trim().toLowerCase();
    if (!q) return supplierProducts;
    const toks = q.split(/\s+/).filter(Boolean);
    return supplierProducts.filter(p => {
      const hay = p.sku.toLowerCase() + " " + (p.name || "").toLowerCase();
      return toks.every(t => hay.includes(t));
    });
  }, [supplierProducts, supSearch]);
  // เปลี่ยนร้าน → ล้างคำค้นในลิสต์ร้าน
  uE(() => { setSupSearch(""); }, [supplier]);

  // ค้นหาสินค้า (multi-token AND) — ตัดตัวที่อยู่ในตะกร้าแล้ว + ตัด MTO
  const matches = uM(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    const toks = q.split(/\s+/).filter(Boolean);
    const out = [];
    for (const p of products) {
      const sku = String(p.sku || "").trim().toUpperCase();
      if (!sku || cartSkus.has(sku)) continue;
      const cat = String(p.category || p.cat || "");
      if (cat.includes("Made to Order")) continue;
      const hay = sku.toLowerCase() + " " + String(p.name || "").toLowerCase();
      if (!toks.every(t => hay.includes(t))) continue;
      out.push({ sku, name: p.name || "", qtyWH: p.qtyWH || 0, qtyStore: p.qtyStore || 0, imageUrl: p.imageUrl || "" });
      if (out.length >= 15) break;
    }
    return out;
  }, [search, products, cartSkus]);

  const addToCart = (p) => {
    // ไม่เคลียร์ช่องค้นหา — ให้เพิ่มหลายตัวจากผลเดิมได้ต่อเนื่อง · กันเพิ่มซ้ำ SKU เดิม
    if (cart.some(c => c.sku === p.sku)) return;
    if (cart.length >= MAX_CART) {
      showToast("warn", `เพิ่มได้สูงสุด ${MAX_CART} รายการต่อครั้ง — บันทึกรอบนี้ก่อนแล้วค่อยเพิ่มรอบใหม่`, "⚠️", 5000);
      return;
    }
    setCart(cs => cs.some(c => c.sku === p.sku) ? cs
      : [...cs, { sku: p.sku, name: p.name, qty: 1, unitPrice: 0, imageUrl: p.imageUrl || "" }]);
  };
  // เพิ่มทั้งหมดของซัพพลายเออร์ (ไม่เกินเพดาน 20) — ปุ่มลัดเวลาของเข้าทั้งล็อต
  const addAllSupplier = () => {
    const have = new Set(cart.map(c => c.sku));
    const toAdd = [];
    for (const p of supplierProducts) {
      if (have.has(p.sku)) continue;
      if (cart.length + toAdd.length >= MAX_CART) break;
      toAdd.push({ sku: p.sku, name: p.name, qty: 1, unitPrice: 0, imageUrl: p.imageUrl || "" });
    }
    const remaining = supplierProducts.filter(p => !have.has(p.sku)).length - toAdd.length;
    if (remaining > 0) showToast("warn", `เพิ่มครบเพดาน ${MAX_CART} รายการแล้ว — อีก ${remaining} ตัวค่อยทำรอบใหม่`, "⚠️", 5000);
    if (toAdd.length) setCart(cs => [...cs, ...toAdd]);
  };
  const updateItem = (idx, field, val) => {
    setCart(cs => cs.map((c, i) => i === idx ? { ...c, [field]: val } : c));
  };
  const removeItem = (idx) => setCart(cs => cs.filter((_, i) => i !== idx));

  const totalQty    = cart.reduce((s, c) => s + (Math.floor(Number(c.qty) || 0)), 0);
  const totalAmount = cart.reduce((s, c) => s + (Math.floor(Number(c.qty) || 0)) * (Number(c.unitPrice) || 0), 0);
  const canSave = !saving && cart.length > 0 && cart.every(c => Math.floor(Number(c.qty) || 0) > 0);

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    const items = cart.map(c => ({
      sku: c.sku, name: c.name,
      qty: Math.floor(Number(c.qty) || 0),
      unitPrice: Math.max(0, Number(c.unitPrice) || 0),
    }));
    const r = await syncPurchaseIn({ supplier: supplier.trim(), warehousecode: wh, date: dateStr, items });
    setSaving(false);
    if (r && r.success) {
      const po = (r.data && r.data.poNum) ? ` (PO ${r.data.poNum})` : "";
      showToast("success", `รับเข้าคลังสำเร็จ ${items.length} รายการ${po} 🎉`, "✅", 5000);
      setCart([]); setSupplier("");
      if (onDone) onDone();
    } else {
      showToast("error", `บันทึกไม่สำเร็จ — ${(r && r.error) || "ลองใหม่"}`, "❌", 6000);
    }
  };

  const inputStyle = {
    width: "100%", padding: "11px 13px", borderRadius: 10,
    border: "1.5px solid var(--bdr)", fontSize: 15, fontFamily: "inherit",
    background: "#fff", boxSizing: "border-box", minWidth: 0,
  };
  const labelStyle = { fontSize: 13, fontWeight: 700, color: "var(--text)", marginBottom: 6, display: "block" };

  return (
    <Card padding={true}>
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

        {/* ค้นหาสินค้าเพิ่มเข้าตะกร้า */}
        <div>
          <label style={labelStyle}>ค้นหาสินค้าที่จะซื้อเข้า *</label>
          <input type="text" placeholder="🔍 พิมพ์ชื่อ/รหัส SKU"
            value={search} onChange={e => setSearch(e.target.value)} style={inputStyle} />
          {matches.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 8,
                          maxHeight: 260, overflowY: "auto", border: "1px solid var(--bdr)", borderRadius: 10, padding: 6 }}>
              {matches.map(p => {
                const inCart = cart.some(c => c.sku === p.sku);
                return (
                <div key={p.sku} style={{ display: "flex", alignItems: "center",
                         background: inCart ? "var(--g-50)" : "#fff",
                         border: "1px solid " + (inCart ? "var(--g-500)" : "var(--bdr)"), borderRadius: 9, overflow: "hidden" }}>
                  {/* รูป = กดดูรูปใหญ่/รายละเอียด */}
                  <button type="button" onClick={() => openDetail(p.sku)}
                    style={{ border: "none", background: "transparent", padding: "9px 0 9px 11px", cursor: "pointer", flexShrink: 0, lineHeight: 0 }}>
                    {p.imageUrl ? (
                      <div style={{ width: 44, height: 44, borderRadius: 8, border: "1px solid var(--bdr)",
                                    backgroundImage: `url("${p.imageUrl}")`, backgroundSize: "contain",
                                    backgroundPosition: "center", backgroundRepeat: "no-repeat", backgroundColor: "#fff" }}/>
                    ) : (
                      <div style={{ width: 44, height: 44, borderRadius: 8, border: "1px dashed var(--bdr)",
                                    background: "var(--g-50)", display: "flex", alignItems: "center",
                                    justifyContent: "center", fontSize: 16, color: "var(--light)" }}>🖼️</div>
                    )}
                  </button>
                  {/* ส่วนที่เหลือ = กดใส่ตะกร้า */}
                  <button type="button" onClick={() => addToCart(p)} disabled={inCart}
                    style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0, textAlign: "left",
                             background: "transparent", border: "none", padding: "9px 11px",
                             cursor: inCart ? "default" : "pointer", fontFamily: "inherit", minHeight: 44 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        <span style={{ fontFamily: "monospace", color: "var(--g-700)" }}>{p.sku}</span> · {p.name}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--muted)" }}>คลัง {p.qtyWH} · หน้าร้าน {p.qtyStore}</div>
                    </div>
                    {inCart
                      ? <span style={{ flexShrink: 0, fontSize: 12, color: "var(--g-700)", fontWeight: 700, whiteSpace: "nowrap" }}>✓ ในตะกร้า</span>
                      : <span style={{ flexShrink: 0, fontSize: 20, color: "var(--g-600)", fontWeight: 800 }}>＋</span>}
                  </button>
                </div>
                );
              })}
            </div>
          )}
          {search.trim() && matches.length === 0 && (
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 8 }}>
              ไม่พบสินค้า — ถ้าเป็นของใหม่ ให้สลับไปแท็บ “➕ เพิ่มสินค้าใหม่” ก่อน
            </div>
          )}
        </div>

        {/* ตะกร้าซื้อเข้า */}
        {cart.length > 0 && (
          <div style={{ border: "1.5px solid var(--g-500)", borderRadius: 12, background: "var(--g-50)", padding: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: "var(--g-700)", marginBottom: 8 }}>
              🧺 รายการซื้อเข้า ({cart.length}/{MAX_CART})
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {cart.map((c, i) => (
                <div key={c.sku + i} style={{ background: "#fff", border: "1px solid var(--bdr)", borderRadius: 9, padding: "9px 10px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                    {c.imageUrl && (
                      <div style={{ width: 38, height: 38, flexShrink: 0, borderRadius: 7, border: "1px solid var(--bdr)",
                                    backgroundImage: `url("${c.imageUrl}")`, backgroundSize: "contain",
                                    backgroundPosition: "center", backgroundRepeat: "no-repeat", backgroundColor: "#fff" }}/>
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        <span style={{ fontFamily: "monospace", color: "var(--g-700)" }}>{c.sku}</span> · {c.name}
                      </div>
                    </div>
                    <button type="button" onClick={() => removeItem(i)} disabled={saving}
                      style={{ flexShrink: 0, width: 32, height: 32, borderRadius: 8, border: "1px solid var(--bdr)",
                               background: "#fff", cursor: "pointer", fontSize: 16, color: "var(--muted)", lineHeight: 1 }}>×</button>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 3 }}>จำนวนรับเข้า *</div>
                      <input type="number" inputMode="numeric" min="1" placeholder="0"
                        value={c.qty} onChange={e => updateItem(i, "qty", e.target.value)}
                        style={{ ...inputStyle, padding: "9px 11px" }} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 3 }}>ราคาทุน/หน่วย (บาท)</div>
                      <input type="number" inputMode="decimal" min="0" placeholder="0"
                        value={c.unitPrice} onChange={e => updateItem(i, "unitPrice", e.target.value)}
                        style={{ ...inputStyle, padding: "9px 11px" }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 10, fontSize: 13, fontWeight: 800, color: "var(--g-700)" }}>
              <span>รวม {totalQty} ชิ้น</span>
              <span>฿{totalAmount.toLocaleString()}</span>
            </div>
          </div>
        )}

        {/* ซัพพลายเออร์ — แตะเลือกร้าน แล้วโชว์สินค้าของร้านนั้น (guide เวลาของเข้า) */}
        <div>
          <label style={labelStyle}>ซัพพลายเออร์/ร้านที่ซื้อ <span style={{ fontWeight: 400, color: "var(--muted)" }}>(แตะเพื่อดูสินค้าในร้าน)</span></label>
          {allSuppliers.length > 0 && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
              {(showAllSup ? allSuppliers : allSuppliers.slice(0, 8)).map(s => {
                const on = supplier.trim() === s;
                return (
                  <button key={s} type="button" onClick={() => setSupplier(on ? "" : s)}
                    style={{ minHeight: 40, padding: "6px 12px", borderRadius: 999, cursor: "pointer",
                             fontSize: 12.5, fontWeight: 600, fontFamily: "inherit",
                             border: "1.5px solid " + (on ? "var(--g-500)" : "var(--bdr)"),
                             background: on ? "var(--g-50)" : "#fff",
                             color: on ? "var(--g-700)" : "var(--text)" }}>
                    {s} <span style={{ fontSize: 10.5, color: on ? "var(--g-600)" : "var(--muted)", fontWeight: 700 }}>({supplierCount[s]})</span>
                  </button>
                );
              })}
              {allSuppliers.length > 8 && (
                <button type="button" onClick={() => setShowAllSup(v => !v)}
                  style={{ minHeight: 40, padding: "6px 12px", borderRadius: 999, cursor: "pointer",
                           fontSize: 12.5, fontWeight: 700, fontFamily: "inherit",
                           border: "1.5px dashed var(--bdr)", background: "#fff", color: "var(--g-600)" }}>
                  {showAllSup ? "▲ ย่อ" : `▾ ดูทั้งหมด (${allSuppliers.length})`}
                </button>
              )}
            </div>
          )}
          <input type="text" placeholder={`🏪 ${t("พิมพ์ชื่อร้าน/ซัพพลายเออร์ (มีชื่อเดิมให้เลือก)")}`}
            list="dmjSupplierList"
            value={supplier} onChange={e => setSupplier(e.target.value)} style={inputStyle} />
          <datalist id="dmjSupplierList">
            {allSuppliers.map(s => <option key={s} value={s}/>)}
          </datalist>

          {/* guide: สินค้าของซัพพลายเออร์ที่เลือก — แตะเพื่อใส่ตะกร้า */}
          {supplier.trim() && supplierProducts.length > 0 && (
            <div style={{ marginTop: 10, border: "1.5px solid var(--bdr)", borderRadius: 12, overflow: "hidden" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 11px",
                            background: "var(--g-50)", borderBottom: "1px solid var(--bdr)" }}>
                <div style={{ flex: 1, minWidth: 0, fontSize: 12.5, fontWeight: 800, color: "var(--g-700)",
                              whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  📋 สินค้าของ {supplier.trim()} ({supplierProducts.length})
                </div>
                <button type="button" onClick={addAllSupplier} disabled={cart.length >= MAX_CART}
                  style={{ flexShrink: 0, minHeight: 34, padding: "5px 12px", borderRadius: 8, cursor: cart.length >= MAX_CART ? "default" : "pointer",
                           fontSize: 12, fontWeight: 700, fontFamily: "inherit", border: "1.5px solid var(--g-500)",
                           background: cart.length >= MAX_CART ? "var(--g-50)" : "#fff", color: "var(--g-700)",
                           opacity: cart.length >= MAX_CART ? 0.5 : 1 }}>＋ เพิ่มทั้งหมด</button>
              </div>
              {/* ค้นหาต่อในร้านนี้ (พิมพ์ชื่อ/SKU) */}
              <div style={{ padding: "8px 11px", borderBottom: "1px solid var(--bdr)", background: "#fff" }}>
                <input type="text" placeholder="🔍 ค้นหาต่อในร้านนี้ (ชื่อ/SKU)"
                  value={supSearch} onChange={e => setSupSearch(e.target.value)}
                  style={{ ...inputStyle, padding: "8px 11px", fontSize: 13 }} />
              </div>
              <div style={{ display: "flex", flexDirection: "column", maxHeight: 300, overflowY: "auto" }}>
                {supplierProductsFiltered.map(p => {
                  const inCart = cartSkus.has(p.sku);
                  return (
                    <div key={p.sku} style={{ display: "flex", alignItems: "center",
                             background: inCart ? "var(--g-50)" : "#fff", borderBottom: "1px solid var(--bdr)" }}>
                      {/* รูป = กดดูรูปใหญ่/รายละเอียด */}
                      <button type="button" onClick={() => openDetail(p.sku)}
                        style={{ border: "none", background: "transparent", padding: "9px 0 9px 11px", cursor: "pointer", flexShrink: 0, lineHeight: 0 }}>
                        {p.imageUrl ? (
                          <div style={{ width: 40, height: 40, borderRadius: 8, border: "1px solid var(--bdr)",
                                        backgroundImage: `url("${p.imageUrl}")`, backgroundSize: "contain",
                                        backgroundPosition: "center", backgroundRepeat: "no-repeat", backgroundColor: "#fff" }}/>
                        ) : (
                          <div style={{ width: 40, height: 40, borderRadius: 8, border: "1px dashed var(--bdr)",
                                        background: "var(--g-50)", display: "flex", alignItems: "center",
                                        justifyContent: "center", fontSize: 15, color: "var(--light)" }}>🖼️</div>
                        )}
                      </button>
                      {/* ส่วนที่เหลือ = กดใส่ตะกร้า */}
                      <button type="button" onClick={() => addToCart(p)} disabled={inCart}
                        style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0, textAlign: "left",
                                 background: "transparent", border: "none", padding: "9px 11px",
                                 cursor: inCart ? "default" : "pointer", fontFamily: "inherit", minHeight: 46 }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            <span style={{ fontFamily: "monospace", color: "var(--g-700)" }}>{p.sku}</span> · {p.name}
                          </div>
                          <div style={{ fontSize: 11, color: "var(--muted)" }}>คลัง {p.qtyWH} · หน้าร้าน {p.qtyStore}</div>
                        </div>
                        {inCart
                          ? <span style={{ flexShrink: 0, fontSize: 12, color: "var(--g-700)", fontWeight: 700, whiteSpace: "nowrap" }}>✓ ในตะกร้า</span>
                          : <span style={{ flexShrink: 0, fontSize: 20, color: "var(--g-600)", fontWeight: 800 }}>＋</span>}
                      </button>
                    </div>
                  );
                })}
                {supplierProductsFiltered.length === 0 && (
                  <div style={{ padding: "12px", fontSize: 12, color: "var(--muted)", textAlign: "center" }}>
                    ไม่พบสินค้าในร้านนี้ที่ตรงกับ “{supSearch.trim()}”
                  </div>
                )}
              </div>
            </div>
          )}
          {supplier.trim() && supplierProducts.length === 0 && (
            <div style={{ marginTop: 8, fontSize: 12, color: "var(--muted)" }}>
              ยังไม่มีสินค้าผูกกับ “{supplier.trim()}” — ค้นหาด้านบนเพื่อเพิ่มเข้าตะกร้าได้เลย
            </div>
          )}
        </div>

        {/* คลัง + วันที่ */}
        <div style={{ display: "flex", gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <label style={labelStyle}>รับเข้าคลัง</label>
            <div style={{ display: "flex", border: "1.5px solid var(--bdr)", borderRadius: 10, overflow: "hidden" }}>
              {[{ v: "W0002", l: "🏭 คลังสาย5" }, { v: "W0001", l: "🏪 หน้าร้าน" }].map(o => (
                <button key={o.v} type="button" onClick={() => setWh(o.v)}
                  style={{ flex: 1, minHeight: 46, border: "none", cursor: "pointer",
                           fontSize: 12.5, fontWeight: 700, fontFamily: "inherit",
                           background: wh === o.v ? "var(--g-600)" : "#fff",
                           color: wh === o.v ? "#fff" : "var(--muted)" }}>{o.l}</button>
              ))}
            </div>
          </div>
          <div style={{ flex: "0 0 42%", minWidth: 0 }}>
            <label style={labelStyle}>วันที่ซื้อ</label>
            <input type="date" value={dateStr} onChange={e => setDateStr(e.target.value)} style={inputStyle} />
          </div>
        </div>

        {/* บันทึก */}
        <button onClick={handleSave} disabled={!canSave} className="btn primary"
          style={{ padding: "14px 0", fontSize: 16, fontWeight: 800, opacity: canSave ? 1 : 0.45 }}>
          {saving
            ? <><span className="spin" style={{ width: 15, height: 15, borderWidth: 2, marginRight: 8 }} /> {t("กำลังบันทึก…")}</>
            : (cart.length > 0 ? `📥 รับเข้าคลัง (${cart.length})` : "📥 เลือกสินค้าก่อน")}
        </button>
        <div style={{ fontSize: 11, color: "var(--muted)", marginTop: -6, textAlign: "center" }}>
          บันทึกแล้วจะสร้างใบสั่งซื้อใน ZORT + เพิ่มสต็อกเข้าคลังทันที
        </div>
      </div>
      {modalP && <ProductModal p={modalP} onClose={() => setModalP(null)} />}
    </Card>
  );
}

// ─── Supplier Search Autocomplete ───
function SupplierSearch({ value, onChange, allSuppliers }) {
  const [text, setText] = uS(value || "");
  const [open, setOpen] = uS(false);
  const wrapRef = React.useRef(null);
  // ref เก็บ blurTimeout เพื่อยกเลิกได้เมื่อ click suggestion ก่อน blur fire
  const blurTimerRef = React.useRef(null);

  uE(() => { if (!value) setText(""); }, [value]);
  uE(() => {
    const handle = e => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, []);

  const suggestions = uM(() => {
    const q = text.trim().toLowerCase();
    if (!q) return allSuppliers;
    return allSuppliers.filter(s => s.toLowerCase().includes(q));
  }, [text, allSuppliers]);

  const select = (s) => {
    // ยกเลิก blur timer (ถ้ามี) ก่อน click suggestion ทำงาน
    if (blurTimerRef.current) { clearTimeout(blurTimerRef.current); blurTimerRef.current = null; }
    setText(s); onChange(s); setOpen(false);
  };
  const clear = () => {
    if (blurTimerRef.current) { clearTimeout(blurTimerRef.current); blurTimerRef.current = null; }
    setText(""); onChange(""); setOpen(false);
  };

  // ตรวจว่า value ปัจจุบันเป็น free-text (ไม่อยู่ใน list) หรือไม่
  const isFreeText = value && !allSuppliers.includes(value);

  return (
    <div ref={wrapRef} style={{position:"relative", minWidth:150, flex:"0 0 auto"}}>
      <div style={{display:"flex",alignItems:"center",
                   border:`1.5px solid ${value ? "var(--g-500)" : "var(--bdr)"}`,
                   borderRadius:10, background:"#fff", overflow:"hidden"}}>
        {/* แสดงไอคอน ✏️ เล็กๆ เมื่อกรองด้วย free-text ที่ไม่อยู่ใน suggestions */}
        {isFreeText && (
          <span style={{paddingLeft:8,fontSize:11,color:"var(--warn)",flexShrink:0,userSelect:"none"}}>✏️</span>
        )}
        <input type="text" placeholder="🏪 ซัพพลายเออร์..."
          value={text}
          onChange={e => { setText(e.target.value); setOpen(true); onChange(""); }}
          onFocus={() => setOpen(true)}
          onKeyDown={e => {
            // Enter → ใช้ค่าที่พิมพ์เป็น filter ทันที แม้ไม่อยู่ใน suggestions
            if (e.key === "Enter" && text.trim()) {
              if (blurTimerRef.current) { clearTimeout(blurTimerRef.current); blurTimerRef.current = null; }
              onChange(text.trim()); setOpen(false);
            }
          }}
          onBlur={() => {
            // delay 150ms กันแข่งกับ onMouseDown ของ suggestion button
            blurTimerRef.current = setTimeout(function() {
              blurTimerRef.current = null;
              if (text.trim() && text.trim() !== value) {
                onChange(text.trim()); setOpen(false);
              }
            }, 150);
          }}
          style={{flex:1, padding:"8px 10px", border:"none", outline:"none",
                  fontSize:13, fontFamily:"inherit",
                  color: value ? "var(--g-700)" : "var(--text)",
                  fontWeight: value ? 600 : 400, minWidth:0}}/>
        {(text || value) && (
          <button onClick={clear}
            style={{padding:"0 8px",border:"none",background:"none",cursor:"pointer",
                    fontSize:16,color:"var(--muted)",lineHeight:1,fontFamily:"inherit"}}>×</button>
        )}
      </div>
      {open && suggestions.length > 0 && (
        <div style={{
          position:"absolute", top:"100%", left:0, right:0, marginTop:4,
          background:"#fff", border:"1.5px solid var(--bdr)", borderRadius:10,
          boxShadow:"0 4px 16px rgba(0,0,0,.1)",
          maxHeight:220, overflowY:"auto", zIndex:200,
        }}>
          {suggestions.map(s => (
            <button key={s} onMouseDown={() => select(s)}
              style={{
                display:"block", width:"100%", padding:"9px 12px",
                textAlign:"left", border:"none", background:"none",
                cursor:"pointer", fontSize:13, fontFamily:"inherit",
                borderBottom:"1px solid var(--g-50)",
                color: s === value ? "var(--g-700)" : "var(--text)",
                fontWeight: s === value ? 700 : 400,
              }}
              onMouseEnter={e => e.currentTarget.style.background="#f0fdf4"}
              onMouseLeave={e => e.currentTarget.style.background="none"}>
              {s === value && "✓ "}{s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
// ─── Memoized FrontStore Card ───
// ⭐ ป้าย "ใครดูแลสินค้าตัวนี้" — วางทับมุมขวาบนของรูป
// เป็นป้ายบอกเฉย ๆ ไม่ได้จำกัดสิทธิ์อะไร ทุกคนยังหยิบ/สั่ง/เช็คสินค้าทุกตัวได้เหมือนเดิม
// owner = null (ยังไม่มีคนดูแล) | {staffId, name}
// style: override ตำแหน่ง/ขนาด — ใช้ตอนวางแบบ inline ในแถวข้อความแทนลอยทับมุมรูป (ProductCard)
function OwnerStar({ owner, isMine, onToggle, style }) {
  if (!onToggle) return null;                 // ระบบยังไม่เปิด (PRODUCT_OWNER_ENABLED) → ไม่ต้องโชว์
  const initial = owner && owner.name ? owner.name.trim().charAt(0) : "";
  const label = isMine ? "สินค้าที่ฉันดูแล (แตะเพื่อเอาออก)"
    : owner ? `${owner.name} ดูแลอยู่` : "ยังไม่มีคนดูแล — แตะเพื่อรับดูแล";
  return (
    <button title={label} aria-label={label}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
      style={Object.assign({
        position:"absolute", top:6, right:6, minWidth:34, height:34, padding:"0 6px",
        borderRadius:17, cursor:"pointer", fontFamily:"inherit", lineHeight:1,
        display:"flex", alignItems:"center", justifyContent:"center", gap:3,
        border: isMine ? "1.5px solid #f59e0b" : "1.5px solid rgba(0,0,0,.12)",
        background: isMine ? "#fef3c7" : "rgba(255,255,255,.92)",
        boxShadow:"0 1px 4px rgba(0,0,0,.15)",
        fontSize: isMine ? 16 : 14, fontWeight:800,
        color: isMine ? "#b45309" : "var(--muted)",
      }, style || {})}>
      {isMine ? "⭐" : owner ? (
        <>
          <span style={{fontSize:12}}>👤</span>
          <span style={{fontSize:11,maxWidth:52,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
            {initial || "?"}
          </span>
        </>
      ) : "☆"}
    </button>
  );
}

const FSCard = React.memo(function FSCard({ p, val, isSaved, isTouched, onSetQty, onImageClick, onOpenCalc, onOrder,
                                            owner, isMine, onToggleOwner }) {
  const sysStore  = p.qtyStore ?? 0;
  const wh        = p.qtyWH ?? 0;
  const hasVal    = val !== "" && val != null;
  const num       = hasVal ? (parseInt(val) || 0) : null;
  const matched   = hasVal && num === sysStore;
  const diff      = hasVal ? num - sysStore : null;

  const borderColor = !hasVal ? "var(--bdr)"
    : matched ? "var(--g-500)" : "var(--dang)";
  const cardBg = isSaved ? "#f0fdf4"
    : isTouched ? "#fffbeb"
    : "#fff";
  const numVal = hasVal ? (parseInt(val) || 0) : 0;
  const adjustQty = (delta) => {
    const nv = Math.max(0, numVal + delta);
    onSetQty(p.sku, String(nv));
  };

  return (
    <div id={`fs-row-${p.sku}`} data-sku={p.sku}
         style={{
           background:cardBg,
           border:`2px solid ${borderColor}`,
           borderRadius:12, padding:12,
           display:"flex", flexDirection:"column", gap:10,
           transition:"border-color .2s, background .2s",
           boxShadow: hasVal ? "0 1px 3px rgba(0,0,0,.05)" : "none",
           minWidth:0, overflow:"hidden",
         }}>
      <div style={{position:"relative"}}>
        {p.imageUrl ? (
          <div onClick={() => onImageClick({url:p.imageUrl,name:p.name})}
               style={{width:"100%",aspectRatio:"4/3",borderRadius:10,cursor:"zoom-in",
                       backgroundImage:`url("${p.imageUrl}")`,backgroundSize:"contain",
                       backgroundPosition:"center",backgroundRepeat:"no-repeat",
                       backgroundColor:"#f8f9fa",border:"1px solid var(--bdr)"}}/>
        ) : (
          <div style={{width:"100%",aspectRatio:"4/3",borderRadius:10,
                       background:"var(--g-50)",border:"1px solid var(--bdr)",
                       display:"flex",alignItems:"center",justifyContent:"center",
                       fontSize:48,color:"var(--g-300)"}}>📦</div>
        )}
        <OwnerStar owner={owner} isMine={isMine} onToggle={onToggleOwner}/>
        {p.imageUrl && p.color && (
          <span style={{position:"absolute",bottom:8,right:8,width:12,height:12,
                        borderRadius:"50%",background:p.color.hex,
                        border:"2px solid #fff",boxShadow:"0 1px 4px rgba(0,0,0,.3)",
                        pointerEvents:"none"}}/>
        )}
      </div>
      <div>
        <div style={{display:"flex",alignItems:"center",gap:5,flexWrap:"wrap",marginBottom:2}}>
          <span className="skucode" style={{fontSize:10}}>{p.sku}</span>
          {isSaved && (
            <span style={{fontSize:9,background:"#dcfce7",color:"#166534",
              borderRadius:8,padding:"1px 6px",fontWeight:700}}>✓ บันทึก</span>
          )}
        </div>
        <div style={{fontWeight:600,fontSize:13,lineHeight:1.35,
                     display:"-webkit-box",WebkitLineClamp:2,WebkitBoxOrient:"vertical",
                     overflow:"hidden"}}>
          {p.name}
        </div>
        {(p.lastSupplier || p.vendor) && (
          <div style={{fontSize:10,color:"var(--muted)",marginTop:3}}>
            🏪 {p.lastSupplier || p.vendor}
          </div>
        )}
        {onToggleOwner && owner && (
          <div style={{fontSize:10,marginTop:3,fontWeight:700,
                       color: isMine ? "#b45309" : "var(--muted)"}}>
            ⭐ {isMine ? "ฉันดูแล" : `ดูแลโดย ${owner.name || "-"}`}
          </div>
        )}
      </div>
      <div style={{display:"flex",alignItems:"center",gap:6}}>
        <div style={{flex:1,textAlign:"center",background:"var(--g-600)",
                     borderRadius:8,padding:"7px 6px"}}>
          <div style={{fontSize:9,color:"rgba(255,255,255,.75)",fontWeight:600,letterSpacing:.3}}>🏪 ร้าน</div>
          <div style={{fontSize:20,fontWeight:800,color:"#fff"}}>{fmtN(sysStore)}</div>
        </div>
        <div style={{flex:1,textAlign:"center",background:"#f1f5f9",
                     borderRadius:8,padding:"7px 6px"}}>
          <div style={{fontSize:9,color:"var(--muted)",fontWeight:600,letterSpacing:.3}}>🏭 คลัง</div>
          <div style={{fontSize:20,fontWeight:800,color:"#111"}}>{fmtN(wh)}</div>
        </div>
      </div>
      <div>
        <div style={{fontSize:10,color:"var(--muted)",fontWeight:600,marginBottom:4}}>
          ✏️ เช็คจริงที่นับได้
        </div>
        {/* ±qty buttons + input row (±5 removed — use CalcPad for large numbers) */}
        <div style={{display:"flex",alignItems:"center",gap:5}}>
          <button onClick={() => adjustQty(-1)}
            style={{minWidth:44,height:48,borderRadius:8,
                    border:"1.5px solid var(--bdr)",background:"#fff",
                    cursor:"pointer",fontSize:20,fontWeight:800,
                    fontFamily:"inherit",color:"var(--dang)",
                    opacity: numVal >= 1 ? 1 : 0.3}}>−</button>
          <div style={{flex:1, minWidth:0, position:"relative"}}>
            <input type="number" min="0" inputMode="numeric"
              value={val ?? ""}
              onChange={e => onSetQty(p.sku, e.target.value)}
              placeholder="0"
              style={{
                width:"100%", minWidth:0, padding:"10px 6px", borderRadius:9,
                fontSize:20, fontWeight:800, fontFamily:"inherit",
                textAlign:"center", outline:"none",
                border: hasVal
                  ? (matched ? "2px solid var(--g-500)" : "2px solid var(--dang)")
                  : "1.5px solid var(--bdr)",
                background: hasVal
                  ? (matched ? "#f0fdf4" : "#fff5f5")
                  : "#fff",
                color: hasVal ? (matched ? "var(--g-700)" : "var(--dang)") : "var(--text)",
              }}/>
            {hasVal && (
              <div style={{position:"absolute",top:-8,right:4,fontSize:10,
                fontWeight:700,
                color: matched ? "var(--g-700)" : "var(--dang)"}}>
                {!matched && diff !== null ? (diff > 0 ? `+${diff}` : diff) : "✓"}
              </div>
            )}
          </div>
          <button onClick={() => adjustQty(1)}
            style={{minWidth:44,height:48,borderRadius:8,
                    border:"1.5px solid var(--bdr)",background:"#f0fdf4",
                    cursor:"pointer",fontSize:20,fontWeight:800,
                    fontFamily:"inherit",color:"var(--g-700)"}}>+</button>
        </div>
        {onOpenCalc && (
          <button onClick={() => onOpenCalc(p.sku, p.name || p.sku)}
            style={{width:"100%",marginTop:4,height:40,borderRadius:9,
                    border:"1.5px solid var(--bdr)",background:"#f8fafc",
                    cursor:"pointer",fontSize:13,fontWeight:700,
                    fontFamily:"inherit",color:"var(--muted)",
                    display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
            <span style={{fontSize:16}}>🧮</span>
            <span>เครื่องคิดเลข</span>
          </button>
        )}
        {onOrder && (
          <button onClick={onOrder}
            style={{fontSize:12,padding:"4px 8px",borderRadius:6,background:"#eff6ff",
                    color:"#2563eb",border:"1px solid #bfdbfe",cursor:"pointer",marginTop:4,
                    width:"100%",fontFamily:"inherit",fontWeight:600}}>
            📦 สั่ง
          </button>
        )}
      </div>
    </div>
  );
});
