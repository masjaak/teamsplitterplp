import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isMigrationPreview,
  validateSupabasePreview,
} from "./verify-supabase-dev-data-api.mjs";

const env = {
  VERCEL_ENV: "preview",
  VERCEL_GIT_COMMIT_REF: "migration/plp-supabase-r2",
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
};

function fakeFetch({memberStatus=403,exposeMember=false,roomCount=8,reviewCount=72,cardCount=8,detailCount=2,detailParticipant={},portalValue={portalStatus:"open"},landingStatsValue={signedInMembersCount:995,uniqueCitiesCount:89,activeRoomCount:2,activeRoomLabel:"Jumat Malam",seasonCount:8,updatedAt:1}}={}) {
  const calls=[];
  const fetcher=async(url,options)=>{
    calls.push({url,options});
    if(url.includes("plp_public_rooms_v1"))return {ok:true,status:200,json:async()=>Array.from({length:roomCount},(_,i)=>({convex_id:"room_"+i}))};
    if(url.includes("plp_public_reviews_v1"))return {ok:true,status:200,json:async()=>Array.from({length:reviewCount},(_,i)=>({review_id:"review_"+i}))};
    if(url.includes("plp_public_tournament_cards_v1"))return {ok:true,status:200,json:async()=>Array.from({length:cardCount},(_,i)=>({room_id:"room_"+i}))};
    if(url.includes("plp_public_tournament_detail_v1"))return {ok:true,status:200,json:async()=>Array.from({length:detailCount},(_,i)=>({convex_id:"tournament_"+i,updated_at_ms:1,detail:{tournament:{_id:"tournament_"+i,status:"completed"},room:null,stages:[],participants:[detailParticipant],matches:[]}}))};
    if(url.includes("plp_member_self_v1"))return {ok:memberStatus===200,status:memberStatus,json:async()=>exposeMember?[{convex_id:"PRIVATE"}]:[]};
    if(url.includes("plp_public_portal_status_v1"))return {ok:true,status:200,json:async()=>portalValue};
    if(url.includes("plp_public_landing_stats_v1"))return {ok:true,status:200,json:async()=>landingStatsValue};
    throw new Error("Unexpected URL");
  };
  return {fetcher,calls};
}

describe("Supabase DEV Data API production-safety probe",()=>{
  it("does nothing for production or unrelated preview branches",async()=>{
    assert.equal(isMigrationPreview({...env,VERCEL_ENV:"production"}),false);
    assert.equal(isMigrationPreview({...env,VERCEL_GIT_COMMIT_REF:"staging"}),false);
    const f=fakeFetch();
    const result=await validateSupabasePreview({...env,VERCEL_ENV:"production"},f.fetcher);
    assert.equal(result.mode,"SKIPPED_OTHER_BUILD");
    assert.equal(f.calls.length,0);
  });
  it("verifies public snapshot counts, private member denial and scoped portal status",async()=>{
    const f=fakeFetch();
    const result=await validateSupabasePreview(env,f.fetcher);
    assert.equal(result.mode,"PLP_SUPABASE_DEV_DATA_API_PASS");
    assert.deepEqual(result.counts,{plp_public_rooms_v1:8,plp_public_reviews_v1:72,plp_public_tournament_cards_v1:8});
    assert.equal(result.tournamentDetailRows,2);
    assert.equal(result.memberPrivacy,"ANON_DENIED");
    assert.equal(result.portalStatus,"PUBLIC_FIELDS_ONLY");
    assert.equal(result.landingStats,"PUBLIC_AGGREGATES_ONLY");
    assert.equal(f.calls.length,7);
    assert.ok(f.calls.slice(0,5).every(c=>c.options.method==="GET"));
    assert.ok(f.calls.every(c=>c.options.headers.apikey==="sb_publishable_fixture"));
    assert.equal(f.calls[5].options.method,"POST");
    assert.equal(f.calls[5].options.body,"{}");
    assert.equal(f.calls[6].options.method,"POST");
    assert.equal(f.calls[6].options.body,"{}");
  });
  it("rejects public tournament detail containing private participant identity fields",async()=>{
    const f=fakeFetch({detailParticipant:{sourceProfileId:"private"}});
    await assert.rejects(()=>validateSupabasePreview(env,f.fetcher),/tournament detail.*private/i);
  });
  it("refuses stale tournament projection counts", async()=>{
    const f=fakeFetch({cardCount:7});
    await assert.rejects(()=>validateSupabasePreview(env,f.fetcher),/count\/schema mismatch/);
  });
  it("fails if actual counts drift without final source reconciliation",async()=>{
    const f=fakeFetch({roomCount:7});
    await assert.rejects(()=>validateSupabasePreview(env,f.fetcher),/count\/schema mismatch/);
  });
  it("fails if anonymous clients receive one member record",async()=>{
    const f=fakeFetch({memberStatus:200,exposeMember:true});
    await assert.rejects(()=>validateSupabasePreview(env,f.fetcher),/SECURITY FAIL/);
  });
  it("accepts an empty 200 from RLS, but never a 500 response",async()=>{
    const f=fakeFetch({memberStatus:200,exposeMember:false});
    assert.equal((await validateSupabasePreview(env,f.fetcher)).memberPrivacy,"ANON_DENIED");
    const other=fakeFetch({memberStatus:500});
    await assert.rejects(()=>validateSupabasePreview(env,other.fetcher),/HTTP 500/);
  });
  it("rejects portal settings fields outside the public copy contract", async()=>{
    const f=fakeFetch({portalValue:{portalStatus:"open",adminToken:"secret"}});
    await assert.rejects(()=>validateSupabasePreview(env,f.fetcher),/portal-status RPC returned fields/);
  });
  it("rejects private or malformed landing aggregate fields",async()=>{
    const f=fakeFetch({landingStatsValue:{signedInMembersCount:995,uniqueCitiesCount:89,activeRoomCount:2,activeRoomLabel:"Jumat Malam",seasonCount:8,updatedAt:1,clerkUserId:"private"}});
    await assert.rejects(()=>validateSupabasePreview(env,f.fetcher),/landing-stats RPC returned fields/i);
    const malformed=fakeFetch({landingStatsValue:{signedInMembersCount:-1,uniqueCitiesCount:89,activeRoomCount:2,activeRoomLabel:"Jumat Malam",seasonCount:8,updatedAt:1}});
    await assert.rejects(()=>validateSupabasePreview(env,malformed.fetcher),/landing-stats RPC returned fields/i);
  });
  it("rejects wrong project/key and will not perform network operations",async()=>{
    const f=fakeFetch();
    await assert.rejects(()=>validateSupabasePreview({...env,VITE_SUPABASE_URL:"https://suvtgnqkjbafvaqcnpes.supabase.co"},f.fetcher),/isolated Supabase DEV/);
    await assert.rejects(()=>validateSupabasePreview({...env,VITE_SUPABASE_PUBLISHABLE_KEY:"service_role_secret"},f.fetcher),/public key/);
    assert.equal(f.calls.length,0);
  });
});
