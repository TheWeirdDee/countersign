import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {test} from '@playwright/test';
import {STORE} from './urls';
import {createSignedFetch,MemoryLedger} from '../packages/agent/src/index';
import {concordiumPaymentScheme} from '../packages/agent/src/pay';
import {signRequest} from '../packages/core/src/index';
test('one testnet payment cannot execute stock checks twice',async()=>{
test.skip(process.env.E2E_TESTNET_PAYMENTS!=='1','Opt in: spends 0.01 test CCD from the local demo wallet.');
test.setTimeout(150000);
const root=process.cwd();
const key=JSON.parse(await readFile(root+'/.countersign/agents/ada.jwk','utf8'));
const wallet=JSON.parse(await readFile(root+'/.countersign/wallets/owner-a.json','utf8'));
const sa='https://ada-countersign.vercel.app/.well-known/http-message-signatures-directory';
let captured='';let tx='';
const signed=createSignedFetch({key,signatureAgent:sa,maxRateLimitRetries:0,fetchImpl:async(input,init)=>{const h=new Headers(init?.headers);captured=h.get('payment-signature')||captured;return fetch(input,init);},payments:{scheme:concordiumPaymentScheme(wallet),budget:{maxPerRequest:{CCD:'0.02'},maxPerDay:{CCD:'0.02'}},ledger:new MemoryLedger()},onPayment:p=>{tx=p.transaction??'';}});
const first=await signed(`${STORE}/api/stock?sku=NW-1001`);
assert.equal(first.status,200,await first.clone().text());assert.ok(tx);assert.ok(captured);
console.log(JSON.stringify({check:'fresh testnet payment through updated middleware',status:first.status,transaction:tx}));
for(const sku of ['NW-1001','NW-1002']){const url=`${STORE}/api/stock?sku=`+sku;const h=await signRequest({method:'GET',url},{key,signatureAgent:sa});const r=await fetch(url,{headers:{...h,'payment-signature':captured}});const body=await r.json();assert.equal(r.status,402);assert.equal(body.reason,'payment_invalid');console.log(JSON.stringify({check:'consumed payment refused',sku,status:r.status,reason:body.reason}));}

});
