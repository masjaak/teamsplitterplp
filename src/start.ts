import { createStart, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// NOTE: Clerk's server-side `clerkMiddleware()` is intentionally NOT
// registered here. This project deploys to Vercel as an SPA-only build
// (vercel.json: framework=vite, outputDirectory=dist/client) so server
// middleware can't run. ClerkProvider in `routes/__root.tsx` handles
// auth fully client-side — sign-in/sign-up flow + useUser() hooks all
// work without server middleware. Switch to full SSR adapter later
// when ready, then re-enable clerkMiddleware here.
export const startInstance = createStart(() => ({
  requestMiddleware: [errorMiddleware],
}));
