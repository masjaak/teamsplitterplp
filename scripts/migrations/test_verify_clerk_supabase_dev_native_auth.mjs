import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  decodeJwtMetadata,
  selectJwksKey,
  verifyClerkDevSupabaseToken,
} from "./verify_clerk_supabase_dev_native_auth.mjs";

const key = "sb_publishable_syntheticfixture";
function token({
  iss="https://renewing-colt-76.clerk.accounts.dev",
  role="authenticated",
  alg="RS256",
  kid="TEST_KEY",
  exp=2000000100,
  nbf=1999999900,
  iat=1999999900,
  sub="user_private_synthetic",
}={}) {
  return [
    Buffer.from(JSON.stringify({alg,typ:"JWT",kid})).toString("base64url"),
    Buffer.from(JSON.stringify({iss,role,exp,nbf,iat,sub})).toString("base64url"),
    Buffer.from("synthetic_only").toString("base64url"),
  ].join(".");
}
const fixtureNow = 2000000000;

describe("PLP Clerk TEST to Supabase DEV native JWT verification", () => {
  it("only trusts the exact DEV Clerk issuer and role", () => {
    const m=decodeJwtMetadata(token(),fixtureNow);
    assert.equal(m.correctIssuer,true);
    assert.equal(m.hasAuthenticatedRole,true);
    assert.equal(m.tokenFresh,true);
    assert.equal(decodeJwtMetadata(token({role:"admin"}),fixtureNow).hasAuthenticatedRole,false);
    assert.equal(decodeJwtMetadata(token({iss:"https://other.clerk.accounts.dev"}),fixtureNow).correctIssuer,false);
    assert.equal(decodeJwtMetadata(token({exp:fixtureNow-1}),fixtureNow).tokenFresh,false);
    assert.equal(decodeJwtMetadata(token({alg:"none"}),fixtureNow).algorithm,"UNSUPPORTED");
  });

  it("does not issue network requests for invalid role, issuer, or old token",async () => {
    for(const invalid of [
      token({role:"wrong"}),
      token({iss:"https://other.example.com"}),
      token({exp:fixtureNow-2}),
      token({alg:"HS256"}),
    ]) {
      let calls=0;
      const result=await verifyClerkDevSupabaseToken({
        jwt:invalid,publishableKey:key,nowSeconds:fixtureNow,
        fetcher:async()=>{calls++;throw Error("Unexpected outbound request");},
      });
      assert.equal(result.passedNativeTransport,false);
      assert.equal(calls,0);
    }
  });

  it("compares JWKS kid, key type and signing use without disclosing keys",()=>{
    const m=decodeJwtMetadata(token(),fixtureNow);
    assert.deepEqual(selectJwksKey(m,{keys:[{kid:"TEST_KEY",kty:"RSA",use:"sig",n:"private_fixture"}]}),
      {matched:true,compatibleType:true,compatibleUse:true});
    assert.equal(selectJwksKey(m,{keys:[{kid:"OTHER",kty:"RSA"}]}).matched,false);
    assert.equal(selectJwksKey(m,{keys:[{kid:"TEST_KEY",kty:"EC"}]}).compatibleType,false);
    assert.equal(selectJwksKey(m,{keys:[{kid:"TEST_KEY",kty:"RSA",use:"enc"}]}).compatibleUse,false);
  });

  it("accepts a real-shaped 200 REST response but exposes no owner ID or JWT",async()=>{
    const jwt=token();let calls=0;
    const result=await verifyClerkDevSupabaseToken({
      jwt,publishableKey:key,nowSeconds:fixtureNow,
      fetcher:async(url,options)=>{
        calls++;
        if(calls===1){
          assert.equal(String(url),"https://renewing-colt-76.clerk.accounts.dev/.well-known/jwks.json");
          return {ok:true,status:200,json:async()=>({keys:[{kid:"TEST_KEY",kty:"RSA",use:"sig"}]})};
        }
        assert.equal(String(url).startsWith("https://rlbyswuwtbhssbicgeao.supabase.co/rest/v1/plp_member_self_v1"),true);
        assert.equal(options.headers.apikey,key);
        assert.equal(options.headers.Authorization,"Bearer "+jwt);
        assert.equal(options.method,"GET");
        return {ok:true,status:200,json:async()=>[{convex_id:"secret_owner_fixture"}]};
      },
    });
    assert.equal(calls,2);
    assert.equal(result.passedNativeTransport,true);
    assert.equal(result.rowCountClass,"ONE_OWNER_PROFILE");
    const displayed=JSON.stringify(result);
    assert.equal(displayed.includes("secret_owner_fixture"),false);
    assert.equal(displayed.includes(jwt),false);
    assert.equal(displayed.includes("user_private_synthetic"),false);
    assert.equal(displayed.includes(key),false);
  });

  it("reports HTTP 401 without returning unsafe server body",async()=>{
    let responseBodyRead=false;
    let calls=0;
    const result=await verifyClerkDevSupabaseToken({
      jwt:token(),publishableKey:key,nowSeconds:fixtureNow,
      fetcher:async()=>{
        calls++;
        if(calls===1)return{ok:true,json:async()=>({keys:[{kid:"TEST_KEY",kty:"RSA"}]})};
        return {status:401,ok:false,json:async()=>{responseBodyRead=true;return{token:"no"};}};
      },
    });
    assert.equal(result.supabaseHttpStatus,401);
    assert.equal(result.rowCountClass,"HTTP_ERROR");
    assert.equal(result.passedNativeTransport,false);
    assert.equal(responseBodyRead,false);
  });

  it("fails closed on overbroad RLS query results",async()=>{
    let calls=0;
    await assert.rejects(()=>verifyClerkDevSupabaseToken({
      jwt:token(),publishableKey:key,nowSeconds:fixtureNow,
      fetcher:async()=>{
        calls++;
        if(calls===1)return {ok:true,json:async()=>({keys:[{kid:"TEST_KEY",kty:"RSA"}]})};
        return {ok:true,status:200,json:async()=>[{convex_id:"private1"},{convex_id:"private2"}]};
      },
    }),/PLP_AUTH_RLS_RESPONSE_UNSAFE/);
  });
});
