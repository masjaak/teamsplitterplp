import type { PublicSocialLink } from "@/features/landing/PublicChrome";
import { faqItems } from "@/features/landing/landingContentData";

export function buildLandingStructuredData(socialLinks: PublicSocialLink[]) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        name: "Pak Login Pak",
        alternateName: "PLP",
        url: "https://pakloginpak.web.id",
        description: "Komunitas MLBB bapak-bapak yang rapi, kompetitif, santai, dan solid.",
        sameAs: socialLinks.map((item) => item.url),
      },
      { "@type": "WebSite", name: "Pak Login Pak", url: "https://pakloginpak.web.id" },
      {
        "@type": "FAQPage",
        mainEntity: faqItems.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      },
    ],
  };
}
