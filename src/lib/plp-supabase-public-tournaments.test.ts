import {describe,it,expect,vi} from "vitest";
import {listPublicTournamentSummariesDev} from "./plp-supabase-public-tournaments";

const dev = {
 VITE_PLP_RUNTIME_ENVIRONMENT:"staging",
 VITE_PLP_BACKEND_SOURCE:"supabase_dev_tournaments",
 VITE_SUPABASE_URL:"https://rlbyswuwtbhssbicgeao.supabase.co",
 VITE_SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture",
};
const row={
 convex_id:"t_synthetic",room_id:"room_123",name:"Synthetic",
 participant_mode:"team",team_size:5,format_preset:"single_elimination",
 status:"registration_open",active_stage_id:null,created_at_ms:1,
 updated_at_ms:2,started_at_ms:null,completed_at_ms:null,
};
describe("PLP tournament public read shadow adapter",()=>{
 it("rejects production, missing source opt-in or wrong project",async()=>{
  const fetcher=vi.fn();
  for(const env of [
   {...dev,VITE_PLP_RUNTIME_ENVIRONMENT:"production"},
   {...dev,VITE_PLP_BACKEND_SOURCE:"convex"},
   {...dev,VITE_SUPABASE_URL:"https://suvtgnqkjbafvaqcnpes.supabase.co"},
  ]){
   await expect(listPublicTournamentSummariesDev(env,fetcher as unknown as typeof fetch)).rejects.toThrow();
  }
  expect(fetcher).not.toHaveBeenCalled();
 });
 it("reads safe public rows and excludes admin fields",async()=>{
  const fetcher=vi.fn(async(_url:RequestInfo|URL,_init?:RequestInit)=>({
   ok:true,status:200,json:async()=>[row],
  }));
  const result=await listPublicTournamentSummariesDev(dev,fetcher as unknown as typeof fetch);
  expect(result).toHaveLength(1);
  expect(result[0]).toEqual({
   id:row.convex_id,roomId:row.room_id,name:row.name,
   participantMode:row.participant_mode,teamSize:row.team_size,
   formatPreset:row.format_preset,status:row.status,activeStageId:null,
   createdAt:1,updatedAt:2,startedAt:null,completedAt:null,
  });
  const [url,init]=fetcher.mock.calls[0];
  expect(String(url)).toContain("plp_public_tournaments_v1");
  expect(init?.headers).toEqual({apikey:dev.VITE_SUPABASE_PUBLISHABLE_KEY,accept:"application/json"});
  expect(String(url)).not.toContain("created_by");
 });
 it("fails closed on a draft, unexpected columns or HTTP error",async()=>{
  const fetcher=vi.fn(async()=>({ok:true,status:200,json:async()=>[{...row,status:"draft"}]}));
  await expect(listPublicTournamentSummariesDev(dev,fetcher as unknown as typeof fetch)).rejects.toThrow();
  const unsafe=vi.fn(async()=>({ok:true,status:200,json:async()=>[{...row,created_by:"admin"}]}));
  await expect(listPublicTournamentSummariesDev(dev,unsafe as unknown as typeof fetch)).rejects.toThrow();
  const error=vi.fn(async()=>({ok:false,status:403,json:async()=>({token:"do-not-log"})}));
  await expect(listPublicTournamentSummariesDev(dev,error as unknown as typeof fetch)).rejects.toThrow("HTTP 403");
 });
});
