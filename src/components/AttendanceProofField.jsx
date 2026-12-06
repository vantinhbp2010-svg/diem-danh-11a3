import { useRef, useState } from "react";
import { uploadAnh } from "../newsStorage";
import { nenAnh } from "../utils/nenAnh";

export default function AttendanceProofField({ value, onChange, disabled = false }) {
  const fileInputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(value || "");
  const [dangXuLy, setDangXuLy] = useState(false);
  const [thongBao, setThongBao] = useState("");

  async function chonAnh(event) {
    const selectedFile = event.target.files?.[0];
    if (!selectedFile) return;

    if (!selectedFile.type.startsWith("image/")) {
      setThongBao("File không phải ảnh.");
      event.target.value = "";
      return;
    }
    if (selectedFile.size > 10 * 1024 * 1024) {
      setThongBao("Ảnh quá lớn — tối đa 10MB.");
      event.target.value = "";
      return;
    }

    setDangXuLy(true);
    setThongBao("Đang nén ảnh...");
    try {
      const { file: fileNen, preview: previewNen } = await nenAnh(selectedFile);
      setFile(fileNen);
      setPreview(previewNen);
      onChange("");
      setThongBao("Ảnh đã nén. Bấm “Tải ảnh minh chứng” để tải lên.");
    } catch (error) {
      console.error("Lỗi nén ảnh minh chứng:", error);
      setThongBao(`Không thể nén ảnh: ${error.message}`);
      event.target.value = "";
    } finally {
      setDangXuLy(false);
    }
  }

  async function taiAnh() {
    if (!file) return;
    setDangXuLy(true);
    setThongBao("Đang tải ảnh minh chứng lên...");
    try {
      const url = await uploadAnh(file);
      setPreview(url);
      setFile(null);
      onChange(url);
      setThongBao("Đã tải ảnh minh chứng.");
    } catch (error) {
      console.error("Lỗi tải ảnh minh chứng:", error);
      setThongBao(`Không thể tải ảnh: ${error.message}`);
    } finally {
      setDangXuLy(false);
    }
  }

  function xoaAnh() {
    setFile(null);
    setPreview("");
    setThongBao("");
    onChange("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  return (
    <div className="sua-group">
      <label>Ảnh minh chứng (bắt buộc với “Có phép”, tối đa 10MB):</label>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={chonAnh}
        disabled={disabled || dangXuLy}
      />
      {file && (
        <button
          type="button"
          onClick={taiAnh}
          disabled={disabled || dangXuLy}
          style={{ marginTop: 8 }}
        >
          {dangXuLy ? "⏳ Đang tải..." : "📤 Tải ảnh minh chứng"}
        </button>
      )}
      {preview && (
        <div className="anh-preview" style={{ marginTop: 10 }}>
          <img src={preview} alt="Xem trước ảnh minh chứng" />
          <button
            type="button"
            className="xoa-anh-btn"
            onClick={xoaAnh}
            disabled={disabled || dangXuLy}
          >
            ✖ Xóa ảnh
          </button>
        </div>
      )}
      {thongBao && <p role="status" style={{ margin: "8px 0 0" }}>{thongBao}</p>}
    </div>
  );
}
