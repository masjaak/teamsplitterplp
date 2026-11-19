# Private R2 media proxy

`GET /functions/v1/plp-media?publicId=<uuid>` is usable as an image URL. It streams bytes only when the random alias maps to a verified object that is still referenced by an active `landing_image_assets` record. It never accepts or returns a Convex storage ID and does not redirect or return an object key. Profile, announcement, room, and other private media are not served by this endpoint.

The function is public so published landing images can load without login. Its database lookup uses the server-only Supabase service role key and filters active landing assets before returning an R2 object key. The public alias stays in the private R2 registry; a public application projection still needs to return that alias to the page before the function can be wired into the UI. The bucket remains private and has no `r2.dev` or custom domain.

Before a DEV deployment, configure these Edge Function secrets for project `rlbyswuwtbhssbicgeao`:

- `CLOUDFLARE_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`, scoped to read only on `plp-media-dev`
- `R2_EXPECTED_BUCKET=plp-media-dev`

Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Do not add these values to browser or Vercel client variables. The function fails closed when a credential is missing or a project/bucket pair does not match.

This source is not deployed. No real R2 request or end-to-end image read has been verified.
