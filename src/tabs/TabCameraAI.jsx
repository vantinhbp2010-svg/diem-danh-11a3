import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  GIO_CHIEU,
  GIO_SANG,
  layGioPhutHienTai,
  layNgayHomNay,
  layThuHienTai,
} from "../thoiKhoaBieu";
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
function TabCameraAI({ students, maLop, onMark }) {
  const [running, setRunning] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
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
  const logContainerRef = useRef(null);
  const dangXuLyRef = useRef(false);   // ✅ Thêm dòng này — tránh overlap khi detect chậm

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
      if (!maLop) return;
      try {
        const { getTKB } = await import("../tkbStorage");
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
  }, [maLop]);

  function checkThoiGianDiemDanh(classId, now = new Date()) {
    const taoKetQua = (status, tietHienTai, thongBao) => ({
      status,
      tietHienTai,
      thongBao,
    });

    if (!classId || classId !== maLop || !tkbLopRef.current) {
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

    const tkbNgay = tkbLopRef.current[thu];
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

  async function start(cameraFacingMode = facingMode) {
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
      lastUnknownNoticeRef.current = 0;
      thongBaoRef.current = null;
      setThongBaoCamera(null);
      if (thongBaoTimeoutRef.current) {
        clearTimeout(thongBaoTimeoutRef.current);
        thongBaoTimeoutRef.current = null;
      }

      const mediaDevices = navigator.mediaDevices;
      if (!mediaDevices || typeof mediaDevices.getUserMedia !== "function") {
        setMsg("Trình duyệt không hỗ trợ camera. Vui lòng mở ứng dụng bằng HTTPS.");
        return;
      }

      setMsg("Đang xin quyền camera...");
      let stream;
      try {
        stream = await mediaDevices.getUserMedia({
          video: { facingMode: cameraFacingMode },
          audio: false,
        });
      } catch (error) {
        console.error("Không thể truy cập camera:", error);
        if (
          error?.name === "NotAllowedError" ||
          error?.name === "PermissionDeniedError" ||
          error?.name === "SecurityError"
        ) {
          setMsg("Vui lòng cấp quyền Camera trong Cài đặt trình duyệt");
        } else if (error?.name === "NotFoundError") {
          setMsg("Không tìm thấy camera trên thiết bị.");
        } else if (error?.name === "NotReadableError") {
          setMsg("Camera đang được ứng dụng khác sử dụng. Hãy đóng ứng dụng đó rồi thử lại.");
        } else {
          setMsg("Không mở được camera: " + (error?.message || "Lỗi không xác định"));
        }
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

      setMsg("Đang tải model nhận diện...");
      try {
        const faceapi = await loadFaceApi();
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri("/models"),
          faceapi.nets.faceLandmark68Net.loadFromUri("/models"),
          faceapi.nets.faceRecognitionNet.loadFromUri("/models"),
        ]);

        const { getFaces } = await import("../faceStorage");
        const faces = await getFaces(maLop);
        const labeled = Object.keys(faces).map((id) => {
          const descs = faces[id].map((d) => new Float32Array(d));
          return new faceapi.LabeledFaceDescriptors(id, descs);
        });

        if (labeled.length > 0) {
          matcherRef.current = new faceapi.FaceMatcher(labeled, 0.5);
          addLog(`✅ Đã load ${labeled.length} khuôn mặt`);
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
        setMsg("Không thể tải model nhận diện: " + (error?.message || "Lỗi không xác định"));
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

          const hs = students.find((s) => s.id === best.label);
          if (!hs) continue;
          coHocSinhDuocNhanDien = true;

          const nowDate = new Date();
          const checkGio = checkThoiGianDiemDanh(maLop, nowDate);
          if (checkGio.status !== "DANG_TRONG_TIET") {
            const tiet = checkGio.tietHienTai;
            const noticeKey = [
              layNgayHomNay(nowDate),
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
              `Đã điểm danh: ${hs.name} - ${maLop}`,
              5000
            );
            if (isSoundEnabled()) playSuccess();
          } else {
            hienThongBao(
              "error",
              res?.message || `Không thể điểm danh ${hs.name}.`,
              5000
            );
          }

          addLog(
            `🤖 ${hs.name} (${Math.round((1 - best.distance) * 100)}%) — Tiết ${tiet.tiet}${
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
  }, [maLop]);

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
      {tietHienTai ? (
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
          onClick={start}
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
