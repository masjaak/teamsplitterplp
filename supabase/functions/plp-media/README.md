# Private R2 media proxy

`GET /functions/v1/plp-media?publicId=<uuid>` is usable as an image URL. It streams bytes only when the random alias maps to a verified object still referenced by an active landing asset or a visible, non-archived merch product. It never accepts or returns a Convex storage ID and does not redirect or return an object key. Profile, announcement, room, and other private media are not served by this endpoint.

The function is public so published landing images and visible merch product images can load without login. Its database lookup uses the server-only Supabase service role key and checks an active landing asset or a visible, non-archived product before returning an R2 object key. A new DEV-only `plp_public_landing_assets_v1` projection returns only public media aliases and editorial fields, including canonical Upcoming Event slides; Home and About can use it behind `VITE_PLP_SUPABASE_LANDING_ASSETS`. The DEV-only merch catalog projection returns typed product fields and random media aliases behind `VITE_PLP_SUPABASE_PUBLIC_MERCH` (off). These migrations and functions are source-only and not deployed. The legacy `communitySettings.upcomingEvents` fallback and all landing-asset and merch admin writes remain on Convex. The bucket remains private and has no `r2.dev` or custom domain.

Before a DEV deployment, configure these Edge Function secrets for project `rlbyswuwtbhssbicgeao`:

- `CLOUDFLARE_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`, scoped to read only on `plp-media-dev`
- `R2_EXPECTED_BUCKET=plp-media-dev`

Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Do not add these values to browser or Vercel client variables. The function fails closed when a credential is missing or a project/bucket pair does not match.

This source is not deployed. No real R2 request or end-to-end image read has been verified. Upcoming Event carousel uploads, admin writes, and private member/room media remain on the existing path.
