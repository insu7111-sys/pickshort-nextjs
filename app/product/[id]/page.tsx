import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import products from "@/data/products.json";
import { createClient } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";

const SITE_URL =
  "https://pickshort-nextjs-y3hl.vercel.app";

type Product = {
  id: string;
  category: string;
  title: string;
  description: string;
  name: string;
  priceLabel: string;
  videoUrl: string;
  imageUrl?: string;

  // 동영상 SEO 메타데이터
  videoThumbnailUrl?: string;
  videoDuration?: number;
  videoWidth?: number;
  videoHeight?: number;
  videoUploadDate?: string;

  affiliateUrl: string;
  tags: string[];
};

type PageProps = {
  params: Promise<{ id: string }>;
};

// 상품 정보 불러오기
const getProduct = cache(async (
  id: string
): Promise<Product | null> => {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("is_published", true);

  if (error) {
    throw new Error("상품 정보를 불러오지 못했습니다.");
  }

  const item = (data ?? []).find(
    (row) => String(row.id) === id
  );

  if (item) {
    return {
      id: String(item.id),
      category: item.category ?? "생활",
      title: item.title ?? "",
      description: item.description ?? "",
      name: item.name ?? item.title ?? "",
      priceLabel: item.price_label ?? "가격 확인",
      videoUrl: item.video_url ?? "",
      imageUrl: item.image_url ?? undefined,
      videoThumbnailUrl: item.video_thumbnail_url ?? undefined,
      videoDuration: item.video_duration ?? undefined,
      videoWidth: item.video_width ?? undefined,
      videoHeight: item.video_height ?? undefined,
      videoUploadDate:
        item.video_upload_date &&
        Number.isFinite(Date.parse(item.video_upload_date))
          ? new Date(item.video_upload_date)
              .toISOString()
              .replace(/\.\d{3}Z$/, "Z")
          : undefined,
      affiliateUrl: item.affiliate_url ?? "",
      tags: Array.isArray(item.tags)
        ? item.tags
        : [],
    };
  }

  const localProduct = (products as Product[]).find(
    (product) => String(product.id) === id
  );

  return localProduct ?? null;
});

// 동영상 SEO용 절대 URL 생성
function toAbsoluteUrl(value?: string): string | undefined {
  if (!value?.trim()) {
    return undefined;
  }

  try {
    const url = new URL(value, SITE_URL);

    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return undefined;
    }

    return url.href;
  } catch {
    return undefined;
  }
}

// 구글 VideoObject 구조화 데이터 생성
function createVideoObject(product: Product) {
  const contentUrl = toAbsoluteUrl(product.videoUrl);
  const thumbnailUrl = toAbsoluteUrl(product.videoThumbnailUrl);
  const uploadDate = product.videoUploadDate;
  const duration = product.videoDuration;

  if (
    !contentUrl ||
    !thumbnailUrl ||
    !uploadDate ||
    !product.title.trim() ||
    !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2}))?$/.test(uploadDate) ||
    !Number.isFinite(Date.parse(uploadDate))
  ) {
    return null;
  }

  const pageUrl =
    `${SITE_URL}/product/${encodeURIComponent(product.id)}`;

  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    "@id": `${pageUrl}#video`,
    name: product.title,
    description:
      product.description ||
      `${product.title} 상품 소개 영상입니다.`,
    thumbnailUrl: [thumbnailUrl],
    uploadDate,
    contentUrl,
    url: pageUrl,

    ...(typeof duration === "number" &&
    Number.isFinite(duration) &&
    duration > 0
      ? {
          duration: `PT${Math.max(1, Math.round(duration))}S`,
        }
      : {}),

    ...(product.videoWidth
      ? { width: product.videoWidth }
      : {}),

    ...(product.videoHeight
      ? { height: product.videoHeight }
      : {}),

    inLanguage: "ko-KR",
  };
}

// 상품별 검색엔진 SEO 자동 생성
export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { id } = await params;
  const product = await getProduct(id);

  if (!product) {
    return {
      title: "상품을 찾을 수 없습니다 | 픽숏",
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const title = `${product.title} | 픽숏 PickShort`;

  const shareImage = toAbsoluteUrl(
    product.videoThumbnailUrl || product.imageUrl
  );

  const description =
    product.description ||
    `${product.title} 추천 상품을 픽숏에서 만나보세요.`;

  const url =
    `${SITE_URL}/product/${encodeURIComponent(id)}`;

  return {
    title,
    description,

    keywords: [
      product.title,
      product.name,
      product.category,
      "픽숏",
      "PickShort",
      "추천 상품",
      "쿠팡 추천 상품",
      ...(product.tags || []),
    ],

    alternates: {
      canonical: url,
    },

    robots: {
      index: true,
      follow: true,
    },

    openGraph: {
      title,
      description,
      url,
      siteName: "픽숏 PickShort",
      locale: "ko_KR",
      type: "website",
      ...(shareImage
        ? { images: [shareImage] }
        : {}),
    },

    twitter: {
      card: shareImage ? "summary_large_image" : "summary",
      title,
      description,
      ...(shareImage
        ? { images: [shareImage] }
        : {}),
    },
  };
}

// 상품 상세 페이지
export default async function ProductPage({
  params,
}: PageProps) {
  const { id } = await params;
  const product = await getProduct(id);

  if (!product) {
    notFound();
  }

  const videoObject = createVideoObject(product);

  const hasAffiliate =
    Boolean(product.affiliateUrl) &&
    /^https?:\/\//i.test(product.affiliateUrl);

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#0b0d10",
        color: "#ffffff",
      }}
    >
      {/* 구글 동영상 SEO 구조화 데이터 */}
      {videoObject && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(videoObject).replace(
              /</g,
              "\\u003c"
            ),
          }}
        />
      )}

      {/* 상단 로고 */}
      <header
        style={{
          padding: "18px 20px",
          borderBottom: "1px solid #292e36",
        }}
      >
        <div
          style={{
            maxWidth: "900px",
            margin: "0 auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Link
            href="/"
            style={{
              fontSize: "25px",
              fontWeight: 900,
              color: "#ffcf33",
              textDecoration: "none",
            }}
          >
            픽숏
          </Link>

          <Link
            href="/"
            style={{
              color: "#ffffff",
              textDecoration: "none",
              fontSize: "14px",
            }}
          >
            ← 홈으로 이동
          </Link>
        </div>
      </header>

      {/* 상품 상세 정보 */}
      <section
        style={{
          maxWidth: "680px",
          margin: "0 auto",
          padding: "28px 16px 50px",
        }}
      >
        <div
          style={{
            color: "#ffcf33",
            fontSize: "14px",
            fontWeight: 700,
            marginBottom: "12px",
          }}
        >
          {product.category} 추천 상품
        </div>

        <h1
          style={{
            fontSize: "clamp(24px, 5vw, 34px)",
            lineHeight: 1.4,
            marginBottom: "14px",
          }}
        >
          {product.title}
        </h1>

{/* 상품 소개 영상 */}
        <div
          style={{
            width: "100%",
            maxWidth: "420px",
            margin: "0 auto",
            background: "#15191f",
            borderRadius: "18px",
            overflow: "hidden",
            aspectRatio: "9 / 16",
          }}
        >
          {product.videoUrl ? (
            <video
              src={product.videoUrl}
              poster={product.videoThumbnailUrl || product.imageUrl || undefined}
              controls
              playsInline
              preload="metadata"
              aria-label={`${product.title} 소개 영상`}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
              }}
            />
          ) : product.imageUrl ? (
            <img
              src={product.imageUrl}
              alt={product.title}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
              }}
            />
          ) : (
            <p style={{ padding: "24px" }}>
              등록된 상품 영상이 없습니다.
            </p>
          )}
        </div>

                <p
          style={{
            color: "#b9c0ca",
            lineHeight: 1.7,
            marginTop: "20px",
          }}
        >
          {product.description}
        </p>

        {/* 상품 구매 정보 */}
        <div
          style={{
            background: "#15191f",
            border: "1px solid #292e36",
            borderRadius: "18px",
            padding: "24px",
            marginTop: "24px",
          }}
        >
          <h2
            style={{
              fontSize: "22px",
              marginBottom: "12px",
            }}
          >
            {product.name || product.title}
          </h2>

          <p
            style={{
              color: "#ffcf33",
              fontSize: "18px",
              fontWeight: 700,
              marginBottom: "20px",
            }}
          >
            {product.priceLabel || "가격 확인"}
          </p>

          {hasAffiliate ? (
            <a
              href={product.affiliateUrl}
              target="_blank"
              rel="sponsored nofollow noopener noreferrer"
              style={{
                display: "block",
                background: "#ffcf33",
                color: "#101318",
                padding: "17px",
                borderRadius: "12px",
                textAlign: "center",
                fontSize: "17px",
                fontWeight: 800,
                textDecoration: "none",
              }}
            >
              쿠팡에서 상품 보기 ↗
            </a>
          ) : (
            <p style={{ color: "#aaaaaa" }}>
              구매 링크 준비 중입니다.
            </p>
          )}

          <p
            style={{
              color: "#9ca3af",
              fontSize: "12px",
              lineHeight: 1.7,
              marginTop: "16px",
            }}
          >
            상품 가격, 옵션 및 배송 정보는
            쿠팡 상품 페이지에서 확인해 주세요.
          </p>
        </div>

        {/* 상품 태그 */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "8px",
            marginTop: "20px",
          }}
        >
          {(product.tags || []).map((tag, index) => (
            <span
              key={`${tag}-${index}`}
              style={{
                background: "#15191f",
                color: "#b9c0ca",
                border: "1px solid #292e36",
                borderRadius: "20px",
                padding: "7px 12px",
                fontSize: "13px",
              }}
            >
              #{tag}
            </span>
          ))}
        </div>

        {/* 쿠팡 파트너스 제휴 고지 */}
        <aside
          style={{
            marginTop: "28px",
            padding: "18px",
            background: "#15191f",
            border: "1px solid #292e36",
            borderRadius: "12px",
            fontSize: "13px",
            lineHeight: 1.8,
            color: "#b9c0ca",
          }}
        >
          <strong style={{ color: "#ffcf33" }}>
            쿠팡 파트너스 제휴 안내
          </strong>

          <p>
            이 포스팅은 쿠팡 파트너스 활동의
            일환으로, 이에 따른 일정액의
            수수료를 제공받습니다.
          </p>
        </aside>

        <Link
          href="/"
          style={{
            display: "block",
            textAlign: "center",
            marginTop: "28px",
            color: "#ffcf33",
            textDecoration: "none",
          }}
        >
          ← 다른 추천 상품 더 보기
        </Link>
      </section>
    </main>
  );
}