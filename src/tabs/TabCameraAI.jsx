import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { auth } from "../firebase";
import {
  GIO_CHIEU,
  GIO_SANG,
  layGioPhutHienTai,
  layNgayHomNay,
  layThuHienTai,
} from "../thoiKhoaBieu";
import { getFaces } from "../faceStorage";
import { getTKB } from "../tkbStorage";
import { isSoundEnabled, playSuccess, unlockAudio } from "../utils/sound";

function phutTrongNgay(gio) {
  const [gioSo, phutSo] = gio.split(":").map(Number);
  return gioSo * 60 + phutSo;
}

function layTietCoTrongTKB(tkbNgay, buoi, danhSachGio) {
  const tietTrongTKB = tkbNgay?.[buoi];
  if (!tietTrongTKB) return [];

  return danhSachGio
    .filter(({ tiet }) => {
      const index = buoi === "sang" ? tiet - 1 : tiet - 2;
      return Array.isArray(tietTrongTKB)
        ? tietTrongTKB[index] === true
        : tietTrongTKB[`t${index}`] === true;
    })
    .map((tiet) => ({ ...tiet, buoi }));
}

function ThongBaoCamera({ thongBao }) {
  if (!thongBao) return null;

  return (
    <div
      className={`camera-notice camera-notice--${thongBao.type}`}
      role="status"
      aria-live="polite"
    >
      {thongBao.text}
    </div>
  );
}

/* =============================================================
   TAB CAMERA AI
   ============================================================= */
function TabCameraAI({
  students,
  maLop,
  isAdmin = false,
  onMark,
}) {
  const [running, setRunning] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cheDo, setCheDo] = useState("lop");
  const [facingMode, setFacingMode] = useState("environment");
  const [msg, setMsg] = useState("");
  const [thongBaoCamera, setThongBaoCamera] = useState(null);
  const [lastLog, setLastLog] = useState([]);
  const [soNhanDien, setSoNhanDien] = useState(0);
  const [tietHienTai, setTietHienTai] = useState(null);

  const faceIntervalRef = useRef(null);
  const markedInSessionRef = useRef(new Set());
  const faceapiRef = useRef(null);
  const matcherRef = useRef(null);
  const tkbLopRef = useRef(null);
  const tkbByClassRef = useRef(new Map());
  const activeClassRef = useRef(maLop);
  const lastDetectRef = useRef(0);
  const tietTimerRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const startingRef = useRef(false);
  const thongBaoRef = useRef(null);
  const thongBaoTimeoutRef = useRef(null);
  const lastUnknownNoticeRef = useRef(0);
  const timeNoticeKeyRef = useRef("");
  const schoolNoticeRef = useRef(new Map());
  const logContainerRef = useRef(null);
  const dangXuLyRef = useRef(false);   // ✅ Thêm dòng này — tránh overlap khi detect chậm
  const canvasRef = useRef(null);
  const requestControllerRef = useRef(null);

  function addLog(text) {
    const time = new Date().toTimeString().slice(0, 8);
    setLastLog((prev) => [...prev, `[${time}] ${text}`].slice(-30));
  }

  useEffect(() => {
    const logContainer = logContainerRef.current;
    if (logContainer) logContainer.scrollTop = logContainer.scrollHeight;
  }, [lastLog]);

  function hienThongBao(type, text, duration = 5000, chiKhiDangRanh = false) {
    if (
      chiKhiDangRanh &&
      thongBaoRef.current &&
      thongBaoRef.current.expiresAt > Date.now()
    ) {
      return;
    }

    if (thongBaoTimeoutRef.current) {
      clearTimeout(thongBaoTimeoutRef.current);
    }

    const thongBao = { type, text, expiresAt: Date.now() + duration };
    thongBaoRef.current = thongBao;
    setThongBaoCamera(thongBao);
    thongBaoTimeoutRef.current = setTimeout(() => {
      thongBaoRef.current = null;
      setThongBaoCamera(null);
      thongBaoTimeoutRef.current = null;
    }, duration);
  }

  useEffect(() => {
    async function capNhat() {
      const { tietDangDienRaTheoGio } = await import("../thoiKhoaBieu");
      const t = tietDangDienRaTheoGio();
      setTietHienTai(t);
    }
    capNhat();
    tietTimerRef.current = setInterval(capNhat, 30000);
    return () => {
      if (tietTimerRef.current) clearInterval(tietTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadTKB() {
      tkbLopRef.current = null;
      if (!maLop || cheDo === "toan-truong") return;
      try {
        const tkb = await getTKB(maLop);
        if (active) {
          console.log("✅ Load TKB lớp", maLop, ":", tkb);
          tkbLopRef.current = tkb;
        }
      } catch (err) {
        if (active) console.error("Lỗi load TKB:", err);
      }
    }
    loadTKB();
    return () => {
      active = false;
    };
  }, [maLop, cheDo]);

  function checkThoiGianDiemDanh(
    classId,
    now = new Date(),
    tkbLop = classId === maLop ? tkbLopRef.current : null
  ) {
    const taoKetQua = (status, tietHienTai, thongBao) => ({
      status,
      tietHienTai,
      thongBao,
    });

    if (!classId || !tkbLop) {
      return taoKetQua(
        "DA_QUA_TIET",
        null,
        "Không tải được thời khóa biểu lớp. Không thể điểm danh."
      );
    }

    const thu = layThuHienTai(now);
    if (!thu) {
      return taoKetQua(
        "DA_QUA_TIET",
        null,
        "Hôm nay không có tiết học. Không thể điểm danh."
      );
    }

    const tkbNgay = tkbLop[thu];
    if (!tkbNgay) {
      return taoKetQua(
        "DA_QUA_TIET",
        null,
        "Hôm nay lớp không có thời khóa biểu. Không thể điểm danh."
      );
    }

    const tietSang = layTietCoTrongTKB(tkbNgay, "sang", GIO_SANG);
    const tietChieu = layTietCoTrongTKB(tkbNgay, "chieu", GIO_CHIEU);
    const tatCaTiet = [...tietSang, ...tietChieu].sort(
      (a, b) => phutTrongNgay(a.vao) - phutTrongNgay(b.vao)
    );
    const gioHienTai = phutTrongNgay(layGioPhutHienTai(now));

    const tietDangHoc = tatCaTiet.find(
      (tiet) =>
        gioHienTai >= phutTrongNgay(tiet.vao) &&
        gioHienTai <= phutTrongNgay(tiet.ra)
    );
    if (tietDangHoc) {
      return taoKetQua("DANG_TRONG_TIET", tietDangHoc, "");
    }

    const tietSangCuoi = tietSang[tietSang.length - 1];
    const tietChieuDau = tietChieu[0];
    if (
      tietSangCuoi &&
      tietChieuDau &&
      gioHienTai > phutTrongNgay(tietSangCuoi.ra) &&
      gioHienTai < phutTrongNgay(tietChieuDau.vao)
    ) {
      return taoKetQua(
        "CHO_TIET_CHIEU",
        tietChieuDau,
        "Đã hết tiết sáng. Chiều nay có tiết, vui lòng quay lại điểm danh vào buổi chiều."
      );
    }

    const tietDaHet = tatCaTiet
      .filter((tiet) => gioHienTai > phutTrongNgay(tiet.ra))
      .sort((a, b) => phutTrongNgay(b.ra) - phutTrongNgay(a.ra))[0];
    if (tietDaHet) {
      return taoKetQua(
        "DA_QUA_TIET",
        tietDaHet,
        `Đã hết tiết ${tietDaHet.tiet} buổi ${
          tietDaHet.buoi === "sang" ? "sáng" : "chiều"
        }. Không thể điểm danh.`
      );
    }

    const tietSapToi = tatCaTiet.find(
      (tiet) => gioHienTai < phutTrongNgay(tiet.vao)
    );
    if (tietSapToi) {
      return taoKetQua(
        "DA_QUA_TIET",
        tietSapToi,
        `Chưa đến tiết ${tietSapToi.tiet}. Không thể điểm danh.`
      );
    }

    return taoKetQua(
      "DA_QUA_TIET",
      null,
      "Hôm nay lớp không có tiết theo thời khóa biểu. Không thể điểm danh."
    );
  }

  async function loadFaceApi() {
    const faceapi = await import("face-api.js");
    faceapiRef.current = faceapi;
    return faceapi;
  }

  function getTKBTheoLop(classId) {
    let request = tkbByClassRef.current.get(classId);
    if (!request) {
      request = getTKB(classId).catch((error) => {
        tkbByClassRef.current.delete(classId);
        throw error;
      });
      tkbByClassRef.current.set(classId, request);
    }
    return request;
  }

  function startInsightFace() {
    const apiUrl = (
      import.meta.env.VITE_FACE_API_URL || "http://localhost:8000"
    ).replace(/\/+$/, "");

    faceIntervalRef.current = setInterval(async () => {
      if (dangXuLyRef.current) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2 || !video.videoWidth) return;

      const tokenUser = auth.currentUser;
      if (!tokenUser) {
        hienThongBao("error", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
        void stop();
        return;
      }

      dangXuLyRef.current = true;
      const controller = new AbortController();
      requestControllerRef.current = controller;
      try {
        const scale = Math.min(1, 640 / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Không thể tạo canvas camera.");
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageBase64 = canvas.toDataURL("image/jpeg", 0.72);
        const token = await tokenUser.getIdToken();
        const response = await fetch(`${apiUrl}/api/nhan-dien`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ image_base64: imageBase64 }),
          signal: controller.signal,
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(
            payload.detail || payload.error || `Backend trả về lỗi ${response.status}.`
          );
        }

        const matches = Array.isArray(payload)
          ? payload
          : Array.isArray(payload.results)
            ? payload.results
            : [];
        for (const student of matches) {
          if (!student.maHS || !student.maLop) continue;

          let tkb;
          try {
            tkb = await getTKBTheoLop(student.maLop);
          } catch (error) {
            const noticeKey = `LOI_TKB:${student.maLop}`;
            const lastNotice = schoolNoticeRef.current.get(noticeKey) || 0;
            if (Date.now() - lastNotice >= 8000) {
              schoolNoticeRef.current.set(noticeKey, Date.now());
              hienThongBao(
                "error",
                `Không thể tải thời khóa biểu lớp ${student.maLop}.`,
                5000
              );
              addLog(`❌ Lỗi tải TKB lớp ${student.maLop}: ${error.message}`);
            }
            continue;
          }

          const now = new Date();
          const checkGio = checkThoiGianDiemDanh(student.maLop, now, tkb);
          if (checkGio.status !== "DANG_TRONG_TIET") {
            const tiet = checkGio.tietHienTai;
            const noticeKey = [
              layNgayHomNay(now),
              student.maLop,
              checkGio.status,
              tiet?.buoi || "",
              tiet?.tiet || "",
            ].join(":");
            const lastNotice = schoolNoticeRef.current.get(noticeKey) || 0;
            if (Date.now() - lastNotice >= 8000) {
              schoolNoticeRef.current.set(noticeKey, Date.now());
              addLog(`⏰ Lớp ${student.maLop}: ${checkGio.thongBao}`);
            }
            continue;
          }

          const tiet = checkGio.tietHienTai;
          const markKey = [
            layNgayHomNay(now),
            student.maLop,
            student.maHS,
            tiet.buoi,
            tiet.tiet,
          ].join(":");
          if (markedInSessionRef.current.has(markKey)) continue;

          const result = await onMark(student.maHS, tiet.buoi, tiet.tiet, {
            sound: false,
          });
          markedInSessionRef.current.add(markKey);
          const tenHocSinh = student.tenHS || student.maHS;
          if (result?.ok) {
            setSoNhanDien((count) => count + 1);
            hienThongBao(
              "success",
              `Đã điểm danh: ${tenHocSinh} - Lớp ${student.maLop}`,
              5000
            );
            if (isSoundEnabled()) playSuccess();
          } else {
            hienThongBao(
              "warning",
              result?.message || `Không thể điểm danh ${tenHocSinh}.`,
              5000
            );
          }

          addLog(
            `🤖 ${tenHocSinh} (${Math.round((student.doTinCay || 0) * 100)}%) — Lớp ${student.maLop}, tiết ${tiet.tiet}${
              result?.ok ? ` (${result.trangThai})` : ` — ${result?.message || "lỗi"}`
            }`
          );
        }

        if (matches.length === 0 && Date.now() - lastUnknownNoticeRef.current >= 8000) {
          lastUnknownNoticeRef.current = Date.now();
          hienThongBao("warning", "Chưa nhận diện được học sinh.", 2200, true);
        } else if (matches.length > 1) {
          addLog(`👥 InsightFace nhận diện ${matches.length} khuôn mặt trong ảnh`);
        }
      } catch (error) {
        if (error.name !== "AbortError") {
          console.warn("Lỗi gọi backend InsightFace:", error);
          hienThongBao(
            "error",
            `Không thể kết nối dịch vụ nhận diện: ${error.message}`,
            5000,
            true
          );
        }
      } finally {
        if (requestControllerRef.current === controller) {
          requestControllerRef.current = null;
        }
        dangXuLyRef.current = false;
      }
    }, 250);
  }

  async function start(cameraFacingMode = facingMode) {
    if (cheDo === "toan-truong" && !isAdmin) {
      setMsg("Chỉ Admin mới được dùng Camera Toàn trường.");
      return;
    }
    if (startingRef.current || streamRef.current) return;
    startingRef.current = true;
    setCameraStarting(true);

    try {
      if (isSoundEnabled()) {
        void unlockAudio().catch((error) => {
          console.warn("Không thể kích hoạt âm thanh camera:", error);
        });
      }

      setMsg("");
      setLastLog([]);
      setSoNhanDien(0);
      markedInSessionRef.current = new Set();
      timeNoticeKeyRef.current = "";
      schoolNoticeRef.current.clear();
      lastUnknownNoticeRef.current = 0;
      thongBaoRef.current = null;
      setThongBaoCamera(null);
      if (thongBaoTimeoutRef.current) {
        clearTimeout(thongBaoTimeoutRef.current);
        thongBaoTimeoutRef.current = null;
      }

      const mediaDevices = navigator.mediaDevices;
      if (!mediaDevices || typeof mediaDevices.getUserMedia !== "function") {
        setMsg(
          "Không tìm thấy Camera. Vui lòng kiểm tra kết nối hoặc cấp quyền trình duyệt."
        );
        return;
      }

      setMsg("Đang xin quyền camera...");
      let stream;
      let cameraError;
      const videoOptions =
        cameraFacingMode === "user"
          ? [{ facingMode: "user" }, { facingMode: { ideal: "environment" } }, true]
          : [{ facingMode: { ideal: "environment" } }, { facingMode: "user" }, true];

      for (const video of videoOptions) {
        try {
          stream = await mediaDevices.getUserMedia({ video, audio: false });
          break;
        } catch (error) {
          cameraError = error;
          console.warn("Không mở được camera với cấu hình:", video, error);
        }
      }

      if (!stream) {
        console.error("Không thể truy cập camera sau các lần thử:", cameraError);
        setMsg(
          "Không tìm thấy Camera. Vui lòng kiểm tra kết nối hoặc cấp quyền trình duyệt."
        );
        return;
      }

      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((track) => track.stop());
        setMsg("Không tìm thấy khung hiển thị camera. Vui lòng thử lại.");
        return;
      }

      streamRef.current = stream;
      video.srcObject = stream;
      try {
        await video.play();
      } catch (error) {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        video.srcObject = null;
        setMsg("Không thể phát video camera. Vui lòng chạm Bật Camera và thử lại.");
        console.error("Không thể phát video camera:", error);
        return;
      }

      if (cheDo === "toan-truong") {
        setMsg("");
        setRunning(true);
        startInsightFace();
        return;
      }

      setMsg("Đang tải model nhận diện...");
      try {
        const faceapi = await loadFaceApi();
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri("/models"),
          faceapi.nets.faceLandmark68Net.loadFromUri("/models"),
          faceapi.nets.faceRecognitionNet.loadFromUri("/models"),
        ]);

        const faces = await getFaces(maLop);
        const labeled = Object.keys(faces).map((id) => {
          const descriptors = faces[id].map(
            (descriptor) => new Float32Array(descriptor)
          );
          return new faceapi.LabeledFaceDescriptors(id, descriptors);
        });
        const matcher =
          labeled.length > 0 ? new faceapi.FaceMatcher(labeled, 0.5) : null;

        matcherRef.current = matcher;
        if (matcher) {
          const soNhanDang = matcher.labeledDescriptors.length;
          addLog(
                `✅ Đã load ${soNhanDang} khuôn mặt`
          );
        } else {
          matcherRef.current = null;
          addLog("⚠️ Chưa có khuôn mặt nào đăng ký");
        }

        setRunning(true);
        setMsg("");
        startFace();
      } catch (error) {
        console.error("Lỗi tải model nhận diện:", error);
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        video.srcObject = null;
        setRunning(false);
        setMsg("Không thể khởi tạo nhận diện: " + (error?.message || "Lỗi không xác định"));
      }
    } finally {
      startingRef.current = false;
      setCameraStarting(false);
    }
  }

  function startFace() {
    const faceapi = faceapiRef.current;
    if (!matcherRef.current) {
      addLog("⚠️ Bỏ qua nhận diện mặt — chưa có dữ liệu");
      return;
    }

    const TINY_OPTIONS = new faceapi.TinyFaceDetectorOptions({
      inputSize: 416,        // ✅ Tăng từ 224 → 416 để bắt được nhiều mặt nhỏ
      scoreThreshold: 0.4,
    });

    faceIntervalRef.current = setInterval(async () => {
      // ✅ Chống overlap: nếu lần trước chưa xử lý xong thì bỏ qua
      if (dangXuLyRef.current) return;

      const now = Date.now();
      if (now - lastDetectRef.current < 700) return;   // ✅ Tăng 500 → 700ms cho kịp xử lý nhiều mặt
      lastDetectRef.current = now;

      const videoEl = videoRef.current;
      if (!videoEl) return;
      if (videoEl.readyState < 2) return;
      if (!videoEl.videoWidth || !videoEl.videoHeight) return;

      dangXuLyRef.current = true;
      try {
        // ✅ ĐỔI: detectAllFaces + withFaceDescriptors
        const detections = await faceapi
          .detectAllFaces(videoEl, TINY_OPTIONS)
          .withFaceLandmarks()
          .withFaceDescriptors();

        if (!detections || detections.length === 0) {
          dangXuLyRef.current = false;
          return;
        }

        let coHocSinhDuocNhanDien = false;
        for (const det of detections) {
          const best = matcherRef.current.findBestMatch(det.descriptor);
          if (best.label === "unknown") continue;

          const studentId = best.label;
          const classId = maLop;
          const hs = students.find((student) => student.id === studentId);
          if (!hs) continue;
          coHocSinhDuocNhanDien = true;
          const tenHocSinh = hs.name || hs.hoTen || studentId;

          const nowDate = new Date();
          const checkGio = checkThoiGianDiemDanh(
            classId,
            nowDate,
            tkbLopRef.current
          );
          if (checkGio.status !== "DANG_TRONG_TIET") {
            const tiet = checkGio.tietHienTai;
            const noticeKey = [
              layNgayHomNay(nowDate),
              classId,
              checkGio.status,
              tiet?.buoi || "",
              tiet?.tiet || "",
            ].join(":");
            if (timeNoticeKeyRef.current !== noticeKey) {
              timeNoticeKeyRef.current = noticeKey;
              hienThongBao("warning", checkGio.thongBao, 6000);
              addLog(`⏰ ${checkGio.thongBao}`);
            }
            continue;
          }

          timeNoticeKeyRef.current = "";
          const tiet = checkGio.tietHienTai;
          const markKey = [
            layNgayHomNay(nowDate),
            classId,
            hs.id,
            tiet.buoi,
            tiet.tiet,
          ].join(":");
          if (markedInSessionRef.current.has(markKey)) continue;

          markedInSessionRef.current.add(markKey);
          const res = await onMark(hs.id, tiet.buoi, tiet.tiet, {
            sound: false,
          });
          if (res?.ok) {
            setSoNhanDien((c) => c + 1);
            hienThongBao(
              "success",
              `Đã điểm danh: ${tenHocSinh} - Lớp ${classId}`,
              5000
            );
            if (isSoundEnabled()) playSuccess();
          } else {
            hienThongBao(
              "error",
              res?.message || `Không thể điểm danh ${tenHocSinh}.`,
              5000
            );
          }

          addLog(
            `🤖 ${tenHocSinh} (${Math.round((1 - best.distance) * 100)}%) — Lớp ${classId}, tiết ${tiet.tiet}${
              res?.ok
                ? ` (${res.trangThai}${
                    res.phutTre > 0 ? `, trễ ${res.phutTre}p` : ""
                  })`
                : ` — ${res?.message || "lỗi"}`
            }`
          );
        }

        // Log số mặt detect được trong frame này (mỗi 3s để đỡ spam)
        if (
          !coHocSinhDuocNhanDien &&
          Date.now() - lastUnknownNoticeRef.current >= 8000
        ) {
          lastUnknownNoticeRef.current = Date.now();
          hienThongBao("error", "Không nhận diện được", 2200, true);
        }

        if (detections.length > 1 && now % 3000 < 700) {
          addLog(`👥 Phát hiện ${detections.length} khuôn mặt`);
        }
      } catch (e) {
        console.warn("Lỗi detect:", e);
        hienThongBao(
          "error",
          "Lỗi nhận diện khuôn mặt. Vui lòng thử lại.",
          5000,
          true
        );
      } finally {
        dangXuLyRef.current = false;
      }
    }, 500);
  }

  async function stop() {
    if (faceIntervalRef.current) {
      clearInterval(faceIntervalRef.current);
      faceIntervalRef.current = null;
    }
    if (requestControllerRef.current) {
      requestControllerRef.current.abort();
      requestControllerRef.current = null;
    }
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) stream.getTracks().forEach((track) => track.stop());
    if (videoRef.current?.srcObject === stream) videoRef.current.srcObject = null;
    setRunning(false);
    setMsg("");
  }

  async function toggleCamera() {
    if (startingRef.current) return;

    const nextFacingMode =
      facingMode === "environment" ? "user" : "environment";
    if (running || streamRef.current) {
      await stop();
      setFacingMode(nextFacingMode);
      await start(nextFacingMode);
      return;
    }

    setFacingMode(nextFacingMode);
  }

  useEffect(() => {
    if (cheDo === "toan-truong") {
      activeClassRef.current = maLop;
      return;
    }
    if (activeClassRef.current === maLop) return;
    activeClassRef.current = maLop;
    matcherRef.current = null;
    timeNoticeKeyRef.current = "";
    if (faceIntervalRef.current) clearInterval(faceIntervalRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setRunning(false);
    setMsg("");
  }, [cheDo, maLop]);

  useEffect(() => {
    return () => {
      stop();
      if (thongBaoTimeoutRef.current) {
        clearTimeout(thongBaoTimeoutRef.current);
      }
    };
  }, []);

  return (
    <section
      className="camera-container"
      aria-label="Điểm danh bằng camera AI"
      style={{ paddingBottom: "100px" }}
    >
      {isAdmin && (
        <div className="camera-mode-switch" role="group" aria-label="Chế độ camera">
          <button
            type="button"
            className={cheDo === "lop" ? "active" : ""}
            disabled={running || cameraStarting}
            onClick={() => setCheDo("lop")}
          >
            Camera lớp
          </button>
          <button
            type="button"
            className={cheDo === "toan-truong" ? "active" : ""}
            disabled={running || cameraStarting}
            onClick={() => setCheDo("toan-truong")}
          >
            🌐 Camera Toàn trường
          </button>
        </div>
      )}

      {cheDo === "toan-truong" ? (
        <div className="camera-status camera-status--lesson" role="status">
          <div className="camera-status-copy">
            <p className="camera-status-title">🌐 Camera Toàn trường</p>
            <p className="camera-status-detail">
              InsightFace xử lý ảnh qua backend; TKB được kiểm tra riêng theo lớp.
            </p>
          </div>
          <span className="camera-badge">Đã nhận diện: {soNhanDien}</span>
        </div>
      ) : tietHienTai ? (
        <div className="camera-status camera-status--lesson" role="status">
          <div className="camera-status-copy">
            <p className="camera-status-title">
            📚 Đang tiết {tietHienTai.tiet} — Buổi{" "}
            {tietHienTai.buoi === "sang" ? "Sáng" : "Chiều"}
            </p>
            <p className="camera-status-detail">
              ⏰ Thời gian: {tietHienTai.vao} — {tietHienTai.ra}
            </p>
          </div>
          <span className="camera-badge">Đã nhận diện: {soNhanDien}</span>
        </div>
      ) : (
        <div className="camera-status camera-status--idle" role="status">
          <div className="camera-status-copy">
            <p className="camera-status-title">
              ⏰ Hiện không trong tiết học nào
            </p>
            <p className="camera-status-detail">
              Camera vẫn bật được — chỉ thông báo khi nhận diện sai giờ
            </p>
          </div>
          <span className="camera-badge">Đã nhận diện: {soNhanDien}</span>
        </div>
      )}

      <div className={`camera-video-shell${running ? " is-running" : ""}`}>
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className="camera-video"
          style={{ width: "100%", height: "auto", objectFit: "cover" }}
          aria-label="Hình ảnh camera điểm danh"
        />
        <canvas ref={canvasRef} hidden aria-hidden="true" />
        <div className="camera-video-overlay" aria-hidden="true">
          <span className="camera-corner camera-corner--tl" />
          <span className="camera-corner camera-corner--tr" />
          <span className="camera-corner camera-corner--bl" />
          <span className="camera-corner camera-corner--br" />
          <span className="camera-scan-line" />
        </div>
        <span className={`camera-live${running ? " is-live" : ""}`}>
          <span aria-hidden="true" />
          {running ? "Đang quét" : "Camera đang tắt"}
        </span>
      </div>

      <motion.button
        type="button"
        onClick={toggleCamera}
        disabled={cameraStarting}
        whileTap={{ scale: 0.97 }}
        className="camera-action"
        style={{ margin: "12px 0", background: "#475569" }}
        aria-label={`Chuyển sang camera ${
          facingMode === "environment" ? "trước" : "sau"
        }`}
      >
        <span aria-hidden="true">🔄</span>
        Camera {facingMode === "environment" ? "sau" : "trước"}
      </motion.button>

      {!running ? (
        <motion.button
          onClick={() => start()}
          whileTap={{ scale: 0.97 }}
          className="camera-action camera-action--start"
        >
          <span aria-hidden="true">▶</span> Bật Camera
        </motion.button>
      ) : (
        <motion.button
          onClick={stop}
          whileTap={{ scale: 0.97 }}
          className="camera-action camera-action--stop"
        >
          <span aria-hidden="true">⏹</span> Tắt Camera
        </motion.button>
      )}

      <ThongBaoCamera thongBao={thongBaoCamera} />
      {msg && <div className="msg">{msg}</div>}

      {lastLog.length > 0 && (
        <div className="camera-log" ref={logContainerRef}>
          <h4>Nhật ký ({lastLog.length})</h4>
          <ul role="log" aria-live="polite">
            {lastLog.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default TabCameraAI;
