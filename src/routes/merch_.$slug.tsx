import { createFileRoute } from "@tanstack/react-router";
import { getProductBySlug } from "@/data/merch";
import { useMerchProductBySlug } from "@/lib/use-merch";
import { ProductDetail } from "@/features/merch/ProductDetail";
import { ProductNotFound } from "@/features/merch/ProductNotFound";

export const Route = createFileRoute("/merch_/$slug")({
  head: ({ params }) => {
    const product = getProductBySlug(params.slug);
    if (!product) {
      return {
        meta: [
          { title: "Merch Tidak Ditemukan — Pak Login Pak" },
          { name: "robots", content: "noindex" },
        ],
      };
    }
    return {
      meta: [
        { title: `${product.name} — Merch Pak Login Pak` },
        { name: "description", content: product.shortDescription },
        {
          property: "og:title",
          content: `${product.name} — Merch Pak Login Pak`,
        },
        { property: "og:description", content: product.shortDescription },
        { property: "og:type", content: "website" },
        {
          property: "og:url",
          content: `https://pakloginpak.web.id/merch/${product.slug}`,
        },
        { property: "og:image", content: `https://pakloginpak.web.id${product.images[0]?.src}` },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: `${product.name} — Merch Pak Login Pak` },
        {
          name: "twitter:description",
          content: product.shortDescription,
        },
        { name: "robots", content: "index, follow" },
      ],
      links: [
        {
          rel: "canonical",
          href: `https://pakloginpak.web.id/merch/${product.slug}`,
        },
      ],
    };
  },
  component: MerchDetailRoute,
  errorComponent: MerchDetailError,
});

function MerchDetailError() {
  return <ProductNotFound />;
}

function MerchDetailRoute() {
  const { slug } = Route.useParams();
  const product = useMerchProductBySlug(slug);

  if (product === undefined) {
    return (
      <main className="min-h-screen bg-[var(--surface-body)]">
        <header className="border-b border-[var(--line)] bg-white">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
            <span className="text-sm font-bold text-[var(--ink)]">Pak Login Pak</span>
          </div>
        </header>
      </main>
    );
  }

  if (!product) {
    return <ProductNotFound />;
  }

  return <ProductDetail product={product} />;
}
