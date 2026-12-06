import { lazy, Suspense, useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { useStudents } from "./StudentsContext";
import { getAttendanceByMonth } from "./storage";
import { layNgayHomNay } from "./thoiKhoaBieu";
import News from "./News";
import { SkeletonLoading } from "./UxComponents";
import SkeletonCard from "./components/skeleton/SkeletonCard";
import SkeletonTable from "./components/skeleton/SkeletonTable";
import ImageLightbox from "./components/ImageLightbox";
import {
  laChoDuyet,
  laCoPhepDuocDuyet,
  laGiaoVienDaDuyet,
} from "./utils/attendanceApproval";
import "./App.css";

const TabThiDua = lazy(() => import("./TabThiDua"));

export default function Khach() {
  const { students, loading: loadingStudents, maLop, danhSachLop, chonLop } = useStudents();
  const [tab, setTab] = useState("bang");
  const [attendance, setAttendance] = useState({});
  const [loadingAttendance, setLoadingAttendance] = useState(true);
  const [today, setToday] = useState(() => layNgayHomNay());
  const [buoiDangChon, setBuoiDangChon] = useState("sang");

  const loadData = useCallback(async () => {
    setLoadingAttendance(true);
    try {
      const d = layNgayHomNay();
      setToday(d);
      const data = await getAttendanceByMonth(d.slice(0, 7));
      setAttendance(data[d] || {});
    } catch (err) {
      console.error("Lỗi tải dữ liệu:", err);
    } finally {
      setLoadingAttendance(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Load data asynchronously from Firestore.
    loadData();
  }, [loadData, maLop]);

  const chuaCoLop = !maLop || students.length === 0;

  if (loadingStudents) {
    return (
      <div className="container skeleton-dashboard" role="status" aria-label="Đang tải trang khách">
        <SkeletonTable rows={8} cols={4} ariaHidden />
        <SkeletonCard ariaHidden />
      </div>
    );
  }

  return (
    <div className="container">
      <div className="header-row">
        <h1>
          📋{" "}
          {chuaCoLop
            ? "Chưa có danh sách học sinh"
            : `Điểm danh lớp ${danhSachLop[maLop]?.tenHienThi || maLop}`}
        </h1>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {!chuaCoLop && Object.keys(danhSachLop).length > 0 && (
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
          <Link to="/login">
            <button style={{ background: "#64748b" }}>🔐 Giáo viên</button>
          </Link>
        </div>
      </div>

      {/* ✅ MÀN HÌNH CHƯA CÓ DS */}
      {chuaCoLop ? (
        <>
          <div
            style={{
              textAlign: "center",
              padding: "60px 24px",
              background: "#f8fafc",
              borderRadius: 16,
              border: "2px dashed #cbd5e1",
              margin: "20px 0",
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
              Chưa có danh sách học sinh
            </h2>
            <p
              style={{
                color: "#64748b",
                fontSize: 15,
                marginBottom: 0,
                maxWidth: 480,
                marginLeft: "auto",
                marginRight: "auto",
                lineHeight: 1.6,
              }}
            >
              Giáo viên chưa nhập danh sách lớp. Vui lòng liên hệ giáo viên chủ
              nhiệm để được cập nhật.
            </p>
          </div>

          {/* Vẫn xem được bản tin */}
          <div className="tabs">
            <button
              className={tab === "thidua" ? "active" : ""}
              onClick={() => setTab("thidua")}
            >
              🎯 Thi đua
            </button>
            <button
              className={tab === "news" ? "active" : ""}
              onClick={() => setTab("news")}
            >
              📰 Bản tin lớp
            </button>
          </div>

          {tab === "thidua" && (
            <Suspense
              fallback={
                <div className="skeleton-card-grid" role="status" aria-label="Đang tải thi đua">
                  <SkeletonCard ariaHidden />
                  <SkeletonCard ariaHidden />
                  <SkeletonCard ariaHidden />
                </div>
              }
            >
              <TabThiDua />
            </Suspense>
          )}
          {tab === "news" && <News laGiaoVien={false} tenNguoiDung="" />}
        </>
      ) : (
        <>
          {/* ✅ CÓ DS → hiện đầy đủ */}
          <p style={{ background: "#dbeafe", padding: 12, borderRadius: 8 }}>
            👋 Trang này để <b>xem bảng điểm danh</b> và <b>bản tin lớp</b>. Học
            sinh có thể đăng tin — tin sẽ chờ giáo viên duyệt.
          </p>

          <div className="tabs">
            <button
              className={tab === "bang" ? "active" : ""}
              onClick={() => setTab("bang")}
            >
              📋 Xem điểm danh
            </button>
            <button
              className={tab === "thidua" ? "active" : ""}
              onClick={() => setTab("thidua")}
            >
              🎯 Thi đua
            </button>
            <button
              className={tab === "news" ? "active" : ""}
              onClick={() => setTab("news")}
            >
              📰 Bản tin lớp
            </button>
          </div>

          {tab === "bang" && (
            <>
              <div className="chon-buoi">
                <span>Chọn buổi:</span>
                <button
                  className={buoiDangChon === "sang" ? "active" : ""}
                  onClick={() => setBuoiDangChon("sang")}
                >
                  🌅 Sáng (7h00 — trễ sau 7h45)
                </button>
                <button
                  className={buoiDangChon === "chieu" ? "active" : ""}
                  onClick={() => setBuoiDangChon("chieu")}
                >
                  🌆 Chiều (13h30 — trễ sau 14h15)
                </button>
              </div>

              <TabBangKhach
                students={students}
                attendance={attendance}
                today={today}
                buoi={buoiDangChon}
                loading={loadingAttendance}
              />
            </>
          )}

          {tab === "thidua" && (
            <Suspense fallback={<SkeletonLoading />}>
              <TabThiDua />
            </Suspense>
          )}
          {tab === "news" && <News laGiaoVien={false} tenNguoiDung="" />}
        </>
      )}
    </div>
  );
}

/* ---------- BẢNG ĐIỂM DANH CHO KHÁCH ---------- */
function TabBangKhach({ students, attendance, today, buoi, loading }) {
  const [xemAnh, setXemAnh] = useState(null);

  if (loading) {
    return (
      <div className="skeleton-dashboard" role="status" aria-label="Đang tải điểm danh">
        <SkeletonCard ariaHidden />
        <SkeletonTable rows={8} cols={4} ariaHidden />
      </div>
    );
  }

  const dem = { "Đúng giờ": 0, "Đi trễ": 0, "Có phép": 0, "Vắng": 0 };
  students.forEach((s) => {
    const a = getAttendanceForSession(attendance[s.id], buoi);
    if (!a || laChoDuyet(a)) {
      dem["Vắng"]++;
    } else if (laCoPhepDuocDuyet(a)) {
      dem["Có phép"]++;
    } else {
      const status = a.trangThai || a.status;
      if (Object.prototype.hasOwnProperty.call(dem, status)) dem[status]++;
    }
  });

  const tenBuoi = buoi === "sang" ? "Sáng" : "Chiều";
  const gioChuan = buoi === "sang" ? "7h00" : "13h30";
  const hanTre = buoi === "sang" ? "7h45" : "14h15";

  return (
    <>
      <p>
        Ngày: {today} — Buổi <b>{tenBuoi}</b> — Giờ vào lớp: <b>{gioChuan}</b>{" "}
        (quá {hanTre} tính vắng)
      </p>

      <div className="thong-ke">
        <div className="card dunggio">
          ✅ Đúng giờ <b>{dem["Đúng giờ"]}</b>
        </div>
        <div className="card tre">
          🟡 Đi trễ <b>{dem["Đi trễ"]}</b>
        </div>
        {dem["Có phép"] > 0 && (
          <div
            className="card"
            style={{
              background: "linear-gradient(135deg, #dbeafe, #bfdbfe)",
              color: "#1e40af",
              borderBottom: "4px solid #3b82f6",
            }}
          >
            📝 Có phép <b>{dem["Có phép"]}</b>
          </div>
        )}
        <div className="card vang">
          ❌ Vắng <b>{dem["Vắng"]}</b>
        </div>
      </div>

      <div className="table-responsive attendance-table-wrap" role="region" aria-label="Bảng điểm danh" tabIndex={0}>
        <table className="attendance-table attendance-table--guest">
          <thead>
            <tr>
              <th>STT</th>
              <th>Họ tên</th>
              <th>Trạng thái ({tenBuoi})</th>
              <th>Giờ vào</th>
            </tr>
          </thead>
          <tbody>
            {students.map((s, i) => {
              const a = getAttendanceForSession(attendance[s.id], buoi);
              const statusValue = a?.trangThai || a?.status;
              const dangChoDuyet = laChoDuyet(a);
              let status = "❌ Vắng";
              let cls = "vang";
              if (a?.donXinNghiStatus === "ChoDuyet") {
                status = "⏳ Chờ Admin duyệt";
                cls = "tre";
              } else if (laGiaoVienDaDuyet(a)) {
                status = "⏳ Chờ Admin duyệt";
                cls = "tre";
              } else if (dangChoDuyet) {
                status = "⏳ Chờ duyệt";
                cls = "tre";
              } else if (a) {
                if (statusValue === "Đúng giờ") {
                  status = "✅ Đúng giờ";
                  cls = "dunggio";
                } else if (statusValue === "Đi trễ") {
                  status = "🟡 Đi trễ";
                  cls = "tre";
                } else if (laCoPhepDuocDuyet(a)) {
                  status = "📝 Có phép";
                  cls = "dunggio";
                } else if (statusValue === "Vắng") {
                  status = "❌ Vắng";
                  cls = "vang";
                }
              }
              return (
                <tr key={s.id} className={cls}>
                  <td>{i + 1}</td>
                  <td>{s.name}</td>
                  <td>
                    {status}
                    {a?.minhChung &&
                      (dangChoDuyet || laCoPhepDuocDuyet(a)) && (
                      <button
                        type="button"
                        onClick={() => setXemAnh(a.minhChung)}
                        title="Xem ảnh minh chứng"
                        aria-label={`Xem ảnh minh chứng của ${s.name}`}
                        style={{
                          background: "transparent",
                          color: "inherit",
                          padding: "2px 6px",
                          marginLeft: 4,
                        }}
                      >
                        📎
                      </button>
                    )}
                  </td>
                  <td>{a ? a.gioVao || a.time || "—" : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {xemAnh && (
        <ImageLightbox
          src={xemAnh}
          alt="Ảnh minh chứng vắng có phép"
          onClose={() => setXemAnh(null)}
        />
      )}
    </>
  );
}

function getAttendanceForSession(studentAttendance, buoi) {
  const hsData = studentAttendance || {};
  const buoiData = hsData[buoi] || {};
  if (buoiData.trangThai || buoiData.status) return buoiData;

  return (
    buoiData.tiet1 ||
    buoiData.tiet2 ||
    buoiData.tiet3 ||
    buoiData.tiet4 ||
    buoiData.tiet5 ||
    null
  );
}
