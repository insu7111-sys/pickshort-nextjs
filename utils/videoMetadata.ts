
export type VideoMetadata = {
  duration: number;
  width: number;
  height: number;
};

// 동영상 파일에서 재생 시간과 해상도 추출
export function extractVideoMetadata(
  file: File
): Promise<VideoMetadata> {
  return new Promise((resolve, reject) => {
    // MP4 파일 검사
    if (
      file.type !== "video/mp4" ||
      !file.name.toLowerCase().endsWith(".mp4")
    ) {
      reject(
        new Error("MP4 동영상만 사용할 수 있습니다.")
      );
      return;
    }

    // 파일 용량 검사: 최대 50MB
    if (file.size > 50 * 1024 * 1024) {
      reject(
        new Error("동영상은 50MB 이하여야 합니다.")
      );
      return;
    }

    if (file.size === 0) {
      reject(
        new Error("비어 있는 동영상 파일입니다.")
      );
      return;
    }

    const video = document.createElement("video");
    const objectUrl = URL.createObjectURL(file);

    let finished = false;
    let timeoutId: number | undefined;

    // 사용한 브라우저 리소스 정리
    const cleanup = () => {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }

      video.onloadedmetadata = null;
      video.onerror = null;

      video.pause();
      video.removeAttribute("src");
      video.load();

      URL.revokeObjectURL(objectUrl);
    };

    // 오류 처리
    const fail = (message: string) => {
      if (finished) return;

      finished = true;
      cleanup();

      reject(new Error(message));
    };

    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;

    // 동영상 정보 읽기 완료
    video.onloadedmetadata = () => {
      if (finished) return;

      const duration = video.duration;
      const width = video.videoWidth;
      const height = video.videoHeight;

      if (
        !Number.isFinite(duration) ||
        duration <= 0 ||
        width <= 0 ||
        height <= 0
      ) {
        fail("동영상 정보를 읽을 수 없습니다.");
        return;
      }

      const metadata: VideoMetadata = {
        duration,
        width,
        height,
      };

      finished = true;
      cleanup();

      resolve(metadata);
    };

    // 손상되거나 지원하지 않는 동영상 처리
    video.onerror = () => {
      fail(
        "동영상을 읽을 수 없습니다. 파일 형식을 확인해주세요."
      );
    };

    // 15초 이상 응답이 없으면 종료
    timeoutId = window.setTimeout(() => {
      fail("동영상 정보 분석 시간이 초과되었습니다.");
    }, 15000);

    video.src = objectUrl;
    video.load();
  });
}

// 동영상에서 JPG 썸네일 자동 생성
export function generateVideoThumbnail(
  file: File
): Promise<File> {
  return new Promise((resolve, reject) => {
    if (
      file.type !== "video/mp4" ||
      !file.name.toLowerCase().endsWith(".mp4")
    ) {
      reject(new Error("MP4 동영상만 사용할 수 있습니다."));
      return;
    }

    if (
      file.size === 0 ||
      file.size > 50 * 1024 * 1024
    ) {
      reject(new Error("동영상 파일 용량을 확인해주세요."));
      return;
    }

    const video = document.createElement("video");
    const canvas = document.createElement("canvas");
    const objectUrl = URL.createObjectURL(file);

    let finished = false;
    let capturing = false;
    let timeoutId: number | undefined;

    // 브라우저 리소스 정리
    const cleanup = () => {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }

      video.onloadedmetadata = null;
      video.onloadeddata = null;
      video.onseeked = null;
      video.onerror = null;

      video.pause();
      video.removeAttribute("src");
      video.load();

      URL.revokeObjectURL(objectUrl);

      canvas.width = 0;
      canvas.height = 0;
    };

    // 오류 처리
    const fail = (message: string) => {
      if (finished) return;

      finished = true;
      cleanup();

      reject(new Error(message));
    };

    // 동영상 장면을 JPG 이미지로 변환
    const capture = () => {
      if (finished || capturing) return;

      if (video.readyState < 2 || video.seeking) {
        return;
      }

      capturing = true;

      try {
        const width = video.videoWidth;
        const height = video.videoHeight;

        if (width <= 0 || height <= 0) {
          fail("동영상 해상도를 확인할 수 없습니다.");
          return;
        }

        // 최대 720px, 원본 화면 비율 유지
        const scale = Math.min(
          1,
          720 / Math.max(width, height)
        );

        canvas.width = Math.max(
          1,
          Math.round(width * scale)
        );

        canvas.height = Math.max(
          1,
          Math.round(height * scale)
        );

        const context = canvas.getContext("2d");

        if (!context) {
          fail("이미지 생성 기능을 사용할 수 없습니다.");
          return;
        }

        context.drawImage(
          video,
          0,
          0,
          canvas.width,
          canvas.height
        );

        canvas.toBlob(
          (blob) => {
            if (finished) return;

            if (!blob || blob.size === 0) {
              fail("썸네일 이미지 생성에 실패했습니다.");
              return;
            }

            const baseName = file.name.replace(
              /\.mp4$/i,
              ""
            );

            const thumbnail = new File(
              [blob],
              `${baseName}-thumbnail.jpg`,
              {
                type: "image/jpeg",
                lastModified: Date.now(),
              }
            );

            finished = true;
            cleanup();

            resolve(thumbnail);
          },
          "image/jpeg",
          0.85
        );
      } catch {
        fail("동영상 장면을 추출할 수 없습니다.");
      }
    };

    video.preload = "auto";
    video.muted = true;
    video.playsInline = true;

    // 동영상 정보 확인 후 추출 위치 지정
    video.onloadedmetadata = () => {
      if (finished) return;

      if (
        !Number.isFinite(video.duration) ||
        video.duration <= 0
      ) {
        fail("동영상 재생 시간이 올바르지 않습니다.");
        return;
      }

      const captureTime = Math.min(
        1,
        video.duration * 0.1
      );

      try {
        video.currentTime = captureTime;
      } catch {
        fail("동영상 추출 위치를 설정할 수 없습니다.");
      }
    };

    // 영상 장면 이동 및 로딩 완료
    video.onseeked = capture;
    video.onloadeddata = capture;

    video.onerror = () => {
      fail("동영상 썸네일을 생성할 수 없습니다.");
    };

    // 20초 이상 지연 시 종료
    timeoutId = window.setTimeout(() => {
      fail("썸네일 생성 시간이 초과되었습니다.");
    }, 20000);

    video.src = objectUrl;
    video.load();
  });
}

