
"use client";




import { useCallback, useEffect, useRef, useState } from "react";


import { createClient } from "@/utils/supabase/client";
import { extractVideoMetadata, generateVideoThumbnail } from "@/utils/videoMetadata";

export default function AdminPage() {
  const [category, setCategory] = useState("건강");
const [title, setTitle] = useState("");
const [description, setDescription] = useState("");
const [affiliateUrl, setAffiliateUrl] = useState("");

const [videoFile, setVideoFile] = useState<File | null>(null);

const [imageFile, setImageFile] = useState<File | null>(null);

const [productList, setProductList] = useState<any[]>([]);

const [authLoading, setAuthLoading] = useState(true);
const [isAdmin, setIsAdmin] = useState(false);

const [editingProductId, setEditingProductId] = useState<string | null>(null);
const [editingProductVersion, setEditingProductVersion] = useState<number | null>(null);

const [editTitle, setEditTitle] = useState("");
const [editCategory, setEditCategory] = useState("건강");
const [editDescription, setEditDescription] = useState("");
const [editAffiliateUrl, setEditAffiliateUrl] = useState("");

const [editVideoFile, setEditVideoFile] = useState<File | null>(null);
const [editImageFile, setEditImageFile] = useState<File | null>(null);
// 상품 수정 중복 실행 방지
const [isUpdatingProduct, setIsUpdatingProduct] = useState(false);
const updateProductLock = useRef(false);
const [isAddingProduct, setIsAddingProduct] = useState(false);
const addProductLock = useRef(false);

const productOperationLock = useRef(false);

const [isProductOperationBusy, setIsProductOperationBusy] = useState(false);

const withProductOperationLock = <Args extends unknown[]>(
  operation: (...args: Args) => Promise<void>
) => {
  return async (...args: Args): Promise<void> => {
    if (productOperationLock.current) {
      alert("다른 상품 관리 작업이 진행 중입니다. 잠시 후 다시 시도해주세요.");
      return;
    }

    productOperationLock.current = true;
    setIsProductOperationBusy(true);

    try {
      await operation(...args);
    } catch (error) {
      console.error("상품 관리 작업 오류:", error);
      alert("상품 관리 작업 중 오류가 발생했습니다. 상품 목록에서 처리 결과를 확인해주세요.");
    } finally {
      productOperationLock.current = false;
      setIsProductOperationBusy(false);
    }
  };
};


const loadProducts = async () => {
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("상품 목록 불러오기 실패:", error.message);
    return;
  }

  setProductList(data ?? []);
};


useEffect(() => {
  if (authLoading || !isAdmin) {
    return;
  }

  loadProducts();
}, [authLoading, isAdmin]);



const supabase = createClient();

const [indexNowResult, setIndexNowResult] = useState<{
  success: boolean;
  skipped?: boolean;
  reason?: string;
  status?: number;
  pending?: boolean;
  retry_at?: string | null;
  next_attempt_at?: string | null;
  submitted_count?: number;
  deleted_count?: number;
  queue_count?: number | null;
  urls?: string[];
  message: string;
} | null>(null);

const [indexNowRequests, setIndexNowRequests] = useState(0);
// IndexNow 저장 상태 관리
const [indexNowStatus, setIndexNowStatus] = useState<{
  success: boolean;
  found: boolean;
  pending: boolean;
queue_count?: number;
  site_url: string;
  is_locked: boolean;
  is_rate_limited: boolean;
  last_status: number | null;
  last_error: string | null;
  last_attempt_at: string | null;
  last_success_at: string | null;
  next_attempt_at: string | null;
  locked_until: string | null;
  change_version: string;
  server_now: string;
  server_time: string;
} | null>(null);

const [indexNowStatusLoading, setIndexNowStatusLoading] =
  useState(true);

const [indexNowStatusError, setIndexNowStatusError] =
  useState("");

const [indexNowClock, setIndexNowClock] =
  useState(Date.now());

const [indexNowClockOffset, setIndexNowClockOffset] =
  useState(0);

const indexNowStatusRequestId = useRef(0);

// Supabase에 저장된 IndexNow 상태 불러오기
const loadIndexNowStatus = useCallback(async () => {
  const requestId = ++indexNowStatusRequestId.current;

  setIndexNowStatusLoading(true);
  setIndexNowStatusError("");

  try {
    const response = await fetch("/api/indexnow", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });

    const result = await response.json();

    if (!response.ok || result.success !== true) {
      throw new Error(
        result.message ?? "IndexNow 상태 조회 실패"
      );
    }

    if (requestId !== indexNowStatusRequestId.current) {
      return;
    }

    const serverTime = Date.parse(
      result.server_now || result.server_time
    );

    const clientTime = Date.now();

    setIndexNowClockOffset(
      Number.isFinite(serverTime)
        ? serverTime - clientTime
        : 0
    );

    setIndexNowClock(clientTime);
    setIndexNowStatus(result);
  } catch (error) {
    if (requestId !== indexNowStatusRequestId.current) {
      return;
    }

    console.error("IndexNow 상태 조회 오류:", error);

    setIndexNowStatusError(
      error instanceof Error
        ? error.message
        : "IndexNow 상태 조회 중 오류가 발생했습니다."
    );
  } finally {
    if (requestId === indexNowStatusRequestId.current) {
      setIndexNowStatusLoading(false);
    }
  }
}, []);

// 관리자 로그인 후 저장 상태 자동 조회
useEffect(() => {
  if (authLoading || !isAdmin) {
    return;
  }

  void loadIndexNowStatus();

  return () => {
    indexNowStatusRequestId.current += 1;
  };
}, [authLoading, isAdmin, loadIndexNowStatus]);

// 재시도 카운트다운을 위한 1초 타이머
useEffect(() => {
  if (authLoading || !isAdmin) {
    return;
  }

  const timer = window.setInterval(() => {
    setIndexNowClock(Date.now());
  }, 1000);

  return () => window.clearInterval(timer);
}, [authLoading, isAdmin]);
const notifyIndexNow = async (isRetry = false) => {
  if (
    window.location.origin !==
    "https://pickshort-nextjs-y3hl.vercel.app"
  ) {
    setIndexNowResult({
      success: false,
      skipped: true,
      message: "실제 운영 사이트에서만 제출할 수 있습니다.",
    });
    return;
  }

  setIndexNowRequests((count) => count + 1);

  try {
    const response = await fetch(
      isRetry ? "/api/indexnow?retry=1" : "/api/indexnow",
      {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      }
    );

    const result = await response.json();

    setIndexNowResult({
  success: response.ok && result.success === true,
  skipped: result.skipped,
  reason: result.reason,
  status: result.status,
  pending: result.pending,
  retry_at: result.retry_at ?? null,
  next_attempt_at: result.next_attempt_at ?? null,
  submitted_count: result.submitted_count,
  deleted_count: result.deleted_count,
  queue_count: result.queue_count ?? null,
  urls: result.urls,
  message: result.message ?? "제출 결과를 확인해주세요.",
});

    console.log("IndexNow 제출 결과:", result);
  } catch (error) {
    console.warn("IndexNow 제출 오류:", error);

    setIndexNowResult({
      success: false,
      message: "IndexNow 요청 중 오류가 발생했습니다.",
    });
   } finally {
    try {
      await loadIndexNowStatus();
    } finally {
      setIndexNowRequests((count) => Math.max(0, count - 1));
    }
  }
};


useEffect(() => {
  const checkAdmin = async () => {
    setAuthLoading(true);
    setIsAdmin(false);

    const { data: userData, error: userError } =
      await supabase.auth.getUser();

    if (userError || !userData.user) {
      setAuthLoading(false);
      return;
    }

    const { data: adminData, error: adminError } =
  await supabase.rpc("is_admin");

if (adminError) {
  console.error("관리자 권한 확인 실패:", adminError.message);
}

if (!adminError && adminData === true) {
  setIsAdmin(true);
}

    setAuthLoading(false);
  };

  checkAdmin();
}, []);

const handleLogout = async () => {
  const { error } = await supabase.auth.signOut();

  if (error) {
    alert("로그아웃 실패: " + error.message);
    return;
  }

  window.location.href = "/login";
};

const handleAddProductInternal = async () => {
  // 신규 상품 중복 등록 방지
  if (addProductLock.current) {
    return;
  }

  addProductLock.current = true;
  setIsAddingProduct(true);

  // 이번 상품 등록에서 업로드한 파일 추적
  const uploadedFiles: {
    bucket: "product-videos" | "product-images";
    path: string;
  }[] = [];

  // 데이터베이스 저장 요청 및 성공 여부
  let insertAttempted = false;
  let productSaved = false;

  try {
  if (!title.trim()) {
    alert("상품명을 입력해주세요.");
    

    return;
  }

  if (!affiliateUrl.trim()) {
    alert("쿠팡 파트너스 링크를 입력해주세요.");
    return;
  }

 
// IMAGE_PREFLIGHT_VALIDATION_ADD
if (imageFile) {
  if (imageFile.size === 0) {
    alert("빈 이미지 파일은 업로드할 수 없습니다.");
    return;
  }

  if (imageFile.size > 10 * 1024 * 1024) {
    alert("이미지 파일은 10MB 이하만 업로드할 수 있습니다.");
    return;
  }

  const allowedImageTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
  ];

  if (!allowedImageTypes.includes(imageFile.type)) {
    alert("JPG, PNG, WEBP 이미지만 업로드할 수 있습니다.");
    return;
  }

}

let videoUrl = "";
let videoThumbnailUrl: string | null = null;
let videoDuration: number | null = null;
let videoWidth: number | null = null;
let videoHeight: number | null = null;
let videoUploadDate: string | null = null;

if (videoFile) {
  if (
    videoFile.type !== "video/mp4" ||
    !videoFile.name.toLowerCase().endsWith(".mp4")
  ) {
    alert("MP4 영상만 업로드할 수 있습니다.");
    return;
  }

  if (videoFile.size > 50 * 1024 * 1024) {
    alert("영상은 50MB 이하로 선택해주세요.");
    return;
  }

    // 동영상 SEO 정보 자동 추출
  const metadata = await extractVideoMetadata(videoFile);

  videoDuration = metadata.duration;
  videoWidth = metadata.width;
  videoHeight = metadata.height;

  // JPG 썸네일 자동 생성
  const thumbnailFile = await generateVideoThumbnail(videoFile);

  const filePath = `${crypto.randomUUID()}.mp4`;

  const { error: uploadError } = await supabase.storage
    .from("product-videos")
    .upload(filePath, videoFile, {
      contentType: "video/mp4",
    });

  if (uploadError) {
    alert("영상 업로드 실패: " + uploadError.message);
    return;
  }

  const { data } = supabase.storage
    .from("product-videos")
    .getPublicUrl(filePath);

  videoUrl = data.publicUrl;

  // 업로드 성공한 MP4 파일 경로 기록
  uploadedFiles.push({
    bucket: "product-videos",
    path: filePath,
  });

  // 자동 생성된 JPG 썸네일 업로드
  const thumbnailPath = `${crypto.randomUUID()}-thumbnail.jpg`;

  const { error: thumbnailError } = await supabase.storage
    .from("product-images")
    .upload(thumbnailPath, thumbnailFile, {
      contentType: "image/jpeg",
    });

  if (thumbnailError) {
    alert("썸네일 업로드 실패: " + thumbnailError.message);
    return;
  }

  const { data: thumbnailData } = supabase.storage
    .from("product-images")
    .getPublicUrl(thumbnailPath);

  videoThumbnailUrl = thumbnailData.publicUrl;

  // 업로드 성공한 JPG 썸네일 경로 기록
  uploadedFiles.push({
    bucket: "product-images",
    path: thumbnailPath,
  });
}

let imageUrl = "";

if (imageFile) {
  const fileExtension =
    imageFile.type === "image/png"
      ? "png"
      : imageFile.type === "image/webp"
        ? "webp"
        : "jpg";

  const filePath = `${crypto.randomUUID()}.${fileExtension}`;

  const { error: imageUploadError } = await supabase.storage
    .from("product-images")
    .upload(filePath, imageFile, {
      contentType: imageFile.type,
    });

  if (imageUploadError) {
    alert("이미지 업로드 실패: " + imageUploadError.message);
    return;
  }

  const { data } = supabase.storage
    .from("product-images")
    .getPublicUrl(filePath);

  imageUrl = data.publicUrl;

  // 업로드 성공한 상품 이미지 경로 기록
  uploadedFiles.push({
    bucket: "product-images",
    path: filePath,
  });
}

insertAttempted = true;

const { error } = await supabase.from("products").insert({
  id: crypto.randomUUID(),
  title: title.trim(),
  category: category,
  description: description.trim(),
  affiliate_url: affiliateUrl.trim(),

video_url: videoUrl,
    video_thumbnail_url: videoThumbnailUrl,
    video_duration: videoDuration,
    video_width: videoWidth,
    video_height: videoHeight,
    video_upload_date: videoUploadDate,

image_url: imageUrl,

  tags: [],
  is_published: true,
});


if (error) {
  alert("상품 등록 실패: " + error.message);
  return;
}

productSaved = true;

// 실제 운영 사이트에서만 IndexNow 자동 제출
if (
  window.location.origin ===
  "https://pickshort-nextjs-y3hl.vercel.app"
) {
  void notifyIndexNow();
}



await loadProducts();

alert("상품이 성공적으로 등록되었습니다!");

  } catch (error) {
    console.error("상품 등록 처리 오류:", error);
    alert("상품 등록 처리 중 오류가 발생했습니다. 상품 목록에서 등록 여부를 확인해주세요.");
  } finally {
    try {
      // DB 저장 요청 전에 실패한 경우에만 신규 파일 정리
      if (!insertAttempted && !productSaved && uploadedFiles.length > 0) {
        const addUploadCleanupErrors: string[] = [];

        for (const file of uploadedFiles) {
          try {
            const { error: cleanupError } = await supabase.storage
              .from(file.bucket)
              .remove([file.path]);

            if (cleanupError) {
              addUploadCleanupErrors.push(`${file.bucket}/${file.path}`);
              console.error("업로드 파일 정리 실패:", cleanupError);
            }
          } catch (cleanupError) {
            addUploadCleanupErrors.push(`${file.bucket}/${file.path}`);
            console.error("업로드 파일 정리 오류:", cleanupError);
          }
        }

        if (addUploadCleanupErrors.length > 0) {
          console.warn("수동 확인이 필요한 파일:", addUploadCleanupErrors);
          alert("일부 업로드 파일을 정리하지 못했습니다. 저장소를 확인해주세요.");
        } else {
          console.info("실패한 상품 등록의 신규 파일 정리 완료");
        }
      }

      // DB 저장 요청 이후 결과가 불확실하면 파일 보존
      if (insertAttempted && !productSaved && uploadedFiles.length > 0) {
        console.warn("상품 저장 결과 확인 필요:", uploadedFiles);
      }
    } finally {
      addProductLock.current = false;
      setIsAddingProduct(false);
    }
  }
};


const handleUpdateProductInternal = async () => {
  // 중복 저장 요청 차단
  if (updateProductLock.current) {
    return;
  }

  updateProductLock.current = true;
  setIsUpdatingProduct(true);

  // 이번 상품 수정에서 새로 업로드한 파일 추적
  const editUploadedFiles: {
    bucket: "product-videos" | "product-images";
    path: string;
  }[] = [];

  // DB 수정 요청 및 저장 성공 여부
  let updateAttempted = false;
  let updateSaved = false;

  try {
  if (!editingProductId) {
    alert("수정할 상품을 선택해주세요.");
    return;
  }

  if (!editTitle.trim()) {
    alert("상품명을 입력해주세요.");
    return;
  }

  if (!editAffiliateUrl.trim()) {
    alert("쿠팡 파트너스 링크를 입력해주세요.");
    return;
  }

  // 수정 직전 최신 상품 정보를 DB에서 직접 조회
  const {
    data: currentProduct,
    error: currentProductError,
  } = await supabase
    .from("products")
    .select(
      "id, title, category, description, affiliate_url, video_url, video_thumbnail_url, image_url, is_published, row_version"
    )
    .eq("id", editingProductId)
    .single();

  if (currentProductError || !currentProduct) {
    console.error(
      "최신 상품 정보 조회 실패:",
      currentProductError
    );

    alert("최신 상품 정보를 불러오지 못했습니다.");
    return;
  }

  if (
  editingProductVersion === null ||
  !Number.isSafeInteger(editingProductVersion) ||
  currentProduct.row_version !== editingProductVersion
) {
  alert("다른 작업에서 상품 정보가 변경되었습니다. 수정을 취소하고 다시 열어주세요.");
  await loadProducts();
  return;
}

const updates: {
    title: string;
    category: string;
    description: string;
    affiliate_url: string;
    video_url?: string;
    video_thumbnail_url?: string;
    video_duration?: number;
    video_width?: number;
    video_height?: number;
    video_upload_date?: string | null;
    image_url?: string;
  } = {
    title: editTitle.trim(),
    category: editCategory,
    description: editDescription.trim(),
    affiliate_url: editAffiliateUrl.trim(),
  };

  // IMAGE_PREFLIGHT_VALIDATION_EDIT
  if (editImageFile) {
    if (editImageFile.size === 0) {
      alert("빈 이미지 파일은 업로드할 수 없습니다.");
      return;
    }

    if (editImageFile.size > 10 * 1024 * 1024) {
      alert("이미지 파일은 10MB 이하만 업로드할 수 있습니다.");
      return;
    }

    const allowedImageTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    if (!allowedImageTypes.includes(editImageFile.type)) {
      alert("JPG, PNG, WEBP 이미지만 업로드할 수 있습니다.");
      return;
    }

  }

  // 새 영상이 선택된 경우에만 업로드
  
  if (editVideoFile) {
    if (
      editVideoFile.type !== "video/mp4" ||
      !editVideoFile.name.toLowerCase().endsWith(".mp4")
    ) {
      alert("MP4 영상만 업로드할 수 있습니다.");
      return;
    }

    if (editVideoFile.size > 50 * 1024 * 1024) {
      alert("영상은 50MB 이하로 선택해주세요.");
      return;
    }

    // 새 동영상 SEO 정보 자동 추출
    const editVideoMetadata = await extractVideoMetadata(editVideoFile);

    updates.video_duration = editVideoMetadata.duration;
    updates.video_width = editVideoMetadata.width;
    updates.video_height = editVideoMetadata.height;

    // 새 동영상의 JPG 썸네일 자동 생성
    const editThumbnailFile = await generateVideoThumbnail(editVideoFile);

    const videoPath = `${crypto.randomUUID()}.mp4`;

    const { error: videoError } = await supabase.storage
      .from("product-videos")
      .upload(videoPath, editVideoFile, {
        contentType: "video/mp4",
      });

    if (videoError) {
      alert("영상 업로드 실패: " + videoError.message);
      return;
    }

    const { data: videoData } = supabase.storage
      .from("product-videos")
      .getPublicUrl(videoPath);

    updates.video_url = videoData.publicUrl;

    // 새로 업로드한 MP4 파일 경로 기록
    editUploadedFiles.push({
      bucket: "product-videos",
      path: videoPath,
    });

    // 자동 생성된 JPG 썸네일 업로드
    const editThumbnailPath = `${crypto.randomUUID()}-thumbnail.jpg`;

    const { error: editThumbnailError } = await supabase.storage
      .from("product-images")
      .upload(editThumbnailPath, editThumbnailFile, {
        contentType: "image/jpeg",
      });

    if (editThumbnailError) {
      alert("썸네일 업로드 실패: " + editThumbnailError.message);
      return;
    }

    const { data: editThumbnailData } = supabase.storage
      .from("product-images")
      .getPublicUrl(editThumbnailPath);

    updates.video_thumbnail_url = editThumbnailData.publicUrl;

    // 새로 업로드한 JPG 썸네일 경로 기록
    editUploadedFiles.push({
      bucket: "product-images",
      path: editThumbnailPath,
    });

    // 공개 날짜는 Supabase 트리거에서 자동 처리
    updates.video_upload_date = null;
  }

  // 새 이미지가 선택된 경우에만 업로드
  if (editImageFile) {
    const extension =
      editImageFile.type === "image/png"
        ? "png"
        : editImageFile.type === "image/webp"
          ? "webp"
          : "jpg";

    const imagePath = `${crypto.randomUUID()}.${extension}`;

    const { error: imageError } = await supabase.storage
      .from("product-images")
      .upload(imagePath, editImageFile, {
        contentType: editImageFile.type,
      });

    if (imageError) {
      alert("이미지 업로드 실패: " + imageError.message);
      return;
    }

    const { data: imageData } = supabase.storage
      .from("product-images")
      .getPublicUrl(imagePath);

    updates.image_url = imageData.publicUrl;

    // 새로 업로드한 일반 상품 이미지 경로 기록
    editUploadedFiles.push({
      bucket: "product-images",
      path: imagePath,
    });
  }

// 기존 상품과 수정할 상품 정보 비교
const hasProductChanges =
  currentProduct.title !== updates.title ||
  currentProduct.category !== updates.category ||
  (currentProduct.description ?? "") !== updates.description ||
  currentProduct.affiliate_url !== updates.affiliate_url ||
  (
    updates.video_url !== undefined &&
    currentProduct.video_url !== updates.video_url
  ) ||
  (
    updates.image_url !== undefined &&
    currentProduct.image_url !== updates.image_url
  );

// 공개 상품의 정보가 변경된 경우에만 IndexNow 제출 대상
const shouldNotifyIndexNow =
  currentProduct.is_published === true &&
  hasProductChanges;

  // 상품 정보와 새 영상·이미지 주소 저장
  updateAttempted = true;
  const { data, error } = await supabase
    .from("products")
    .update(updates)
    .eq("row_version", editingProductVersion)
    .eq("id", editingProductId)
    .select("id");

  if (error) {
    alert("상품 수정 실패: " + error.message);
    return;
  }

  if (!data || data.length === 0) {
    alert("상품이 변경되었거나 삭제되었거나 수정 권한이 없습니다. 수정을 취소하고 최신 상품 정보를 확인해주세요.");
    await loadProducts();
    return;
  }

// DB 상품 수정 성공 확인
  updateSaved = true;

// 공개 상품의 실제 변경 및 운영 사이트 여부 확인
if (
  shouldNotifyIndexNow &&
  window.location.origin ===
    "https://pickshort-nextjs-y3hl.vercel.app"
) {
  void notifyIndexNow();
}

  await loadProducts();

      setEditingProductId(null);
    setEditingProductVersion(null);
    setEditVideoFile(null);
    setEditImageFile(null);

    alert("상품 정보와 선택한 파일이 저장되었습니다!");

  } catch (error) {
    console.error("상품 수정 처리 오류:", error);

    alert(
      "상품 수정 처리 중 오류가 발생했습니다. 상품 목록에서 저장 여부를 확인해주세요."
    );

  } finally {
    // DB 저장 요청 전에 실패한 경우 신규 파일만 정리
    try {
      if (!updateAttempted && !updateSaved && editUploadedFiles.length > 0) {
        const editUploadCleanupErrors: string[] = [];

        for (const file of editUploadedFiles) {
          try {
            const { error: cleanupError } = await supabase.storage
              .from(file.bucket)
              .remove([file.path]);

            if (cleanupError) {
              editUploadCleanupErrors.push(`${file.bucket}/${file.path}`);
              console.error("상품 수정 파일 정리 실패:", cleanupError);
            }
          } catch (cleanupError) {
            editUploadCleanupErrors.push(`${file.bucket}/${file.path}`);
            console.error("상품 수정 파일 정리 오류:", cleanupError);
          }
        }

        if (editUploadCleanupErrors.length > 0) {
          console.warn("수동 확인이 필요한 파일:", editUploadCleanupErrors);
          alert("일부 신규 파일을 정리하지 못했습니다. 저장소를 확인해주세요.");
        } else {
          console.info("실패한 상품 수정의 신규 파일 정리 완료");
        }
      }

      // DB 수정 요청 이후 결과가 불확실하면 신규 파일 보존
      if (updateAttempted && !updateSaved && editUploadedFiles.length > 0) {
        console.warn("상품 수정 결과 확인 필요:", editUploadedFiles);
      }
    } catch (cleanupError) {
      console.error("상품 수정 후 파일 정리 처리 오류:", cleanupError);
    } finally {
      // 파일 정리 결과와 관계없이 저장 잠금 및 버튼 복구
      updateProductLock.current = false;
      setIsUpdatingProduct(false);
    }
  }
};



const handleDeleteProductInternal = async (
  productId: string,
  expectedVersion: number
) => {
  if (updateProductLock.current || addProductLock.current) {
    alert("상품 등록 또는 수정 작업이 끝난 후 삭제해주세요.");
    return;
  }

  if (
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 1
  ) {
    alert("상품 버전 정보가 올바르지 않습니다.");
    await loadProducts();
    return;
  }
  const confirmed = window.confirm(
    "정말 이 상품을 삭제하시겠습니까?\n삭제한 상품은 복구할 수 없습니다."
  );

  if (!confirmed) return;

  const { data: product, error: fetchError } = await supabase
    .from("products")
    .select("id, video_url, video_thumbnail_url, image_url, is_published, row_version")
    .eq("id", productId)
    .single();

  if (fetchError || !product) {
    alert("상품 정보를 불러오지 못했습니다.");
    return;
  }

  if (product.row_version !== expectedVersion) {
    alert("상품 정보가 변경되었습니다. 최신 상품 정보를 확인한 후 다시 삭제해주세요.");
    await loadProducts();
    return;
  }

  const getStoragePath = (
    url: string | null,
    bucket: string
  ) => {
    if (!url) return null;

    try {
      const parsedUrl = new URL(url);

      // 현재 Supabase 프로젝트의 저장소 주소인지 확인
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      if (!supabaseUrl) return null;

      const expectedOrigin = new URL(supabaseUrl).origin;

      if (parsedUrl.origin !== expectedOrigin) return null;

      // URL에 사용자 인증 정보가 포함된 경우 제외
      if (parsedUrl.username || parsedUrl.password) return null;

      // 허용된 상품 저장소만 처리
      if (bucket !== "product-videos" && bucket !== "product-images") {
        return null;
      }

      const marker = `/storage/v1/object/public/${bucket}/`;

      // 정확한 공개 저장소 경로인지 확인
      if (!parsedUrl.pathname.startsWith(marker)) return null;

      const storagePath = decodeURIComponent(
        parsedUrl.pathname.slice(marker.length)
      );

      // 비정상적인 파일 경로 제외
      if (!storagePath || storagePath.includes("\\")) return null;

      const segments = storagePath.split("/");

      if (segments.some((segment) =>
        !segment || segment === "." || segment === ".."
      )) {
        return null;
      }

      return storagePath;
    } catch {
      return null;
    }
  };

  const videoPath = getStoragePath(
    product.video_url,
    "product-videos"
  );

  const thumbnailPath = getStoragePath(
    product.video_thumbnail_url,
    "product-images"
  );

  const imagePath = getStoragePath(
    product.image_url,
    "product-images"
  );

  const { data, error } = await supabase
    .from("products")
    .delete()
    .eq("id", productId)
    .eq("row_version", expectedVersion)
    .select("id");

  if (error) {
    alert("상품 삭제 실패: " + error.message);
    return;
  }

  if (!data || data.length === 0) {
    alert("상품이 변경되었거나 이미 삭제되었거나 삭제 권한이 없습니다. 최신 상품 정보를 확인해주세요.");
    await loadProducts();
    return;
  }

// 공개 상품 삭제 성공 시 운영 사이트에서만 IndexNow 자동 제출
if (
  product.is_published === true &&
  window.location.origin ===
    "https://pickshort-nextjs-y3hl.vercel.app"
) {
  void notifyIndexNow();
}


  const cleanupFile = async (
    bucket: string,
    path: string | null
  ) => {
    if (!path) return null;

    const referencePageSize = 500;
    let lastProductId: string | null = null;

    try {
      while (true) {
        let query = supabase
          .from("products")
          .select("id, video_url, image_url, video_thumbnail_url")
          .order("id", { ascending: true })
          .limit(referencePageSize);

        if (lastProductId !== null) {
          query = query.gt("id", lastProductId);
        }

        const { data: remaining, error: checkError } = await query;

        if (checkError || !remaining) {
          return `${bucket}: 파일 사용 여부 확인 실패`;
        }

        if (remaining.length === 0) {
          break;
        }

        const fileIsUsed = remaining.some((item) => {
          const referenceUrls = [
            item.video_url,
            item.image_url,
            item.video_thumbnail_url,
          ];

          return referenceUrls.some(
            (url) => getStoragePath(url, bucket) === path
          );
        });

        if (fileIsUsed) {
          console.info("다른 상품에서 사용 중인 파일 보존:", bucket, path);
          return null;
        }

        const nextProductId = remaining[remaining.length - 1].id;

        if (!nextProductId || nextProductId === lastProductId) {
          return `${bucket}: 상품 참조 검사 진행 실패`;
        }

        lastProductId = nextProductId;
      }
    } catch (checkError) {
      console.error("파일 참조 검사 오류:", checkError);
      return `${bucket}: 파일 참조 검사 중 오류 발생`;
    }

    const { error: removeError } = await supabase.storage
      .from(bucket)
      .remove([path]);

    if (removeError) {
      return `${bucket}: ${removeError.message}`;
    }

    return null;
  };

  const cleanupErrors: string[] = [];

  const cleanupTargets = [
    { bucket: "product-videos", path: videoPath },
    { bucket: "product-images", path: imagePath },
    { bucket: "product-images", path: thumbnailPath },
  ];

  const processedFiles = new Set<string>();

  for (const target of cleanupTargets) {
    if (!target.path) continue;

    const fileKey = `${target.bucket}/${target.path}`;

    if (processedFiles.has(fileKey)) continue;

    processedFiles.add(fileKey);

    try {
      const cleanupError = await cleanupFile(
        target.bucket,
        target.path
      );

      if (cleanupError) {
        cleanupErrors.push(cleanupError);
      }
    } catch (cleanupError) {
      console.error("파일 정리 오류:", cleanupError);
      cleanupErrors.push(fileKey);
    }
  }

  await loadProducts();

  if (cleanupErrors.length > 0) {
    alert(
      "상품 정보는 삭제되었습니다.\n" +
      "다만 일부 파일은 정리하지 못했습니다:\n" +
      cleanupErrors.join("\n")
    );
  } else {
    alert("상품이 삭제되었습니다. 연결된 파일 정리도 완료했습니다.");
  }
};


const handleTogglePublishedInternal = async (
  productId: string,
  currentStatus: boolean,
  expectedVersion: number
) => {
  if (updateProductLock.current || addProductLock.current) {
    alert("상품 등록 또는 수정 작업이 끝난 후 공개 상태를 변경해주세요.");
    return;
  }

  if (
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 1
  ) {
    alert("상품 버전 정보가 올바르지 않습니다.");
    await loadProducts();
    return;
  }

  const newStatus = !currentStatus;

  const { data, error } = await supabase
    .from("products")
    .update({
      is_published: newStatus,
    })
    .eq("id", productId)
    .eq("is_published", currentStatus)
    .eq("row_version", expectedVersion)
    .select("id");

  if (error) {
    alert("공개 상태 변경 실패: " + error.message);
    return;
  }

  if (!data || data.length === 0) {
    await loadProducts();
    alert("상품 정보가 변경되었거나 삭제되었거나 수정 권한이 없습니다. 최신 상품 정보를 확인해주세요.");
    return;
  }

  // 상품 공개 상태 변경 성공 시 운영 사이트에서만 IndexNow 자동 제출
  if (
    window.location.origin ===
      "https://pickshort-nextjs-y3hl.vercel.app"
  ) {
    void notifyIndexNow();
  }

  await loadProducts();

  alert(
    newStatus
      ? "상품이 공개되었습니다!"
      : "상품이 비공개로 변경되었습니다!"
  );
};

const handleAddProduct =
  withProductOperationLock(handleAddProductInternal);

const handleUpdateProduct =
  withProductOperationLock(handleUpdateProductInternal);

const handleDeleteProduct =
  withProductOperationLock(handleDeleteProductInternal);

const handleTogglePublished =
  withProductOperationLock(handleTogglePublishedInternal);




// IndexNow 재시도 가능 시간 계산
const indexNowCurrentTime =
  indexNowClock + indexNowClockOffset;

const indexNowNextAttemptTime =
  indexNowStatus?.next_attempt_at
    ? Date.parse(indexNowStatus.next_attempt_at)
    : 0;

const indexNowLockedUntil =
  indexNowStatus?.locked_until
    ? Date.parse(indexNowStatus.locked_until)
    : 0;

const indexNowRemainingSeconds = Math.max(
  0,
  Math.ceil(
    (
      Math.max(
        indexNowNextAttemptTime,
        indexNowLockedUntil
      ) - indexNowCurrentTime
    ) / 1000
  )
);

const indexNowCountdown =
  String(
    Math.floor(indexNowRemainingSeconds / 60)
  ).padStart(2, "0") +
  ":" +
  String(
    indexNowRemainingSeconds % 60
  ).padStart(2, "0");

// 실제 운영 사이트 여부 확인
const isIndexNowProduction =
  typeof window !== "undefined" &&
  window.location.origin ===
    "https://pickshort-nextjs-y3hl.vercel.app";

// IndexNow 재시도 버튼 활성화 조건
const canRetryIndexNow =
  isIndexNowProduction &&
  !indexNowStatusLoading &&
  !indexNowStatusError &&
  indexNowRequests === 0 &&
  indexNowStatus?.found === true &&
  indexNowStatus?.pending === true &&
  indexNowRemainingSeconds === 0 &&
  (
    !indexNowStatus.is_locked ||
    (
      indexNowLockedUntil > 0 &&
      indexNowLockedUntil <= indexNowCurrentTime
    )
  );

// 한국 시간 표시
const formatIndexNowTime = (
  value?: string | null
) => {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "-";
  }

  return date.toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    hour12: false,
  });
};
if (authLoading) {
  return (
    <main style={{ padding: 40, textAlign: "center" }}>
      <h2>🔐 관리자 권한 확인 중...</h2>
    </main>
  );
}

if (!isAdmin) {
  return (
    <main style={{ padding: 40, textAlign: "center" }}>
      <h2>🔒 관리자 전용 페이지입니다.</h2>
      <p>로그인한 관리자만 접근할 수 있습니다.</p>
      <a href="/">픽숏 홈페이지로 돌아가기</a>
    </main>
  );
}

return (
    <main
      style={{
        maxWidth: 700,
        margin: "40px auto",
        padding: 20,
        color: "#222",
        background: "#fff",
        borderRadius: 16,
      }}
    >
      <h1>🛒 픽숏 상품 관리</h1>

<button
  type="button"
  onClick={handleLogout}
  style={{
    padding: "10px 18px",
    background: "#dc2626",
    color: "white",
    border: "none",
    borderRadius: 8,
    cursor: "pointer",
    fontWeight: "bold",
    marginBottom: 20,
  }}
>
  🚪 로그아웃
</button>
<section
  style={{
    border: "1px solid #d1d5db",
    borderRadius: 12,
    padding: 20,
    marginBottom: 24,
    background: "#f8fafc",
    color: "#111827",
  }}
>
  <h2 style={{ marginTop: 0 }}>
    🔍 IndexNow 검색엔진 제출 관리
  </h2>

  {indexNowStatusLoading && (
    <p style={{ color: "#2563eb" }}>
      저장된 제출 상태를 불러오는 중...
    </p>
  )}

  {indexNowStatusError && (
    <p style={{ color: "#dc2626" }}>
      상태 조회 오류: {indexNowStatusError}
    </p>
  )}

  <p>
    제출 상태:{" "}
    <strong
      style={{
        color: indexNowStatusError
          ? "#dc2626"
          : indexNowStatus?.pending
          ? "#d97706"
          : "#16a34a",
      }}
    >
      {indexNowRequests > 0
        ? "제출 진행 중..."
        : indexNowStatusLoading
        ? "상태 확인 중..."
        : indexNowStatusError
        ? "상태 조회 실패"
        : !indexNowStatus?.found
        ? "제출 기록 없음"
        : indexNowStatus.pending
        ? "🟡 미제출 변경 사항 있음"
        : indexNowStatus.last_status === 200 ||
          indexNowStatus.last_status === 202
        ? "🟢 제출 완료"
        : indexNowStatus.last_status === null
        ? "제출 기록 없음"
        : "마지막 제출 실패"}
    </strong>
  </p>

  <p>
    응답 코드:{" "}
    <strong>
      {indexNowStatus?.last_status != null
        ? `HTTP ${indexNowStatus.last_status}`
        : "-"}
    </strong>
  </p>

  <p>
    마지막 제출 시도:{" "}
    {formatIndexNowTime(
      indexNowStatus?.last_attempt_at
    )}
  </p>

  <p>
    마지막 제출 성공:{" "}
    {formatIndexNowTime(
      indexNowStatus?.last_success_at
    )}
  </p>

  <p>
    미제출 변경 사항:{" "}
    <strong>
      {indexNowStatus?.pending === true
        ? "있음"
        : indexNowStatus?.pending === false
        ? "없음"
        : "확인되지 않음"}
    </strong>
  </p>

<div
  style={{
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
    gap: 10,
    margin: "16px 0",
  }}
>
  <div
    style={{
      background: "#ffffff",
      border: "1px solid #e2e8f0",
      borderRadius: 10,
      padding: 14,
      textAlign: "center",
    }}
  >
    <div style={{ fontSize: 13, color: "#64748b" }}>
      현재 대기 URL
    </div>

    <div
      style={{
        fontSize: 28,
        fontWeight: "bold",
        color:
          indexNowStatusError || indexNowStatusLoading
            ? "#64748b"
            : (indexNowStatus?.queue_count ?? 0) > 0
            ? "#d97706"
            : "#16a34a",
      }}
    >
      {!indexNowStatusError &&
      !indexNowStatusLoading &&
      typeof indexNowStatus?.queue_count === "number"
        ? `${indexNowStatus.queue_count}개`
        : "-"}
    </div>
  </div>

  <div
    style={{
      background: "#ffffff",
      border: "1px solid #e2e8f0",
      borderRadius: 10,
      padding: 14,
      textAlign: "center",
    }}
  >
    <div style={{ fontSize: 13, color: "#64748b" }}>
      최근 제출 시도 URL
    </div>

    <div
      style={{
        fontSize: 28,
        fontWeight: "bold",
        color: "#2563eb",
      }}
    >
      {typeof indexNowResult?.submitted_count === "number"
        ? `${indexNowResult.submitted_count}개`
        : "-"}
    </div>
  </div>

  <div
    style={{
      background: "#ffffff",
      border: "1px solid #e2e8f0",
      borderRadius: 10,
      padding: 14,
      textAlign: "center",
    }}
  >
    <div style={{ fontSize: 13, color: "#64748b" }}>
      대기열 제거 URL
    </div>

    <div
      style={{
        fontSize: 28,
        fontWeight: "bold",
        color: "#16a34a",
      }}
    >
      {typeof indexNowResult?.deleted_count === "number"
        ? `${indexNowResult.deleted_count}개`
        : "-"}
    </div>
  </div>
</div>

  <p>
    제출 잠금 상태:{" "}
    {!indexNowStatus?.found
      ? "확인되지 않음"
      : indexNowStatus.is_locked &&
        (
          indexNowLockedUntil === 0 ||
          indexNowLockedUntil > indexNowCurrentTime
        )
      ? "잠금 중"
      : "해제"}
  </p>

  <p>
    다음 재시도 시간:{" "}
    {formatIndexNowTime(
      indexNowStatus?.next_attempt_at
    )}
  </p>

  <p>
    변경 버전:{" "}
    {indexNowStatus?.change_version ?? "-"}
  </p>

  <p>
    마지막 오류:{" "}
    {indexNowStatus?.found
      ? indexNowStatus.last_error || "없음"
      : "-"}
  </p>

  <div
    style={{
      background: "#e2e8f0",
      borderRadius: 10,
      padding: 16,
      textAlign: "center",
      marginTop: 16,
      marginBottom: 16,
    }}
  >
    <div style={{ fontSize: 14 }}>
      남은 대기 시간
    </div>

    <div
      style={{
        fontSize: 32,
        fontWeight: "bold",
        color: indexNowRemainingSeconds > 0
          ? "#d97706"
          : "#16a34a",
        fontVariantNumeric: "tabular-nums",
      }}
    >
      {indexNowStatus?.found &&
      !indexNowStatusError
        ? indexNowCountdown
        : "--:--"}
    </div>
  </div>

  <div
    style={{
      display: "flex",
      flexWrap: "wrap",
      gap: 10,
    }}
  >
    <button
      type="button"
      disabled={
        indexNowStatusLoading ||
        indexNowRequests > 0
      }
      onClick={() => void loadIndexNowStatus()}
      style={{
        flex: "1 1 160px",
        padding: "12px 16px",
        background:
          indexNowStatusLoading ||
          indexNowRequests > 0
            ? "#9ca3af"
            : "#2563eb",
        color: "#fff",
        border: "none",
        borderRadius: 8,
        fontWeight: "bold",
        cursor:
          indexNowStatusLoading ||
          indexNowRequests > 0
            ? "not-allowed"
            : "pointer",
      }}
    >
      🔄 상태 새로고침
    </button>

    <button
      type="button"
      disabled={!canRetryIndexNow}
      onClick={() => void notifyIndexNow(true)}
      style={{
        flex: "1 1 160px",
        padding: "12px 16px",
        background: canRetryIndexNow
          ? "#16a34a"
          : "#9ca3af",
        color: "#fff",
        border: "none",
        borderRadius: 8,
        fontWeight: "bold",
        cursor: canRetryIndexNow
          ? "pointer"
          : "not-allowed",
      }}
    >
      {indexNowRequests > 0
        ? "제출 진행 중..."
        : "🔄 IndexNow 재시도"}
    </button>
  </div>

  <p
    style={{
      fontSize: 13,
      color: "#64748b",
      marginTop: 12,
    }}
  >
    {!isIndexNowProduction
      ? "실제 운영 사이트에서만 제출할 수 있습니다."
      : indexNowRequests > 0
      ? "제출 요청을 처리하고 있습니다."
      : indexNowStatusLoading
      ? "저장 상태를 확인하고 있습니다."
      : indexNowStatusError
      ? "상태 새로고침 후 다시 확인해주세요."
      : !indexNowStatus?.found
      ? "저장된 제출 기록이 없습니다."
      : !indexNowStatus.pending
      ? "제출할 변경 사항이 없습니다."
      : indexNowRemainingSeconds > 0
      ? "대기 시간이 지나면 재시도할 수 있습니다."
      : canRetryIndexNow
      ? "지금 재시도할 수 있습니다."
      : "현재 제출할 수 없습니다."}
  </p>

  {indexNowResult && (
    <p
      style={{
        fontSize: 13,
        color: "#475569",
        background: "#fff",
        padding: 10,
        borderRadius: 8,
        overflowWrap: "anywhere",
      }}
    >
      최근 요청 결과: {indexNowResult.message}
    </p>
  )}
</section>
      <p>새로운 쇼츠 상품을 등록하는 화면입니다.</p>

      <div style={{ display: "grid", gap: 16 }}>
        <label>
          상품명
          <input
  type="text"
  placeholder="상품명을 입력하세요"
  value={title}
  onChange={(e) => setTitle(e.target.value)}
  style={inputStyle}
/>
        </label>

        <label>
          카테고리
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            style={inputStyle}
          >
            <option>건강</option>
            <option>미용</option>
            <option>생활</option>
            <option>가전·도구</option>
          </select>
        </label>

        <label>
          상품 설명
          <textarea
  placeholder="상품 설명을 입력하세요"
  rows={4}
  value={description}
  onChange={(e) => setDescription(e.target.value)}
  style={inputStyle}
/>
        </label>

        
<label>
  쇼츠 영상 (MP4)
  <input
    type="file"
    accept="video/mp4"
    onChange={(e) => {
      const file = e.target.files?.[0] ?? null;
      setVideoFile(file);
    }}
    style={inputStyle}
  />
</label>

<label>
  상품 이미지
  <input
    type="file"
    accept="image/*"

onChange={(e) => {
  const file = e.target.files?.[0] ?? null;
  setImageFile(file);
}}

    style={inputStyle}
  />
</label>
<label>
  쿠팡 파트너스 링크
  <input
    type="url"
    placeholder="https://link.coupang.com/..."
    value={affiliateUrl}
    onChange={(e) => setAffiliateUrl(e.target.value)}
    style={inputStyle}
  />
</label>


        
<button
  type="button"
  onClick={handleAddProduct}
  disabled={isProductOperationBusy || isAddingProduct}
  style={{
    padding: 14,
    background: "#ffcf33",
    border: "none",
    borderRadius: 10,
    fontWeight: "bold",
    cursor: (isProductOperationBusy || isAddingProduct) ? "not-allowed" : "pointer",
    opacity: (isProductOperationBusy || isAddingProduct) ? 0.6 : 1,
  }}
>
  {isAddingProduct ? "상품 등록 중..." : "상품 등록하기"}
</button>

      </div>

<section style={{ marginTop: 40 }}>
  <h2>📦 등록된 상품 목록</h2>

  <p>총 {productList.length}개의 상품</p>

  {productList.length === 0 ? (
    <p>등록된 상품이 없습니다.</p>
  ) : (
    <div style={{ display: "grid", gap: 16 }}>
      {productList.map((product) => (
        <div
          key={product.id}
          style={{
            border: "1px solid #ddd",
            borderRadius: 12,
            padding: 16,
            background: "#fafafa",
          }}
        >
          {product.image_url && (
            <img
              src={product.image_url}
              alt={product.title}
              style={{
                width: 120,
                height: 120,
                objectFit: "cover",
                borderRadius: 8,
              }}
            />
          )}

          <h3>{product.title}</h3>

          <p>카테고리: {product.category}</p>

          <p>
            상태: {product.is_published ? "🟢 공개" : "⚪ 비공개"}
          </p>

<button
  type="button"
  disabled={isProductOperationBusy}
  onClick={() =>
    handleTogglePublished(
      product.id,
      product.is_published,
      product.row_version
    )
  }
  style={{
    padding: "10px 16px",
    background: product.is_published
      ? "#6b7280"
      : "#16a34a",
    color: "white",
    border: "none",
    borderRadius: 8,
    fontWeight: "bold",
    cursor: "pointer",
    marginBottom: 12,
  }}
>
  {product.is_published
    ? "⚪ 비공개로 변경"
    : "🟢 공개로 변경"}
</button>

          <p>
            영상: {product.video_url ? "등록됨" : "없음"}
          </p>

<button
  type="button"
  
disabled={isProductOperationBusy}
  onClick={() => {
  if (productOperationLock.current || updateProductLock.current) return;

if (
  !Number.isSafeInteger(product.row_version) ||
  product.row_version < 1
) {
  alert("상품 버전 정보가 올바르지 않습니다. 목록을 새로고침해주세요.");
  return;
}

setEditingProductVersion(product.row_version);
setEditingProductId(product.id);
  setEditTitle(product.title ?? "");
  setEditCategory(product.category ?? "건강");
  setEditDescription(product.description ?? "");
  setEditAffiliateUrl(product.affiliate_url ?? "");

setEditVideoFile(null);
setEditImageFile(null);

}}

  style={{
    padding: "10px 16px",
    background: "#ffcf33",
    border: "none",
    borderRadius: 8,
    fontWeight: "bold",
    cursor: "pointer",
  }}
>
  ✏️ 수정하기
</button>

<button
  type="button"
  disabled={isProductOperationBusy}
  onClick={() => handleDeleteProduct(product.id, product.row_version)}
  style={{
    backgroundColor: "#dc2626",
    color: "white",
    border: "none",
    borderRadius: "8px",
    padding: "10px 16px",
    marginLeft: "8px",
    cursor: "pointer",
    fontWeight: "bold",
  }}
>
  🗑️ 삭제하기
</button>

{editingProductId === product.id && (
  <div
    style={{
      marginTop: 16,
      padding: 16,
      background: "#fff",
      border: "1px solid #ddd",
      borderRadius: 10,
      display: "grid",
      gap: 12,
    }}
  >
    <h3>✏️ 상품 정보 수정</h3>

    <label>
      상품명
      <input
        type="text"
        value={editTitle}
        onChange={(e) => setEditTitle(e.target.value)}
        style={inputStyle}
      />
    </label>

    <label>
      카테고리
      <select
        value={editCategory}
        onChange={(e) => setEditCategory(e.target.value)}
        style={inputStyle}
      >
        <option>건강</option>
        <option>미용</option>
        <option>생활</option>
        <option>가전·도구</option>
      </select>
    </label>

    <label>
      상품 설명
      <textarea
        rows={4}
        value={editDescription}
        onChange={(e) => setEditDescription(e.target.value)}
        style={inputStyle}
      />
    </label>

    <label>
      쿠팡 파트너스 링크
      <input
        type="url"
        value={editAffiliateUrl}
        onChange={(e) => setEditAffiliateUrl(e.target.value)}
        style={inputStyle}
      />
    </label>

    
  
<label>
  쇼츠 영상 교체 (MP4)
  <input
    type="file"
    accept="video/mp4"
    onChange={(e) => {
      setEditVideoFile(e.target.files?.[0] ?? null);
    }}
    style={inputStyle}
  />
</label>

<label>
  상품 이미지 교체
  <input
    type="file"
    accept="image/*"
    onChange={(e) => {
      setEditImageFile(e.target.files?.[0] ?? null);
    }}
    style={inputStyle}
  />
</label>

<p style={{ fontSize: 13, color: "#666" }}>
  파일을 선택하지 않으면 기존 영상과 이미지가 유지됩니다.
</p>

<button
  type="button"
  onClick={handleUpdateProduct}
  disabled={isProductOperationBusy || isUpdatingProduct}
  style={{
    padding: 12,
    background: (isProductOperationBusy || isUpdatingProduct) ? "#9ca3af" : "#ffcf33",
    border: "none",
    borderRadius: 8,
    fontWeight: "bold",
    cursor: (isProductOperationBusy || isUpdatingProduct) ? "not-allowed" : "pointer",
    opacity: (isProductOperationBusy || isUpdatingProduct) ? 0.7 : 1,
  }}
>
  {isUpdatingProduct
    ? "⏳ 저장 중입니다..."
    : "💾 수정 내용 저장"}
</button>


<button
  type="button"
  onClick={() => {
    setEditingProductId(null);
    setEditingProductVersion(null);
    setEditVideoFile(null);
    setEditImageFile(null);
  }}
  disabled={isProductOperationBusy || isUpdatingProduct}
  style={{
    padding: 12,
    background: "#eee",
    border: "none",
    borderRadius: 8,
    cursor: (isProductOperationBusy || isUpdatingProduct) ? "not-allowed" : "pointer",
    opacity: (isProductOperationBusy || isUpdatingProduct) ? 0.5 : 1,
  }}
>
  취소
</button>

  </div>
)}


        </div>
      ))}
    </div>
  )}
</section>

    </main>
  );
}

const inputStyle = {
  display: "block",
  width: "100%",
  padding: "12px",
  marginTop: "8px",
  border: "1px solid #ccc",
  borderRadius: "8px",
  boxSizing: "border-box" as const,
};

