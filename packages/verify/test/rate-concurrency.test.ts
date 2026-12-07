import {afterAll,beforeAll,expect,it,vi} from "vitest";
// Opt in with COUNTERSIGN_DB_TEST=1 and DATABASE_URL. Only a uniquely named
// disposable table is touched; no application sites, rules, or buckets are used.
const state=vi.hoisted(()=>({table:`audit_rate_${Date.now()}_${Math.random().toString(16).slice(2)}`}));
vi.mock("@countersign/db",async(importOriginal)=>{
 const real=await importOriginal<typeof import("@countersign/db")>();
 return {...real,tx:async(fn:any)=>real.tx(async(c)=>fn({query:(sql:string,args:unknown[])=>c.query(sql.replaceAll("rate_buckets",state.table),args as never[])}))};
});
import {q,db} from "@countersign/db";
import {pgStore} from "../src/pg-store";
const enabled=process.env.COUNTERSIGN_DB_TEST==="1";
beforeAll(async()=>{if(enabled)await q(`create table ${state.table} (site_id text,owner_account text,rule_id text,tokens double precision,updated_at timestamptz,primary key(site_id,owner_account,rule_id))`);});
afterAll(async()=>{if(enabled){await q(`drop table if exists ${state.table}`);await db().end();}});
it.skipIf(!enabled)("concurrent first requests share one owner bucket; other owners remain independent",async()=>{
 const results=await Promise.all(Array.from({length:20},()=>pgStore.takeRateToken("site","owner","rule",5)));
 expect(results.filter(r=>r.allowed)).toHaveLength(5);
 expect((await pgStore.takeRateToken("site","other-owner","rule",5)).allowed).toBe(true);
},60000);
