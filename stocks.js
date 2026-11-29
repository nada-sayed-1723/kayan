const LIST = [
 ['COMI','Commercial International Bank (CIB)','البنك التجاري الدولي'],['HRHO','EFG Holding','إي إف جي هيرميس'],['TMGH','Talaat Moustafa Group','طلعت مصطفى'],
 ['SWDY','Elsewedy Electric','السويدي إليكتريك'],['EFIH','e-finance','إي فاينانس'],['ETEL','Telecom Egypt','المصرية للاتصالات'],['ORWE','Oriental Weavers','النساجون الشرقيون'],
 ['ABUK','Abou Kir Fertilizers','أبو قير للأسمدة'],['MFPC','Misr Fertilizers (MOPCO)','مصر لإنتاج الأسمدة'],['ALCN','Alexandria Container','الإسكندرية للحاويات'],['AMOC','Alexandria Mineral Oils','أموك'],
 ['SKPC','Sidi Kerir Petrochemicals','سيدي كرير'],['PHDC','Palm Hills Development','بالم هيلز'],['ORAS','Orascom Construction','أوراسكوم للإنشاءات'],['FWRY','Fawry','فوري'],
 ['EAST','Eastern Company','الشرقية للدخان'],['CLHO','Cleopatra Hospital','مستشفى كليوباترا'],['JUFO','Juhayna Food','جهينة'],['EGAL','Egypt Aluminium','مصر للألومنيوم'],
 ['ADIB','Abu Dhabi Islamic Bank Egypt','مصرف أبوظبي الإسلامي'],['CIEB','Credit Agricole Egypt','كريدي أجريكول'],['HELI','Heliopolis Housing','مصر الجديدة للإسكان'],
 ['OCDI','SODIC','سوديك'],['BTFH','Beltone Holding','بلتون'],['EKHOA','Egypt Kuwait Holding','القابضة المصرية الكويتية'],['TALM','Taaleem Management','تعليم'],['ISPH','Ibnsina Pharma','ابن سينا فارما'],['EMFD','Emaar Misr','إعمار مصر']
];
let cache = { at: 0, rows: [], live: false, source: 'sample' };
async function one([sym,name,ar]) {
  try {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${sym}.CA?range=10d&interval=1d`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(8000) });
    const j = await r.json(); const d = j.chart.result[0];
    const pts = d.timestamp.map((t,i)=>[t,d.indicators.quote[0].close[i]]).filter(p=>p[1]!=null);
    const [a,b] = [pts[pts.length-1], pts[pts.length-2]];
    const price = a[1], prev = b ? b[1] : a[1];
    return { symbol: sym, name, ar, price: +price.toFixed(2), prev: +prev.toFixed(2), change: +(price-prev).toFixed(2), pct: +((price-prev)/prev*100).toFixed(2), asof: new Date(a[0]*1000).toISOString().slice(0,10), live: true };
  } catch (e) { return null; }
}
// Sample values (NOT live) used only when the data source fails for a symbol.
const SAMPLE = { COMI:[126.5,0.4],HRHO:[21.6,-0.8],TMGH:[58,1.1],SWDY:[47.7,0.2],EFIH:[25.1,-0.3],ETEL:[32.8,0.9],ORWE:[25,0.1] };
async function refresh() {
  const res = await Promise.all(LIST.map(one));
  const rows = LIST.map((l,i)=>{
    if (res[i]) return res[i];
    const s = SAMPLE[l[0]] || [20+i*3.3, ((i*37)%30-15)/10];
    const price=+s[0].toFixed(2), pct=+s[1].toFixed(2);
    return { symbol:l[0], name:l[1], ar:l[2], price, prev:price, change:+(price*pct/100).toFixed(2), pct, asof:null, live:false };
  });
  const liveN = rows.filter(r=>r.live).length;
  cache = { at: Date.now(), rows, live: liveN>0, liveCount: liveN, total: rows.length };
}
async function getStocks() { if (Date.now()-cache.at > 5*60*1000) await refresh(); return cache; }
module.exports = { getStocks, LIST };
