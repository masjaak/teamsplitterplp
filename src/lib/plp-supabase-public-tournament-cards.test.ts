import { describe, expect, it, vi } from "vitest";
import {
  listSupabaseDevPublicTournamentCards,
  useSupabaseDevPublicTournamentCards,
} from "./plp-supabase-public-tournament-cards";

const valid = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
};
const card = {
  room_id: "room_test_123",
  title: "PLP Friendly",
  status: "Open",
  match_label: "20:00",
  timezone_label: "WIB",
  champion: null,
  bracket_status: null,
  created_at_ms: 1770000000000,
};

describe("PLP Supabase public tournament cards migration", () => {
  it("allows only explicitly selected DEV staging mode", () => {
    expect(useSupabaseDevPublicTournamentCards(valid)).toBe(true);
    expect(useSupabaseDevPublicTournamentCards({...valid, VITE_PLP_BACKEND_SOURCE:"supabase_dev_public_reads"})).toBe(true);
    expect(useSupabaseDevPublicTournamentCards({...valid, VITE_PLP_RUNTIME_ENVIRONMENT:"production"})).toBe(false);
    expect(useSupabaseDevPublicTournamentCards({...valid, VITE_PLP_BACKEND_SOURCE:"convex"})).toBe(false);
  });

  it("rejects PROD endpoint and missing keys before networking", async () => {
    const fetcher = vi.fn();
    await expect(listSupabaseDevPublicTournamentCards(
      {...valid, VITE_SUPABASE_URL:"https://suvtgnqkjbafvaqcnpes.supabase.co"}, fetcher as unknown as typeof fetch,
    )).rejects.toThrow(/pinned Supabase DEV/);
    await expect(listSupabaseDevPublicTournamentCards(
      {...valid, VITE_SUPABASE_PUBLISHABLE_KEY:undefined}, fetcher as unknown as typeof fetch,
    )).rejects.toThrow(/publishable key/);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("matches Convex publicTournamentList without exposing room codes", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok:true,status:200,json:async()=>[card],
    }));
    const rows = await listSupabaseDevPublicTournamentCards(valid, fetcher as unknown as typeof fetch);
    expect(rows).toEqual([{
      id:"room_test_123",title:"PLP Friendly",status:"Open",
      matchLabel:"20:00",timezoneLabel:"WIB",champion:null,bracketStatus:null,
    }]);
    const [url,options] = fetcher.mock.calls[0];
    expect(String(url)).toContain("plp_public_tournament_cards_v1");
    expect(String(url)).not.toContain("room_code");
    expect(options?.headers).toEqual({apikey:valid.VITE_SUPABASE_PUBLISHABLE_KEY,accept:"application/json"});
  });

  it("fails closed on backend errors, excess rows, or extra private fields", async () => {
    const error = vi.fn(async ()=>({ok:false,status:401,json:async()=>({secret:"never return"})}));
    await expect(listSupabaseDevPublicTournamentCards(valid,error as unknown as typeof fetch)).rejects.toThrow("HTTP 401");
    const privateField = vi.fn(async ()=>({ok:true,status:200,json:async()=>[{...card,room_code:"leak"}]}));
    await expect(listSupabaseDevPublicTournamentCards(valid,privateField as unknown as typeof fetch)).rejects.toThrow();
    const overflow = vi.fn(async ()=>({ok:true,status:200,json:async()=>Array.from({length:13},()=>card)}));
    await expect(listSupabaseDevPublicTournamentCards(valid,overflow as unknown as typeof fetch)).rejects.toThrow();
  });
});
