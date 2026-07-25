import { createFileRoute, redirect } from "@tanstack/react-router";
import type { ReactNode } from "react";

export const Route = createFileRoute("/merch/order-success")({
  head: () => ({
    meta: [
      { title: "Detail Permintaan — Merch Pak Login Pak" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: OrderSuccessRedirect,
});

function OrderSuccessRedirect() {
  // If someone navigates to /merch/order-success without an order number,
  // redirect to /merch
  if (typeof window !== "undefined") {
    window.location.href = "/merch";
  }
  return null;
}