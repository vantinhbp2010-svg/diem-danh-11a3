import {
  lazy,
  Suspense,
  useCallback,
  useState,
  useEffect,
  useRef,
  Component,
} from "react";
import {
  AnimatePresence,
  MotionConfig,
  motion,
} from "framer-motion";
import { useNavigate } from "react-router-dom";
import {
  layGioPhutHienTai,
  layNgayHomNay,
  tinhTrangThai,
} from "./thoiKhoaBieu";
import {
  getAttendanceByMonth,
  markAttendance,
  xoaDiemDanh,
  xoaTatCaCuaHocSinh,
  getAttendanceByDate,
  updateAttendance,
  invalidateAttendanceCacheForDate,
  xoaDiemDanhTheoNgay,
  tinhThongKeThang,
  restoreAttendanceSession,
  syncQueuedAttendance,
} from "./storage";
import {
  queueOfflineAction,
  readOfflineQueue,
  syncOfflineQueue,
} from "./offlineSync";
import { logout, getUser, subscribeTeacherState } from "./auth";
import { useStudents } from "./StudentsContext";
import MenuTinhNang from "./MenuTinhNang";
import { useUx } from "./UxContext";
import { SkeletonLoading } from "./UxComponents";
import SkeletonCard from "./components/skeleton/SkeletonCard";
import SkeletonChart from "./components/skeleton/SkeletonChart";
import SkeletonTable from "./components/skeleton/SkeletonTable";
import SoundSettings from "./components/SoundSettings";
import PasswordSettings from "./components/PasswordSettings";
import { playAttendance, playError } from "./utils/sound";
import { confirmToast } from "./utils/toast";
import { adminRequest } from "./utils/adminRequest";
import "./App.css";

function mergeQueuedAttendance(attendanceForDate, date) {
  return readOfflineQueue().reduce((attendance, item) => {
    if (item.action !== "markAttendance" || item.payload?.date !== date) {
      return attendance;
    }

    const { studentId, buoi, tiet, record } = item.payload;
    const keyTiet = `tiet${tiet}`;
    return {
      ...attendance,
      [studentId]: {
        ...attendance[studentId],
        [buoi]: {
          ...attendance[studentId]?.[buoi],
          [keyTiet]: record,
        },
      },
    };
  }, attendanceForDate || {});
}

const News = lazy(() => import("./News"));
const TabThiDua = lazy(() => import("./TabThiDua"));
const TabBaoCaoToanTruong = lazy(() => import("./TabBaoCaoToanTruong"));
const QuanLyLop = lazy(() => import("./QuanLyLop"));
const TabThoiKhoaBieu = lazy(() => import("./TabThoiKhoaBieu"));
const TabQuanLyTaiKhoan = lazy(() => import("./TabQuanLyTaiKhoan"));
const TabDiemDanh = lazy(() => import("./tabs/TabDiemDanh"));
const TabCameraAI = lazy(() => import("./tabs/TabCameraAI"));
const TabCameraToanTruong = lazy(() =>
  import("./components/TabCameraToanTruong")
);
const TabLichSu = lazy(() => import("./tabs/TabLichSu"));
const TabThongKe = lazy(() => import("./tabs/TabThongKe"));
const TabDangKyMat = lazy(() => import("./tabs/TabDangKyMat"));
const TabLichTrongDai = lazy(() => import("./TabLichTrongDai"));
const QuanLyThongBao = lazy(() => import("./QuanLyThongBao"));

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            padding: 20,
            color: "#dc2626",
            background: "#fee2e2",
            borderRadius: 10,
            margin: "20px 0",
          }}
        >
          <h4 style={{ margin: "0 0 10px" }}>
            ⚠️ Có lỗi xảy ra khi tải tính năng này
          </h4>
          <p style={{ margin: 0, fontSize: 14 }}>
            {this.state.error?.message}
          </p>
          <p style={{ margin: "10px 0 0", fontSize: 13 }}>
            Vui lòng tải lại trang hoặc kiểm tra cấu hình Server (Vercel API).
          </p>
        </div>
      );
    }

    return this.props.children;
  }
}

export default function App() {
  const [nhom, setNhom] = useState("diemdanh");
  const [tabCon, setTabCon] = useState("homnay");
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isTeacher, setIsTeacher] = useState(false);
  const [attendance, setAttendance] = useState({});
  const [loadingAttendance, setLoadingAttendance] = useState(true);
  const [today, setToday] = useState(() => layNgayHomNay());
  const markingAttendance = useRef(new Set());

  const [ngayXem, setNgayXem] = useState("");
  const [attendanceNgay, setAttendanceNgay] = useState({});
  const [loadingLichSu, setLoadingLichSu] = useState(false);
  const [thangThongKe, setThangThongKe] = useState(() => {
    return layNgayHomNay().slice(0, 7);
  });
  const [duLieuThongKe, setDuLieuThongKe] = useState(null);

  const navigate = useNavigate();
  const { showToast } = useUx();
  const user = getUser();
  const {
    students,
    loading: loadingStudents,
    maLop,
    danhSachLop,
    chonLop,
  } = useStudents();

  useEffect(() => {
    return subscribeTeacherState(({ isAdmin: admin, isTeacher: teacher }) => {
      setIsAdmin(admin === true);
      setIsTeacher(teacher === true);
    });
  }, []);

  const loadData = useCallback(async () => {
    setLoadingAttendance(true);
    try {
      const d = layNgayHomNay();
      const monthData = await getAttendanceByMonth(d.slice(0, 7));
      setAttendance(mergeQueuedAttendance(monthData[d], d));
    } catch (err) {
      console.error("Lỗi tải dữ liệu:", err);
      showToast({ type: "error", message: "Lỗi tải dữ liệu từ cloud: " + err.message });
    } finally {
      setLoadingAttendance(false);
    }
  }, [showToast]);

  useEffect(() => {
    async function initApp() {
      if (isAdmin) {
        try {
          const { tuDongChuyenVang } = await import("./storage");
          await tuDongChuyenVang();
        } catch (error) {
          console.error("Lỗi khởi tạo app:", error);
        }
      }

      await loadData();
    }

    initApp();
  }, [isAdmin, loadData]);

  // ============ LOAD DATA ============
  const refresh = useCallback(async () => {
    try {
      const currentDate = layNgayHomNay();
      const monthData = await getAttendanceByMonth(currentDate.slice(0, 7));
      setToday(currentDate);
      setAttendance(mergeQueuedAttendance(monthData[currentDate], currentDate));
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    let syncing = false;
    async function syncQueued() {
      if (!isAdmin || syncing || !navigator.onLine) return;
      syncing = true;
      try {
        if (readOfflineQueue().length === 0) return;
        const remaining = await syncOfflineQueue(async (item) => {
          if (item.action !== "markAttendance") {
            throw new Error(`Tác vụ ngoại tuyến không được hỗ trợ: ${item.action}`);
          }
          await syncQueuedAttendance(item.payload);
        });
        if (remaining === 0) {
          await refresh();
          showToast({ message: "Đã đồng bộ điểm danh ngoại tuyến", type: "success" });
        } else {
          showToast({
            message: `Còn ${remaining} điểm danh chưa đồng bộ. Ứng dụng sẽ thử lại khi có mạng.`,
            type: "warning",
          });
        }
      } catch (error) {
        console.error("Lỗi đồng bộ điểm danh ngoại tuyến:", error);
        showToast({ type: "error", message: "Không thể đồng bộ dữ liệu ngoại tuyến: " + error.message });
      } finally {
        syncing = false;
      }
    }

    window.addEventListener("online", syncQueued);
    if (navigator.onLine) syncQueued();
    return () => window.removeEventListener("online", syncQueued);
  }, [isAdmin, refresh, showToast]);

  // ============ ĐIỂM DANH ============
  const handleMark = useCallback(async (id, buoi, tiet, { sound = true } = {}) => {
    if (!isAdmin) {
      showToast({ type: "error", message: "Chỉ Admin mới được điểm danh trực tiếp." });
      return { ok: false, message: "Không có quyền điểm danh." };
    }
    const date = layNgayHomNay();
    const keyTiet = `tiet${tiet}`;
    const requestKey = `${date}:${id}:${buoi}:${tiet}`;
    const previousRecord = attendance[id]?.[buoi]?.[keyTiet];

    if (previousRecord || markingAttendance.current.has(requestKey)) {
      return {
        ok: false,
        message: `Học sinh này đã điểm danh tiết ${tiet} rồi!`,
      };
    }

    markingAttendance.current.add(requestKey);
    let optimisticRecord = null;

    try {
      if (!navigator.onLine) {
        const alreadyQueued = readOfflineQueue().some((item) =>
          item.action === "markAttendance" &&
          item.payload?.studentId === id &&
          item.payload?.date === date &&
          item.payload?.buoi === buoi &&
          item.payload?.tiet === tiet
        );
        if (alreadyQueued) {
          return { ok: false, message: `Học sinh này đã điểm danh tiết ${tiet} rồi!` };
        }

        const gioVao = layGioPhutHienTai();
        const result = tinhTrangThai(buoi, tiet, gioVao);
        const record = {
          trangThai: result.trangThai,
          gioVao,
          phutTre: result.phutTre,
          diemTru: result.diemTru,
        };
        if (!queueOfflineAction("markAttendance", {
          studentId: id,
          date,
          buoi,
          tiet,
          record,
        })) {
          throw new Error("Không thể lưu điểm danh vào hàng đợi trên thiết bị");
        }
        optimisticRecord = record;
        setAttendance((current) => ({
          ...current,
          [id]: {
            ...current[id],
            [buoi]: { ...current[id]?.[buoi], [keyTiet]: record },
          },
        }));
        showToast({
          message: "Đã lưu tạm điểm danh. Sẽ đồng bộ khi có mạng.",
          type: "warning",
        });
        if (sound) playAttendance();
        return { ok: true, ...record, offline: true };
      }

      const gioVao = layGioPhutHienTai();
      const result = tinhTrangThai(buoi, tiet, gioVao);
      const record = {
        trangThai: result.trangThai,
        gioVao,
        phutTre: result.phutTre,
        diemTru: result.diemTru,
      };

      optimisticRecord = record;
      setAttendance((current) => ({
        ...current,
        [id]: {
          ...current[id],
          [buoi]: { ...current[id]?.[buoi], [keyTiet]: record },
        },
      }));

      const res = await markAttendance(id, buoi, tiet, record, date);
      if (res.ok) {
        showToast({
          message: `Đã điểm danh tiết ${tiet} buổi ${
            buoi === "sang" ? "sáng" : "chiều"
          } lúc ${res.gioVao} — ${res.trangThai}${
            res.phutTre > 0 ? ` (trễ ${res.phutTre} phút)` : ""
          }`,
          type: "success",
        });
        if (sound) playAttendance();
      } else {
        showToast({ message: res.message, type: "warning" });
      }
      return res;
    } catch (err) {
      setAttendance((current) => {
        if (!optimisticRecord ||
            current[id]?.[buoi]?.[keyTiet] !== optimisticRecord) return current;

        const studentAttendance = { ...current[id] };
        const sessionAttendance = { ...studentAttendance[buoi] };
        if (previousRecord) {
          sessionAttendance[keyTiet] = previousRecord;
        } else {
          delete sessionAttendance[keyTiet];
        }
        if (Object.keys(sessionAttendance).length > 0) {
          studentAttendance[buoi] = sessionAttendance;
        } else {
          delete studentAttendance[buoi];
        }
        return { ...current, [id]: studentAttendance };
      });
      showToast({ type: "error", message: "Lỗi: " + err.message });
      if (sound) playError();
      return { ok: false, message: err.message };
    } finally {
      markingAttendance.current.delete(requestKey);
    }
  }, [attendance, isAdmin, showToast]);

  const handleXoa = useCallback(async (id, buoi, tiet) => {
    if (!isAdmin) {
      showToast({ type: "error", message: "Chỉ Admin mới được xóa điểm danh." });
      return;
    }
    const hs = students.find((s) => s.id === id);
    if (!(await confirmToast({
      message: `Xóa điểm danh tiết ${tiet} buổi ${
          buoi === "sang" ? "sáng" : "chiều"
        } của:\n\n${hs?.name} (${hs?.id})?`,
      destructive: true,
    }))) return;
    try {
      const date = layNgayHomNay();
      const previous = attendance[id]?.[buoi]?.[`tiet${tiet}`];
      await xoaDiemDanh(id, buoi, tiet);
      await refresh();
      showToast({
        message: `Đã xóa điểm danh của ${hs?.name}`,
        type: "success",
        duration: 5000,
        action: previous && {
          label: "Hoàn tác",
          onClick: async () => {
            try {
              await restoreAttendanceSession(id, date, buoi, {
                [`tiet${tiet}`]: previous,
              });
              await refresh();
              showToast({ message: "Đã khôi phục điểm danh", type: "success" });
            } catch (error) {
              showToast({ message: "Không thể hoàn tác: " + error.message, type: "error" });
            }
          },
        },
      });
    } catch (err) {
      showToast({ type: "error", message: "Lỗi xóa: " + err.message });
    }
  }, [isAdmin, students, attendance, refresh, showToast]);

  const handleSuaHomNay = useCallback(async (
    id,
    buoi,
    tiet,
    status,
    time,
    minhChung
  ) => {
    if (!isAdmin) {
      showToast({ type: "error", message: "Chỉ Admin mới được sửa điểm danh." });
      throw new Error("Không có quyền sửa điểm danh.");
    }
    try {
      const todayStr = layNgayHomNay();
      await updateAttendance(id, todayStr, buoi, tiet, status, time, minhChung);

      showToast({ message: "Đã sửa điểm danh", type: "success" });
      await refresh();
    } catch (err) {
      showToast({ type: "error", message: "Lỗi sửa: " + err.message });
      throw err;
    }
  }, [isAdmin, refresh, showToast]);

  const handleXoaTatCa = useCallback(async (id) => {
    if (!isAdmin) {
      showToast({ type: "error", message: "Chỉ Admin mới được xóa dữ liệu điểm danh." });
      return;
    }
    const hs = students.find((s) => s.id === id);
    if (!(await confirmToast({
      message: `XÓA TẤT CẢ dữ liệu của:\n\n${hs?.name} (${hs?.id})\n\n` +
          `Bao gồm:\n` +
          `• Điểm danh\n` +
          `• Khuôn mặt đã đăng ký\n\n` +
          `Hành động này KHÔNG THỂ hoàn tác!`,
      destructive: true,
    }))) return;

    try {
      await xoaTatCaCuaHocSinh(id, maLop);
      showToast({ message: `Đã xóa toàn bộ dữ liệu của ${hs?.name}`, type: "success" });
      await refresh();
    } catch (err) {
      showToast({ type: "error", message: "Lỗi xóa: " + err.message });
    }
  }, [isAdmin, students, maLop, refresh, showToast]);

  // ============ LỊCH SỬ ============
  const loadLichSu = useCallback(async () => {
    setLoadingLichSu(true);
    try {
      const ngay = ngayXem || layNgayHomNay();
      if (!ngayXem) setNgayXem(ngay);
      const data = await getAttendanceByDate(ngay);
      setAttendanceNgay(data);
    } catch (err) {
      console.error(err);
      showToast({ type: "error", message: "Lỗi tải lịch sử: " + err.message });
    } finally {
      setLoadingLichSu(false);
    }
  }, [ngayXem, showToast]);

  const doiNgay = useCallback(async (ngay) => {
    setNgayXem(ngay);
    setLoadingLichSu(true);
    try {
      const data = await getAttendanceByDate(ngay);
      setAttendanceNgay(data);
    } catch (error) {
      showToast({ type: "error", message: "Lỗi tải lịch sử: " + error.message });
    } finally {
      setLoadingLichSu(false);
    }
  }, [showToast]);

  const handleSuaDiemDanh = useCallback(async (
    studentId,
    buoi,
    tiet,
    status,
    time,
    minhChung
  ) => {
    if (!isAdmin) {
      showToast({ type: "error", message: "Chỉ Admin mới được sửa điểm danh." });
      throw new Error("Không có quyền sửa điểm danh.");
    }
    try {
      await updateAttendance(
        studentId,
        ngayXem,
        buoi,
        tiet,
        status,
        time,
        minhChung
      );
      showToast({ message: "Đã sửa điểm danh", type: "success" });
      await doiNgay(ngayXem);
    } catch (error) {
      showToast({ type: "error", message: "Lỗi sửa: " + error.message });
      throw error;
    }
  }, [isAdmin, ngayXem, doiNgay, showToast]);

  const handleSubmitAbsenceRequest = useCallback(async (request) => {
    if (!isTeacher || isAdmin) {
      throw new Error("Chỉ Giáo viên mới được gửi đơn xin nghỉ.");
    }
    await adminRequest("/api/teacher/submit-absence-request", {
      method: "POST",
      body: JSON.stringify(request),
    });
    invalidateAttendanceCacheForDate(request.date);
    showToast({
      type: "success",
      message: "Đã gửi đơn xin nghỉ. Các tiết vẫn tính vắng cho đến khi Admin duyệt.",
    });
    if (request.date === layNgayHomNay()) await refresh();
    if (request.date === ngayXem) await doiNgay(request.date);
  }, [isAdmin, isTeacher, ngayXem, refresh, doiNgay, showToast]);

  const handleReviewAbsenceRequest = useCallback(async (requestId, quyetDinh) => {
    if (!isAdmin) {
      showToast({ type: "error", message: "Chỉ Admin mới có quyền duyệt đơn xin nghỉ." });
      return;
    }
    try {
      const result = await adminRequest("/api/admin/review-absence-request", {
        method: "POST",
        body: JSON.stringify({ requestId, quyetDinh }),
      });
      invalidateAttendanceCacheForDate(result.date);
      showToast({
        type: "success",
        message: result.trangThai === "AdminDaDuyet"
          ? "Đã duyệt đơn; các tiết liên quan được tính Có phép."
          : "Đã từ chối đơn; học sinh tiếp tục bị tính vắng.",
      });
      if (result.date === layNgayHomNay()) await refresh();
      if (result.date === ngayXem) await doiNgay(result.date);
    } catch (error) {
      showToast({ type: "error", message: "Không thể xử lý đơn: " + error.message });
    }
  }, [isAdmin, ngayXem, refresh, doiNgay, showToast]);

  const handleXoaNgay = useCallback(async (studentId, buoi) => {
    if (!isAdmin) {
      showToast({ type: "error", message: "Chỉ Admin mới được xóa điểm danh." });
      return;
    }
    const hs = students.find((s) => s.id === studentId);
    if (!(await confirmToast({
      message: `Xóa TẤT CẢ điểm danh ${buoi === "sang" ? "sáng" : "chiều"} ngày ${
          ngayXem
        } của ${hs?.name}?`,
      destructive: true,
    }))) return;
    try {
      const previous = attendanceNgay[studentId]?.[buoi];
      await xoaDiemDanhTheoNgay(studentId, ngayXem, buoi);
      await doiNgay(ngayXem);
      showToast({
        message: `Đã xóa điểm danh của ${hs?.name}`,
        type: "success",
        duration: 5000,
        action: previous && {
          label: "Hoàn tác",
          onClick: async () => {
            try {
              await restoreAttendanceSession(studentId, ngayXem, buoi, previous);
              await doiNgay(ngayXem);
              showToast({ message: "Đã khôi phục điểm danh", type: "success" });
            } catch (error) {
              showToast({ message: "Không thể hoàn tác: " + error.message, type: "error" });
            }
          },
        },
      });
    } catch (error) {
      showToast({ type: "error", message: "Lỗi xóa: " + error.message });
    }
  }, [isAdmin, students, ngayXem, attendanceNgay, doiNgay, showToast]);

  // ============ THỐNG KÊ ============
  const loadThongKe = useCallback(async (thang) => {
    try {
      const thangDung = thang || thangThongKe;
      setThangThongKe(thangDung);
      setDuLieuThongKe(null);
      const data = await tinhThongKeThang(thangDung, students);
      setDuLieuThongKe(data);
    } catch (err) {
      console.error("Lỗi thống kê:", err);
      showToast({ type: "error", message: "Lỗi tải thống kê: " + err.message });
    }
  }, [students, thangThongKe, showToast]);

  // ============ EXCEL ============
  async function exportExcel() {
    const XLSX = await import("xlsx");
    const rows = students.map((s, i) => {
      const a = attendance[s.id] || {};
      const sang = a.sang || {};
      const chieu = a.chieu || {};
      return {
        STT: i + 1,
        "Mã HS": s.id,
        "Họ tên": s.name,
        "Lớp": s.class,
        "Sáng": JSON.stringify(sang),
        "Chiều": JSON.stringify(chieu),
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "DiemDanh");
    XLSX.writeFile(wb, `DiemDanh_${today}.xlsx`);
  }

  // ============ XÓA HẾT ============
  async function xoaDuLieu() {
    if (!(await confirmToast({
      message: "XÓA HẾT dữ liệu điểm danh, khuôn mặt trên CLOUD?\n\nKhông thể hoàn tác!",
      destructive: true,
    })))
      return;
    try {
      const { clearAllAttendance } = await import("./storage");
      const { clearAllFaces } = await import("./faceStorage");
      await clearAllAttendance();
      await clearAllFaces();
      showToast({ message: "Đã xóa hết dữ liệu!", type: "success" });
      window.location.reload();
    } catch (err) {
      showToast({ type: "error", message: "Lỗi xóa: " + err.message });
    }
  }

  async function handleBackupFirebase() {
    try {
      const { db } = await import("./firebase");
      const { collection, getDocs } = await import("firebase/firestore");

      const snapshot = {
        generatedAt: new Date().toISOString(),
        app: "diem-danh-11a3",
        data: {},
      };
      const attendanceDocs = await getDocs(collection(db, "diemdanh"));
      attendanceDocs.forEach((entry) => {
        snapshot.data[`diemdanh/${entry.id}`] = entry.data();
      });

      const lopSnap = await getDocs(collection(db, "lop"));
      for (const entry of lopSnap.docs) {
        snapshot.data[`lop/${entry.id}`] = entry.data();
        for (const subcollection of ["faces", "thoiKhoaBieu"]) {
          const subdocs = await getDocs(
            collection(db, "lop", entry.id, subcollection)
          );
          subdocs.forEach((subdoc) => {
            snapshot.data[
              `lop/${entry.id}/${subcollection}/${subdoc.id}`
            ] = subdoc.data();
          });
        }
      }
      const newsSnap = await getDocs(collection(db, "news"));
      newsSnap.forEach((entry) => {
        snapshot.data[`news/${entry.id}`] = entry.data();
      });

      const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `backup-firebase-${new Date().toISOString().slice(0, 16).replace(":", "").replace(":", "")}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast({ message: "Đã xuất backup Firestore", type: "success" });
    } catch (error) {
      console.error("Backup lỗi:", error);
      showToast({ type: "error", message: "Backup thất bại: " + error.message });
    }
  }

  async function handleRestoreFirebase(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    const confirmed = await confirmToast({
      message: "Tải dữ liệu Firestore từ file backup lên máy chủ? Hành động này sẽ ghi đè dữ liệu hiện tại.",
      destructive: true,
      confirmText: "Khôi phục",
    });
    if (!confirmed) {
      event.target.value = "";
      return;
    }

    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      const { db } = await import("./firebase");
      const { doc, setDoc } = await import("firebase/firestore");

      const documentData = payload.data || {};
      for (const [path, value] of Object.entries(documentData)) {
        await setDoc(doc(db, ...path.split("/")), value);
      }

      const legacyDocs = ["all", "faces", "thiDua", "thoiKhoaBieu", "ngayNghi"];
      for (const key of legacyDocs) {
        const value = payload[`diemdanh_${key}`];
        if (value !== undefined && value !== null) {
          await setDoc(doc(db, "diemdanh", key), value);
        }
      }
      const lopData = payload.lop || {};
      for (const [lopKey, value] of Object.entries(lopData)) {
        await setDoc(doc(db, "lop", lopKey), value);
      }

      showToast({ message: "Đã phục hồi dữ liệu Firestore", type: "success" });
      window.location.reload();
    } catch (error) {
      console.error("Restore lỗi:", error);
      showToast({ type: "error", message: "Restore thất bại: " + error.message });
    } finally {
      event.target.value = "";
    }
  }

  async function handleLogout() {
    if (await confirmToast({ message: "Bạn có chắc muốn đăng xuất?" })) {
      try {
        await logout();
        navigate("/");
      } catch (error) {
        showToast({ type: "error", message: `Không thể đăng xuất: ${error.message}` });
      }
    }
  }

  const total = students.length;

  function chonMenuFeature(id) {
    setNhom(id);
    if (id === "news") setTabCon("news");
    setIsMenuOpen(false);
  }

  function chonThoiKhoaBieu() {
    setNhom("hocsinh");
    setTabCon("tkb");
  }

  if (loadingStudents) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="container skeleton-dashboard" role="status" aria-label="Đang tải lớp học">
          <SkeletonTable rows={8} cols={5} ariaHidden />
          <SkeletonCard ariaHidden />
        </div>
      </MotionConfig>
    );
  }

  // ✅ Nếu chưa có lớp HOẶC lớp rỗng → hiện thông báo
  if (!maLop || students.length === 0) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="container">
        <div className="header-row">
          <h1>📋 Chưa có danh sách học sinh</h1>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button
              onClick={() => navigate("/khach")}
              style={{ background: "#10b981" }}
            >
              👀 Trang khách
            </button>
            <button onClick={handleLogout} style={{ background: "#64748b" }}>
              🚪 Đăng xuất ({user})
            </button>
          </div>
        </div>

        <div
          style={{
            textAlign: "center",
            padding: "60px 24px",
            background: "#f8fafc",
            borderRadius: 16,
            border: "2px dashed #cbd5e1",
            margin: "30px 0",
          }}
        >
          <div style={{ fontSize: 64, marginBottom: 16 }}>📋</div>
          <h2
            style={{
              fontSize: 22,
              color: "#1e40af",
              margin: "0 0 12px",
              fontWeight: 700,
            }}
          >
            Chưa có danh sách lớp
          </h2>
          <p
            style={{
              color: "#64748b",
              fontSize: 15,
              marginBottom: 24,
              maxWidth: 480,
              marginLeft: "auto",
              marginRight: "auto",
              lineHeight: 1.6,
            }}
          >
            Để bắt đầu sử dụng, bạn cần <b>tạo lớp</b> và <b>nhập danh sách
            học sinh</b> từ file Excel.
          </p>
          <button
            onClick={() => {
              setNhom("hocsinh");
              setTabCon("quanly");
            }}
            style={{
              background: "linear-gradient(135deg, #2563eb, #7c3aed)",
              fontSize: 16,
              padding: "14px 28px",
              fontWeight: 700,
            }}
          >
            ➕ Tạo lớp & nhập danh sách
          </button>
        </div>

        {/* Điều hướng vẫn có sẵn khi chưa chọn được lớp */}
        <div className="nhom-tabs">
          <button
            className={nhom === "diemdanh" ? "active" : ""}
            onClick={() => {
              setNhom("diemdanh");
              setTabCon("homnay");
            }}
          >
            📋 Điểm danh
          </button>
          <button
            className={nhom === "hocsinh" ? "active" : ""}
            onClick={() => {
              setNhom("hocsinh");
              setTabCon("quanly");
            }}
          >
            👥 Học sinh
          </button>
          <button
            className={nhom === "thidua" ? "active" : ""}
            onClick={() => setNhom("thidua")}
          >
            🎯 Thi đua
          </button>
          <button
            className={
              nhom === "hocsinh" && tabCon === "tkb" ? "active" : ""
            }
            onClick={chonThoiKhoaBieu}
          >
            📅 Thời khóa biểu
          </button>
          {(isAdmin || isTeacher) && (
            <button
              className={nhom === "baocaotoantruong" ? "active" : ""}
              onClick={() => setNhom("baocaotoantruong")}
            >
              📊 Báo cáo toàn trường
            </button>
          )}
          {isAdmin && (
            <button
              className={nhom === "camera-toan-truong" ? "active" : ""}
              onClick={() => setNhom("camera-toan-truong")}
            >
              🤖 Camera AI Toàn trường
            </button>
          )}
          <MenuTinhNang
            isOpen={isMenuOpen}
            setIsOpen={setIsMenuOpen}
            active={nhom === "news" || nhom === "caidat"}
            onSelect={chonMenuFeature}
          />
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {nhom === "hocsinh" && (
            <motion.div
              key="hocsinh"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.22 }}
            >
              <div className="tabcon">
                <button
                  className={tabCon === "dangky" ? "active" : ""}
                  onClick={() => setTabCon("dangky")}
                >
                  🧑 Đăng ký mặt
                </button>
                <button
                  className={tabCon === "quanly" ? "active" : ""}
                  onClick={() => setTabCon("quanly")}
                >
                  📋 Quản lý lớp
                </button>
              </div>
              <AnimatePresence mode="wait" initial={false}>
                {tabCon === "quanly" && (
                  <motion.div
                    key="quanly"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <Suspense fallback={<SkeletonTable rows={8} cols={5} />}>
                      <QuanLyLop isAdmin={isAdmin} />
                    </Suspense>
                  </motion.div>
                )}
                {tabCon === "tkb" && (
                  <Suspense fallback={<SkeletonLoading />}>
                    <TabThoiKhoaBieu maLop={maLop} />
                  </Suspense>
                )}
              </AnimatePresence>
            </motion.div>
          )}
          {nhom === "news" && (
            <motion.div
              key="news"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.22 }}
            >
              <div className="tabcon">
                <button
                  className={tabCon === "news" ? "active" : ""}
                  onClick={() => setTabCon("news")}
                >
                  📰 Bản tin
                </button>
                <button
                  className={tabCon === "lich" ? "active" : ""}
                  onClick={() => setTabCon("lich")}
                >
                  📅 Lịch trọng đại
                </button>
              </div>
              <AnimatePresence mode="wait" initial={false}>
                {tabCon === "news" && (
                  <motion.div
                    key="news-content"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.18 }}
                  >
                    <Suspense fallback={<SkeletonLoading />}>
                      <News laGiaoVien={true} tenNguoiDung={user} />
                    </Suspense>
                  </motion.div>
                )}
                {tabCon === "lich" && (
                  <motion.div
                    key="lich-content"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.18 }}
                  >
                    <Suspense
                      fallback={
                        <div className="skeleton-card-grid" role="status" aria-label="Đang tải lịch">
                          <SkeletonCard ariaHidden />
                          <SkeletonCard ariaHidden />
                        </div>
                      }
                    >
                      <TabLichTrongDai />
                    </Suspense>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}
          {nhom === "thidua" && (
            <motion.div
              key="thidua"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.22 }}
            >
              <Suspense
                fallback={
                  <div className="skeleton-card-grid" role="status" aria-label="Đang tải thi đua">
                    <SkeletonCard ariaHidden />
                    <SkeletonCard ariaHidden />
                    <SkeletonCard ariaHidden />
                  </div>
                }
              >
                <TabThiDua isAdmin={isAdmin} />
              </Suspense>
            </motion.div>
          )}
          {nhom === "baocaotoantruong" && (isAdmin || isTeacher) && (
            <motion.div
              key="baocaotoantruong"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.22 }}
            >
              <Suspense fallback={<SkeletonTable rows={6} cols={5} />}>
                <TabBaoCaoToanTruong />
              </Suspense>
            </motion.div>
          )}
          {nhom === "camera-toan-truong" && isAdmin && (
            <motion.div
              key="camera-toan-truong"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.22 }}
            >
              <Suspense fallback={<SkeletonLoading />}>
                <TabCameraToanTruong />
              </Suspense>
            </motion.div>
          )}
          {nhom === "caidat" && (
            <motion.div
              key="caidat"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.22 }}
              className="caidat-box"
            >
              <h3>⚙️ Cài đặt & Báo cáo</h3>
              {!isAdmin && (
                <p role="status">
                  Quản lý tài khoản chỉ dành cho tài khoản đã được cấp quyền
                  quản trị (admin).
                </p>
              )}
              {isAdmin && (
                <ErrorBoundary>
                  <Suspense fallback={<SkeletonLoading />}>
                    <TabQuanLyTaiKhoan />
                  </Suspense>
                </ErrorBoundary>
              )}
              {isAdmin && (
                <Suspense fallback={<SkeletonLoading />}>
                  <QuanLyThongBao />
                </Suspense>
              )}
              <SoundSettings />
              <PasswordSettings />
              <div className="caidat-grid">
                <button onClick={handleLogout} className="caidat-btn">
                  🚪 Đăng xuất
                </button>
              </div>
              <div className="caidat-info">
                <p>
                  <b>Tài khoản:</b> {user}
                </p>
                <p>
                  <b>Trạng thái:</b> Chưa có lớp
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        </div>
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="container">
      <div className="header-row">
        <h1>📋 Điểm danh lớp {danhSachLop[maLop]?.tenHienThi || maLop}</h1>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {Object.keys(danhSachLop).length > 0 && (
            <select
              value={maLop}
              onChange={(e) => chonLop(e.target.value)}
              style={{
                padding: "8px 14px",
                fontSize: 15,
                fontWeight: 700,
                borderRadius: 10,
                border: "2px solid #667eea",
                background: "white",
                color: "#1f2937",
                cursor: "pointer",
              }}
            >
              {Object.keys(danhSachLop).map((k) => (
                <option key={k} value={k}>
                  {danhSachLop[k].tenHienThi || `Lớp ${k}`} ({danhSachLop[k].soHS} HS)
                </option>
              ))}
            </select>
          )}
          <button
            onClick={() => navigate("/khach")}
            style={{ background: "#10b981" }}
          >
            👀 Trang khách
          </button>
          <button onClick={handleLogout} style={{ background: "#64748b" }}>
            🚪 Đăng xuất ({user})
          </button>
        </div>
      </div>

      {/* 5 NHÓM CHÍNH */}
      <div className="nhom-tabs">
        <button
          className={nhom === "diemdanh" ? "active" : ""}
          onClick={() => {
            setNhom("diemdanh");
            setTabCon("homnay");
          }}
        >
          📋 Điểm danh
        </button>
        <button
          className={nhom === "hocsinh" ? "active" : ""}
          onClick={() => {
            setNhom("hocsinh");
            setTabCon("dangky");
          }}
        >
          👥 Học sinh
        </button>
        <button
          className={nhom === "thidua" ? "active" : ""}
          onClick={() => setNhom("thidua")}
        >
          🎯 Thi đua
        </button>
        <button
          className={
            nhom === "hocsinh" && tabCon === "tkb" ? "active" : ""
          }
          onClick={chonThoiKhoaBieu}
        >
          📅 Thời khóa biểu
        </button>
        {(isAdmin || isTeacher) && (
          <button
            className={nhom === "baocaotoantruong" ? "active" : ""}
            onClick={() => setNhom("baocaotoantruong")}
          >
            📊 Báo cáo toàn trường
          </button>
        )}
        {isAdmin && (
          <button
            className={nhom === "camera-toan-truong" ? "active" : ""}
            onClick={() => setNhom("camera-toan-truong")}
          >
            🤖 Camera AI Toàn trường
          </button>
        )}
        <MenuTinhNang
          isOpen={isMenuOpen}
          setIsOpen={setIsMenuOpen}
          active={nhom === "news" || nhom === "caidat"}
          onSelect={chonMenuFeature}
        />
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {nhom === "diemdanh" && (
          <motion.div
            key="diemdanh"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.22 }}
          >
            <div className="tabcon">
              <button
                className={tabCon === "homnay" ? "active" : ""}
                onClick={() => setTabCon("homnay")}
              >
                📋 Hôm nay
              </button>
              {isAdmin && (
                <button
                  className={tabCon === "camera" ? "active" : ""}
                  onClick={() => setTabCon("camera")}
                >
                  🎥 Camera AI
                </button>
              )}
              <button
                className={tabCon === "lichsu" ? "active" : ""}
                onClick={() => {
                  setTabCon("lichsu");
                  loadLichSu();
                }}
              >
                📅 Lịch sử
              </button>
              <button
                className={tabCon === "thongke" ? "active" : ""}
                onClick={() => {
                  setTabCon("thongke");
                  loadThongKe();
                }}
              >
                📊 Thống kê
              </button>
            </div>
            <AnimatePresence mode="wait" initial={false}>
              {tabCon === "homnay" && (
                <motion.div
                  key="homnay"
                  initial={{ opacity: 0, y: 20, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -20, scale: 0.98 }}
                  transition={{ type: "spring", stiffness: 300, damping: 30 }}
                >
                  <Suspense fallback={<SkeletonTable rows={8} cols={5} />}>
                    <TabDiemDanh
                      students={students}
                      attendance={attendance}
                      today={today}
                      maLop={maLop}
                      onMark={handleMark}
                      onXoa={handleXoa}
                      onXoaTatCa={handleXoaTatCa}
                      onSua={handleSuaHomNay}
                      onReview={handleReviewAbsenceRequest}
                      onGuiDon={handleSubmitAbsenceRequest}
                      isAdmin={isAdmin}
                      isTeacher={isTeacher}
                      loading={loadingAttendance}
                    />
                  </Suspense>
                </motion.div>
              )}
              {tabCon === "camera" && isAdmin && (
                <motion.div
                  key="camera"
                  initial={{ opacity: 0, y: 20, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -20, scale: 0.98 }}
                  transition={{ type: "spring", stiffness: 300, damping: 30 }}
                >
                  <Suspense fallback={<SkeletonLoading />}>
                    <TabCameraAI
                      students={students}
                      maLop={maLop}
                      isAdmin={isAdmin}
                      onMark={handleMark}
                    />
                  </Suspense>
                </motion.div>
              )}
              {tabCon === "lichsu" && (
                <motion.div
                  key="lichsu"
                  initial={{ opacity: 0, y: 20, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -20, scale: 0.98 }}
                  transition={{ type: "spring", stiffness: 300, damping: 30 }}
                >
                  <Suspense fallback={<SkeletonLoading />}>
                    <TabLichSu
                      students={students}
                      ngayXem={ngayXem}
                      attendanceNgay={attendanceNgay}
                      loading={loadingLichSu}
                      onDoiNgay={doiNgay}
                      onSua={handleSuaDiemDanh}
                      onReview={handleReviewAbsenceRequest}
                      onXoa={handleXoaNgay}
                      isAdmin={isAdmin}
                    />
                  </Suspense>
                </motion.div>
              )}
              {tabCon === "thongke" && (
                <motion.div
                  key="thongke"
                  initial={{ opacity: 0, y: 20, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -20, scale: 0.98 }}
                  transition={{ type: "spring", stiffness: 300, damping: 30 }}
                >
                  <Suspense
                    fallback={
                      <div className="skeleton-dashboard" role="status" aria-label="Đang tải thống kê">
                        <SkeletonChart />
                        <div className="skeleton-card-grid">
                          <SkeletonCard ariaHidden />
                          <SkeletonCard ariaHidden />
                        </div>
                      </div>
                    }
                  >
                    <TabThongKe
                      thangThongKe={thangThongKe}
                      duLieuThongKe={duLieuThongKe}
                      onDoiThang={loadThongKe}
                    />
                  </Suspense>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}

        {nhom === "hocsinh" && (
          <motion.div
            key="hocsinh"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.22 }}
          >
            <div className="tabcon">
              <button
                className={tabCon === "dangky" ? "active" : ""}
                onClick={() => setTabCon("dangky")}
              >
                🧑 Đăng ký mặt
              </button>
              <button
                className={tabCon === "quanly" ? "active" : ""}
                onClick={() => setTabCon("quanly")}
              >
                📋 Quản lý lớp
              </button>
            </div>
            <AnimatePresence mode="wait" initial={false}>
              {tabCon === "dangky" && (
                <motion.div
                  key="dangky"
                  initial={{ opacity: 0, y: 20, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -20, scale: 0.98 }}
                  transition={{ type: "spring", stiffness: 300, damping: 30 }}
                >
                  <Suspense fallback={<SkeletonLoading />}>
                    <TabDangKyMat students={students} maLop={maLop} />
                  </Suspense>
                </motion.div>
              )}
              {tabCon === "quanly" && (
                <motion.div
                  key="quanly"
                  initial={{ opacity: 0, y: 20, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -20, scale: 0.98 }}
                  transition={{ type: "spring", stiffness: 300, damping: 30 }}
                >
                  <Suspense fallback={<SkeletonLoading />}>
                    <QuanLyLop isAdmin={isAdmin} />
                  </Suspense>
                </motion.div>
              )}
              {tabCon === "tkb" && (
                <motion.div
                  key="tkb"
                  initial={{ opacity: 0, y: 20, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -20, scale: 0.98 }}
                  transition={{ type: "spring", stiffness: 300, damping: 30 }}
                >
                  <Suspense fallback={<SkeletonLoading />}>
                    <TabThoiKhoaBieu maLop={maLop} />
                  </Suspense>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}

        {nhom === "news" && (
          <motion.div
            key="news"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.22 }}
          >
            <div className="tabcon">
              <button
                className={tabCon === "news" ? "active" : ""}
                onClick={() => setTabCon("news")}
              >
                📰 Bản tin
              </button>
              <button
                className={tabCon === "lich" ? "active" : ""}
                onClick={() => setTabCon("lich")}
              >
                📅 Lịch trọng đại
              </button>
            </div>
            <AnimatePresence mode="wait" initial={false}>
              {tabCon === "news" && (
                <motion.div
                  key="news-content"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                >
                  <Suspense fallback={<SkeletonLoading />}>
                    <News laGiaoVien={true} tenNguoiDung={user} />
                  </Suspense>
                </motion.div>
              )}
              {tabCon === "lich" && (
                <motion.div
                  key="lich-content"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                >
                  <Suspense
                    fallback={
                      <div className="skeleton-card-grid" role="status" aria-label="Đang tải lịch">
                        <SkeletonCard ariaHidden />
                        <SkeletonCard ariaHidden />
                      </div>
                    }
                  >
                    <TabLichTrongDai />
                  </Suspense>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
        {nhom === "thidua" && (
          <motion.div
            key="thidua"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.22 }}
          >
            <Suspense
              fallback={
                <div className="skeleton-card-grid" role="status" aria-label="Đang tải thi đua">
                  <SkeletonCard ariaHidden />
                  <SkeletonCard ariaHidden />
                  <SkeletonCard ariaHidden />
                </div>
              }
            >
              <TabThiDua isAdmin={isAdmin} />
            </Suspense>
          </motion.div>
        )}
        {nhom === "baocaotoantruong" && (isAdmin || isTeacher) && (
          <motion.div
            key="baocaotoantruong"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.22 }}
          >
            <Suspense fallback={<SkeletonTable rows={6} cols={5} />}>
              <TabBaoCaoToanTruong />
            </Suspense>
          </motion.div>
        )}
        {nhom === "camera-toan-truong" && isAdmin && (
          <motion.div
            key="camera-toan-truong"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.22 }}
          >
            <Suspense fallback={<SkeletonLoading />}>
              <TabCameraToanTruong />
            </Suspense>
          </motion.div>
        )}
        {nhom === "caidat" && (
          <motion.div
            key="caidat"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.22 }}
            className="caidat-box"
          >
            <h3>⚙️ Cài đặt & Báo cáo</h3>
            {!isAdmin && (
              <p role="status">
                Quản lý tài khoản chỉ dành cho tài khoản đã được cấp quyền
                quản trị (admin).
              </p>
            )}
            {isAdmin && (
              <ErrorBoundary>
                <Suspense fallback={<SkeletonLoading />}>
                  <TabQuanLyTaiKhoan />
                </Suspense>
              </ErrorBoundary>
            )}
            {isAdmin && (
              <Suspense fallback={<SkeletonLoading />}>
                <QuanLyThongBao />
              </Suspense>
            )}
            <SoundSettings />
            <PasswordSettings />
            <div className="caidat-grid">
              <button onClick={handleBackupFirebase} className="caidat-btn">
                💾 Backup
              </button>
              <label
                className="caidat-btn"
                style={{ cursor: "pointer", textAlign: "center" }}
              >
                📥 Restore
                <input
                  type="file"
                  accept="application/json"
                  onChange={handleRestoreFirebase}
                  style={{ display: "none" }}
                />
              </label>
              <button onClick={exportExcel} className="caidat-btn">
                📊 Xuất Excel hôm nay
              </button>
              <button onClick={xoaDuLieu} className="caidat-btn danger">
                🗑️ Xóa toàn bộ dữ liệu
              </button>
              <button onClick={handleLogout} className="caidat-btn">
                🚪 Đăng xuất
              </button>
            </div>
            <div className="caidat-info">
              <p>
                <b>Tài khoản:</b> {user}
              </p>
              <p>
                <b>Tổng học sinh:</b> {total}
              </p>
              <p>
                <b>Ngày hiện tại:</b> {today}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
