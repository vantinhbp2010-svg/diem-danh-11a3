import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Client } from "@gradio/client"; // ✅ Thư viện gọi Hugging Face
import { confirmToast } from "../utils/toast";

/* =============================================================
   TAB ĐĂNG KÝ KHUÔN MẶT (InsightFace 512D)
   ============================================================= */
function TabDangKyMat({ students, maLop }) {
  const [selectedId, setSelectedId] = useState(students[0]?.id || "");
  const selected = students.some((student) => student.id === selectedId)
    ? selectedId
    : students[0]?.id || "";
  const [status, setStatus] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [soDaChup, setSoDaChup] = useState(0);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const canvasRef = useRef(null);

  // Khởi tạo camera
  useEffect(() => {
    async function init() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
        setLoaded(true);
        setStatus("✅ Camera sẵn sàng — chọn học sinh và bấm Chụp");
      } catch (err) {
        setStatus("❌ Lỗi camera: " + err.message);
      }
    }
    init();
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  // Hàm chụp và gửi lên Hugging Face
  async function capture() {
    if (saving) return;
    setSaving(true);
    setStatus("⏳ Đang gửi ảnh lên AI (InsightFace)...");

    try {
      const videoEl = videoRef.current;
      const canvas = canvasRef.current;
      if (!videoEl || !canvas || videoEl.readyState < 2 || !videoEl.videoWidth) {
        setStatus("❌ Camera chưa sẵn sàng, vui lòng thử lại.");
        setSaving(false);
        return;
      }

      // 1. Chụp ảnh từ camera
      const scale = Math.min(1, 640 / videoEl.videoWidth);
      canvas.width = Math.round(videoEl.videoWidth * scale);
      canvas.height = Math.round(videoEl.videoHeight * scale);
      const context = canvas.getContext("2d");
      context.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
      
      // Chuyển thành Blob
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));

      // 2. Kết nối tới Hugging Face
      const app = await Client.connect("Tinhbpvn/diem-danh-ai");

      // 3. Gửi ảnh lên để đăng ký
      // Endpoint /dang_ky_khuon_mat phải khớp với hàm trong app.py
      const result = await app.predict("/dang_ky_khuon_mat", [
        blob, // File ảnh
        selected, // Mã HS
        students.find(s => s.id === selected)?.name || "Không rõ tên" // Tên HS
      ]);

      const outputText = result.data[0] || "";
      console.log("Kết quả từ Hugging Face:", outputText);

      // 4. Xử lý kết quả trả về
      if (outputText.includes("✅ Đăng ký thành công")) {
        const hs = students.find((s) => s.id === selected);
        setStatus(`✅ Đã lưu khuôn mặt 512D: ${hs?.name}`);
        setSoDaChup((c) => c + 1);

        // Tự động chuyển sang học sinh tiếp theo
        const idx = students.findIndex((s) => s.id === selected);
        if (idx < students.length - 1) {
          setTimeout(() => setSelectedId(students[idx + 1].id), 800);
        }
      } else {
        setStatus(`❌ Lỗi từ AI: ${outputText}`);
      }
    } catch (err) {
      console.error("Lỗi đăng ký:", err);
      setStatus(`❌ Lỗi kết nối: ${err.message}`);
    } finally {
      setSaving(false);
    }
  }

  // Hàm xóa khuôn mặt (giữ nguyên)
  async function xoaMat() {
    const hs = students.find((s) => s.id === selected);
    if (!(await confirmToast({
      message: `Xóa khuôn mặt của ${hs?.name}?`,
      destructive: true,
    }))) return;
    setSaving(true);
    try {
      const { clearFaces } = await import("../faceStorage");
      await clearFaces(maLop, selected);
      setStatus(`🗑️ Đã xóa khuôn mặt của ${hs?.name}`);
    } catch (err) {
      setStatus("❌ Lỗi xóa: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  const hs = students.find((s) => s.id === selected);
  const idx = students.findIndex((s) => s.id === selected);

  return (
    <>
      <p style={{ background: "#dbeafe", padding: 10, borderRadius: 8 }}>
        💡 Chọn học sinh → nhìn thẳng camera → bấm <b>📸 Chụp</b>
      </p>

      <p>
        Đã chụp phiên này: <b style={{ color: "#10b981" }}>{soDaChup}</b> /{" "}
        {students.length}
      </p>

      <div
        style={{
          display: "flex",
          gap: 10,
          alignItems: "center",
          marginBottom: 10,
          flexWrap: "wrap",
        }}
      >
        <select
          value={selected}
          onChange={(e) => setSelectedId(e.target.value)}
          style={{ padding: 10, fontSize: 16 }}
        >
          {students.map((s, i) => (
            <option key={s.id} value={s.id}>
              {i + 1}. {s.id} — {s.name}
            </option>
          ))}
        </select>

        <motion.button
          onClick={() => {
            if (idx > 0) setSelectedId(students[idx - 1].id);
          }}
          whileTap={{ scale: 0.97 }}
          style={{ background: "#94a3b8" }}
        >
          ⬅ Trước
        </motion.button>
        <motion.button
          onClick={() => {
            if (idx < students.length - 1) setSelectedId(students[idx + 1].id);
          }}
          whileTap={{ scale: 0.97 }}
          style={{ background: "#94a3b8" }}
        >
          Sau ➡
        </motion.button>
      </div>

      <div>
        <video
          ref={videoRef}
          autoPlay
          muted
          width="400"
          style={{
            borderRadius: 12,
            display: "block",
            marginBottom: 10,
            border: "3px solid #3b82f6",
          }}
        />
        <canvas ref={canvasRef} style={{ display: "none" }} />
      </div>

      <motion.button
        onClick={capture}
        whileTap={{ scale: 0.97 }}
        disabled={!loaded || saving}
        style={{
          fontSize: 18,
          padding: "12px 24px",
          background: saving ? "#94a3b8" : "#3b82f6",
        }}
      >
        {saving ? "⏳ Đang xử lý..." : `📸 Chụp khuôn mặt cho ${hs?.name}`}
      </motion.button>
      <motion.button
        onClick={xoaMat}
        whileTap={{ scale: 0.97 }}
        disabled={!loaded || saving}
        style={{ background: "#e74c3c", marginLeft: 10, padding: "12px 20px" }}
      >
        🗑️ Xóa khuôn mặt
      </motion.button>

      {status && <div className="msg">{status}</div>}
    </>
  );
}

export default TabDangKyMat;