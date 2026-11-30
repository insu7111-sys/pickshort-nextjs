
import products from "../../data/products.json";

const SITE_URL = "https://pickshort-nextjs-y3hl.vercel.app";

export const dynamic = "force-dynamic";

type VideoProduct = {
  id: string;
  title: string;
  description: string;
  videoUrl?: string;
  videoThumbnailUrl?: string;
  videoDuration?: number;
  videoUploadDate?: string;
};

// XML 특수문자 안전 처리
function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// 상대 주소를 절대 주소로 변환
function toAbsoluteUrl(value?: string): string | null {
  if (!value?.trim()) {
    return null;
  }

  try {
    const url = new URL(value, SITE_URL);

    if (
      url.protocol !== "https:" &&
      url.protocol !== "http:"
    ) {
      return null;
    }

    return url.href;
  } catch {
    return null;
  }
}

// 동영상 전용 사이트맵 생성
export async function GET() {
  const videoEntries = (products as VideoProduct[])
    .map((product) => {
      const videoUrl = toAbsoluteUrl(product.videoUrl);

      const thumbnailUrl = toAbsoluteUrl(
        product.videoThumbnailUrl
      );

      // 필수 동영상 정보가 없는 상품 제외
      if (
        !videoUrl ||
        !thumbnailUrl ||
        !product.id ||
        !product.title?.trim() ||
        !product.description?.trim()
      ) {
        return null;
      }

      const pageUrl =
        `${SITE_URL}/product/${encodeURIComponent(product.id)}`;

      const duration = Math.round(
        product.videoDuration ?? 0
      );

      const durationXml =
        Number.isFinite(duration) &&
        duration >= 1 &&
        duration <= 28800
          ? `<video:duration>${duration}</video:duration>`
          : "";

      const uploadDate = product.videoUploadDate;

      const publicationDateXml =
        uploadDate &&
        /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2}))?$/.test(uploadDate) &&
        Number.isFinite(Date.parse(uploadDate))
          ? `<video:publication_date>${escapeXml(uploadDate)}</video:publication_date>`
          : "";

      return `
  <url>
    <loc>${escapeXml(pageUrl)}</loc>
    <video:video>
      <video:thumbnail_loc>${escapeXml(thumbnailUrl)}</video:thumbnail_loc>
      <video:title>${escapeXml(product.title.slice(0, 100))}</video:title>
      <video:description>${escapeXml(product.description.slice(0, 2048))}</video:description>
      <video:content_loc>${escapeXml(videoUrl)}</video:content_loc>
      ${durationXml}
      ${publicationDateXml}
    </video:video>
  </url>`;
    })
    .filter((entry): entry is string => entry !== null)
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset
  xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
  xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${videoEntries}
</urlset>`;

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
