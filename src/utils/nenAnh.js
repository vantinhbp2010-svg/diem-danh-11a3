export function nenAnh(file, maxWidth = 1200, quality = 0.75) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () =>
      reject(reader.error || new Error("Không thể đọc ảnh"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Không thể giải mã ảnh"));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        if (!context) {
          reject(new Error("Trình duyệt không hỗ trợ xử lý ảnh"));
          return;
        }
        context.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error("Không thể nén ảnh"));
              return;
            }
            resolve({
              file: new File(
                [blob],
                file.name.replace(/\.[^.]+$/, "") + ".jpg",
                { type: "image/jpeg" }
              ),
              preview: canvas.toDataURL("image/jpeg", quality),
            });
          },
          "image/jpeg",
          quality
        );
      };
      if (typeof reader.result !== "string") {
        reject(new Error("Không thể đọc dữ liệu ảnh"));
        return;
      }
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
