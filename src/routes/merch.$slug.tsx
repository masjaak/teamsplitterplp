import { createFileRoute } from "@tanstack/react-router";
import { getProductBySlug } from "@/data/merch";
import { ProductDetail } from "@/features/merch/ProductDetail";
import { ProductNotFound } from "@/features/merch/ProductNotFound";

export const Route = createFileRoute("/merch/$slug")({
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
});

function MerchDetailRoute() {
  const { slug } = Route.useParams();
  const product = getProductBySlug(slug);

  if (!product) {
    return <ProductNotFound />;
  }

  return <ProductDetail product={product} />;
}
