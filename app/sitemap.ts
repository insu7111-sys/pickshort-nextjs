import type { MetadataRoute } from "next";
import { createClient } from "@/utils/supabase/server";
import products from "@/data/products.json";

export const dynamic = "force-dynamic";

const SITE_URL =
  "https://pickshort-nextjs-y3hl.vercel.app";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const supabase = await createClient();

  // 공개 상태인 상품만 불러오기
  const { data, error } = await supabase
    .from("products")
    .select("id")
    .eq("is_published", true);

  if (error) {
    console.error("사이트맵 상품 조회 실패:", error);
    throw new Error("사이트맵 생성에 실패했습니다.");
  }

  // 기존 JSON 상품과 Supabase 상품 ID 통합
  const productIds = new Set<string>();

  for (const product of products) {
    if (product.id != null) {
      productIds.add(String(product.id));
    }
  }

  for (const product of data ?? []) {
    if (product.id != null) {
      productIds.add(String(product.id));
    }
  }

  // 홈페이지 주소
  const home: MetadataRoute.Sitemap = [
    {
      url: SITE_URL,
      changeFrequency: "daily",
      priority: 1,
    },
  ];

  // 상품별 상세 페이지 주소 자동 생성
  const productPages: MetadataRoute.Sitemap =
    Array.from(productIds).map((id) => ({
      url: `${SITE_URL}/product/${encodeURIComponent(id)}`,
      changeFrequency: "weekly",
      priority: 0.8,
    }));

  return [...home, ...productPages];
}