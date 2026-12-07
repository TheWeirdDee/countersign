import {describe,it,expect} from "vitest";
import {GENESIS_HASH,recordHash,verifyChain,verifyCheckpoint,type ChainRow} from "../src/chain";
async function fixture() {
 const rows:ChainRow[]=[];let prev=GENESIS_HASH;
 for(let seq=1;seq<=3;seq++){const entry={seq,prevHash:prev,request:{path:`/item/${seq}`}};const hash=await recordHash(entry,prev);rows.push({id:String(seq),seq,prevHash:prev,recordHash:hash,entry});prev=hash;}
 return rows;
}
describe("record integrity",()=>{
 it("verifies a complete chain and its independent checkpoint",async()=>{const rows=await fixture();expect((await verifyChain(rows)).ok).toBe(true);expect(verifyCheckpoint(rows,3,rows[2]!.recordHash)).toBe("matched");});
 it("detects edited contents, deleted middle records, and reordered records",async()=>{const rows=await fixture();expect((await verifyChain([rows[0]!,rows[2]!])).ok).toBe(false);expect((await verifyChain([rows[1]!,rows[0]!,rows[2]!])).ok).toBe(false);rows[1]!.entry.request={path:"/forged"};expect((await verifyChain(rows)).ok).toBe(false);});
 it("detects sequence metadata tampering",async()=>{const rows=await fixture();rows[1]!.seq=5;expect((await verifyChain(rows)).ok).toBe(false);});
 it("detects a removed anchored tail even if the remaining links are consistent",async()=>{const rows=await fixture();expect((await verifyChain(rows.slice(0,2))).ok).toBe(true);expect(verifyCheckpoint(rows.slice(0,2),3,rows[2]!.recordHash)).toBe("mismatch");});
 it("detects a rewritten chain against the external hash",async()=>{const rows=await fixture();expect(verifyCheckpoint(rows,3,"f".repeat(64))).toBe("mismatch");});
 it("distinguishes a retained boundary from an unavailable checkpoint",async()=>{const rows=await fixture();expect(verifyCheckpoint(rows.slice(1),1,rows[0]!.recordHash)).toBe("matched");expect(verifyCheckpoint(rows.slice(2),1,rows[0]!.recordHash)).toBe("unavailable");});
});
