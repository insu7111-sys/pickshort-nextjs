
import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/"],
    },
    sitemap: [
      "https://pickshort-nextjs-y3hl.vercel.app/sitemap.xml",
      "https://pickshort-nextjs-y3hl.vercel.app/video-sitemap.xml",
    ],
  };
}
