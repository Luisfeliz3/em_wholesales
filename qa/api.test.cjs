const {test}=require('node:test');
const assert=require('node:assert/strict');
const base=new URL(process.env.QA_API_URL || 'http://localhost:4000/api/');
if(!['localhost','127.0.0.1','[::1]'].includes(base.hostname)) throw Error('Use a local QA API only');
async function request(path,options){const r=await fetch(new URL(path,base),{...options,signal:AbortSignal.timeout(10000)});return {status:r.status,body:await r.json()};}
test('health and database ready',async()=>{const r=await request('health');assert.equal(r.status,200);assert.equal(r.body.database,'connected');});
test('catalog returns active products and pagination',async()=>{const r=await request('products?limit=1');assert.equal(r.status,200);assert.ok(Array.isArray(r.body.data));assert.ok(r.body.data.length<=1);assert.ok(r.body.data.every(p=>p.isActive===true));assert.equal(r.body.pagination.page,1);});
for(const path of ['cart','profile','orders/myorders','orders','admin/products']) test('anonymous denied: '+path,async()=>{const r=await request(path);assert.ok([401,403].includes(r.status),String(r.status));});
test('unknown endpoint returns 404',async()=>assert.equal((await request('qa-nonexistent/route')).status,404));
test('invalid product ID should be a client error',async()=>assert.ok([400,404].includes((await request('products/not-an-id')).status)));
test('invalid search syntax should not produce server error',async()=>assert.ok((await request('products?search=%5B')).status<500));
test('malformed attributes should return 400',async()=>assert.equal((await request('products?attributes=%7B')).status,400));
test('invalid page should return 400',async()=>assert.equal((await request('products?page=0')).status,400));
