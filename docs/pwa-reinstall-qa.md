# PWA Reinstall QA

Use these steps after changing manifest, Apple touch icon, maskable icon, or service worker cache.

## Android

1. Remove the installed PLP PWA from the home screen/app drawer.
2. In Chrome, clear site data for `staging-teamsplitterplp.vercel.app` if the old icon still appears.
3. Open `https://staging-teamsplitterplp.vercel.app/`.
4. Hard refresh, then install the PWA again.
5. Launch from the home screen.
6. Confirm the launch screen background is light and the icon does not show a black rounded square.
7. Confirm the installed icon uses the clean PLP logo on the warm ivory background.

## iOS

1. Delete the existing PLP Home Screen app.
2. Safari: clear website data for `staging-teamsplitterplp.vercel.app` if needed.
3. Open `https://staging-teamsplitterplp.vercel.app/` in Safari.
4. Add to Home Screen again.
5. Launch from the Home Screen.
6. Confirm the icon and launch screen no longer show the old black rounded-square asset.

## If The Old Icon Persists

1. Verify DevTools/network loads `/manifest.webmanifest?v=3`.
2. Verify the manifest points to `/icons/plp-icon-192-v3.png`, `/icons/plp-icon-512-v3.png`, `/icons/plp-maskable-192-v3.png`, and `/icons/plp-maskable-512-v3.png`.
3. Verify the document head points to `/apple-touch-icon-v3.png`.
4. Open each v3 asset URL directly and confirm the background is warm ivory, not black.
5. Clear browser site data, uninstall the PWA, then install again.
