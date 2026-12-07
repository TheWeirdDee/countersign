import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {anchorPayload,GENESIS_HASH,recordHash} from "@countersign/core";
import {AccountAddress} from "@concordium/web-sdk";
const trusted="4CjZMCGDkXFvm64WdhPveXrxz2TEyx2txYTP1yzJmUJvEWRwvd";
afterEach(()=>vi.unstubAllEnvs());
const state=vi.hoisted(()=>({rows:[] as any[],site:{} as any,anchor:undefined as any,status:undefined as any,down:false}));
vi.mock("server-only",()=>({}));
vi.mock("@countersign/db",()=>({q:vi.fn(),q1:vi.fn(),tx:async(fn:any)=>fn({query:async(sql:string)=>({rows:sql.includes("from decisions")?state.rows:sql.includes("from sites")?[state.site]:sql.includes("from anchors")?(state.anchor?[state.anchor]:[]):[]})})}));
vi.mock("@countersign/agent/concordium",()=>({grpcClient:()=>({getBlockItemStatus:async()=>{if(state.down)throw Error("offline");return state.status;}})}));
import {verifySiteChain} from "../src/lib/record";
beforeEach(async()=>{
 vi.stubEnv("ANCHOR_ACCOUNT",trusted);state.rows=[];state.down=false;let prev=GENESIS_HASH;
 for(let seq=1;seq<=3;seq++){const entry={seq,prevHash:prev,path:`/${seq}`};const hash=await recordHash(entry,prev);state.rows.push({id:String(seq),seq:String(seq),entry,prev_hash:prev,record_hash:hash});prev=hash;}
 state.site={chain_seq:"3",chain_head:prev};state.anchor={to_seq:"3",chain_head:prev,tx_hash:"a".repeat(64)};
 state.status={status:"finalized",outcome:{summary:{type:"accountTransaction",transactionType:"registerData",sender:AccountAddress.fromBase58(trusted),dataRegistered:{data:Buffer.from(anchorPayload("site",3,prev)).toString("hex")}}}};
});
it("matches the recomputed record to a finalized external anchor",async()=>{const r=await verifySiteChain("site");expect(r.ok).toBe(true);expect(r.evidence).toContain("Matched finalized");});
it("rejects an anchor changed in the database",async()=>{state.anchor.chain_head="f".repeat(64);const r=await verifySiteChain("site");expect(r.ok).toBe(false);expect(r.brokenAt?.why).toContain("Concordium data");});
it("rejects a removed tail against the stored head",async()=>{state.rows.pop();expect((await verifySiteChain("site")).ok).toBe(false);});
it("rejects a removed tail even when the database head is rewritten",async()=>{state.rows.pop();state.site={chain_seq:"2",chain_head:state.rows[1].record_hash};expect((await verifySiteChain("site")).ok).toBe(false);});
it("does not claim anchor verification while the node is unavailable",async()=>{state.down=true;expect((await verifySiteChain("site")).evidence).toContain("Internal consistency only");});
it("rejects a committed but unfinalized anchor",async()=>{state.status.status="committed";expect((await verifySiteChain("site")).ok).toBe(false);});
it("labels an unanchored record as internal consistency only",async()=>{state.anchor=undefined;expect((await verifySiteChain("site")).evidence).toContain("no finalized anchor");});

it("rejects an anchor submitted by another account",async()=>{vi.stubEnv("ANCHOR_ACCOUNT","another-account");const r=await verifySiteChain("site");expect(r.ok).toBe(false);expect(r.brokenAt?.why).toContain("trusted account");});
it("does not claim external proof without a trusted anchor account",async()=>{vi.stubEnv("ANCHOR_ACCOUNT","");expect((await verifySiteChain("site")).evidence).toContain("no trusted anchor account");});
