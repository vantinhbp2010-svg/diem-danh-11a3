import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Client } from "@gradio/client";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { confirmToast } from "../utils/toast";
import { saveFace } from "../faceStorage";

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
  const faceapiRef = useRef(null);

  useEffect(() => {
    async function init() {
      try {
        const faceapi = await import("face-api.js");
        faceapiRef.current = faceapi;

        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri("/models"),
          faceapi.nets.faceLandmark68Net.loadFromUri("/models"),
          faceapi.nets.faceRecognitionNet.loadFromUri("/models"),
        ]);

        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
        setLoaded(true);
        setStatus("✅ Camera sẵn sàng — chọn học sinh và bấm Chụp");
      } catch (err) {
        setStatus("❌ Lỗi: " + err.message);
      }
    }
    init();
    return () => {
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function capture() {
    if (saving) return;
    setSaving(true);
    setStatus("⏳ Đang xử lý và lưu khuôn mặt...");

    try {
      const videoEl = videoRef.current;
      const canvas = canvasRef.current;
      if (!videoEl || !canvas || videoEl.readyState < 2 || !videoEl.videoWidth) {
        setStatus("❌ Camera chưa sẵn sàng, vui lòng thử lại.");
        setSaving(false);
        return;
      }

      // 1. Lưu vector 128D vào Firebase cho Camera lớp (face-api.js)
      const faceapi = faceapiRef.current;
      if (faceapi) {
        const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.4 });
        const det = await faceapi.detectSingleFace(videoEl, options).withFaceLandmarks().withFaceDescriptor();
        if (det) {
          await saveFace(maLop, selected, det.descriptor);
          console.log("✅ Đã lưu vector 128D vào lop/.../faces");
        }
      }

      // 2. Chụp ảnh và gửi lên Hugging Face để lấy vector 512D
      const scale = Math.min(1, 640 / videoEl.videoWidth);
      canvas.width = Math.round(videoEl.videoWidth * scale);
      canvas.height = Math.round(videoEl.videoHeight * scale);
      const context = canvas.getContext("2d");
      context.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));

      const app = await Client.connect("Tinhbpvn/diem-danh-ai");
      const result = await app.predict("/lay_vector_512", [blob]);
     // ✅ LẤY DỮ LIỆU VÀ CHUYỂN ĐỔI NẾU LÀ CHUỖI
      let embedding512 = result.data[0];
      console.log("🔍 [DEBUG] Dữ liệu AI trả về (gốc):", embedding512);

      // Nếu AI trả về chuỗi JSON, chuyển thành mảng
      if (typeof embedding512 === "string") {
        try {
          embedding512 = JSON.parse(embedding512);
          console.log("🔍 [DEBUG] Đã parse chuỗi thành mảng.");
        } catch (e) {
          console.error("❌ Lỗi parse JSON:", e);
        }
      }

      // Kiểm tra lại lần cuối
      if (!embedding512 || !Array.isArray(embedding512) || embedding512.length !== 512) {
        throw new Error(`Không lấy được vector 512 chiều từ AI. Dữ liệu nhận được: ${JSON.stringify(embedding512).slice(0, 100)}...`);
      }

      console.log("✅ Đã lấy vector 512D từ Hugging Face");
      // 3. Lưu vào Firebase
      const docRef = doc(db, "diemdanh", "faces");
      const docSnap = await getDoc(docRef);
      let currentData = {};
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.data && typeof data.data === "object") {
          currentData = data.data;
        }
      }

      currentData[selected] = {
        name: students.find(s => s.id === selected)?.name || "Không rõ tên",
        embedding: embedding512,
      };

      await setDoc(docRef, { data: currentData });
      console.log("✅ Đã lưu vector 512D vào Firebase thành công");

      const hs = students.find((s) => s.id === selected);
      setStatus(`✅ Đã lưu khuôn mặt (128D + 512D): ${hs?.name}`);
      setSoDaChup((c) => c + 1);

      const idx = students.findIndex((s) => s.id === selected);
      if (idx < students.length - 1) {
        setTimeout(() => setSelectedId(students[idx + 1].id), 800);
      }
    } catch (err) {
      console.error("❌ Lỗi đăng ký:", err);
      setStatus(`❌ Lỗi: ${err.message}`);
    } finally {
      setSaving(false);
    }
  }

  async function xoaMat() {
    const hs = students.find((s) => s.id === selected);
    if (!(await confirmToast({ message: `Xóa khuôn mặt của ${hs?.name}?`, destructive: true }))) return;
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
        Đã chụp phiên này: <b style={{ color: "#10b981" }}>{soDaChup}</b> / {students.length}
      </p>

      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
        <select value={selected} onChange={(e) => setSelectedId(e.target.value)} style={{ padding: 10, fontSize: 16 }}>
          {students.map((s, i) => (
            <option key={s.id} value={s.id}>{i + 1}. {s.id} — {s.name}</option>
          ))}
        </select>
        <motion.button onClick={() => { if (idx > 0) setSelectedId(students[idx - 1].id); }} whileTap={{ scale: 0.97 }} style={{ background: "#94a3b8" }}>⬅ Trước</motion.button>
        <motion.button onClick={() => { if (idx < students.length - 1) setSelectedId(students[idx + 1].id); }} whileTap={{ scale: 0.97 }} style={{ background: "#94a3b8" }}>Sau ➡</motion.button>
      </div>

      <div>
        <video ref={videoRef} autoPlay muted width="400" style={{ borderRadius: 12, display: "block", marginBottom: 10, border: "3px solid #3b82f6" }} />
        <canvas ref={canvasRef} style={{ display: "none" }} />
      </div>

      <motion.button onClick={capture} whileTap={{ scale: 0.97 }} disabled={!loaded || saving} style={{ fontSize: 18, padding: "12px 24px", background: saving ? "#94a3b8" : "#3b82f6" }}>
        {saving ? "⏳ Đang xử lý..." : `📸 Chụp khuôn mặt cho ${hs?.name}`}
      </motion.button>
      <motion.button onClick={xoaMat} whileTap={{ scale: 0.97 }} disabled={!loaded || saving} style={{ background: "#e74c3c", marginLeft: 10, padding: "12px 20px" }}>
        🗑️ Xóa khuôn mặt
      </motion.button>

      {status && <div className="msg">{status}</div>}
    </>
  );
}

export default TabDangKyMat;