import { useState, useEffect } from "react";
import ModalPortal from "./ModalPortal";
import { EmptyState } from "./UxComponents";
import { confirmToast } from "./utils/toast";
import { tinhDiemTruTuDong } from "./tinhDiemTuDong";
import {
  getNgayNghi,
  themNgayNghi,
  xoaNgayNghi,
} from "./ngayNghiStorage";
import { xuatExcelTuan, xuatExcelThang } from "./xuatExcelThiDua";
import { useStudents } from "./StudentsContext";
import SkeletonCard from "./components/skeleton/SkeletonCard";
import {
  DANH_SACH_VI_PHAM,
  DANH_SACH_KHEN_THUONG,
  layTuanISO,
  tenTuan,
  khoangNgayTuan,
  xepLoai,
  DIEM_BAN_DAU,
  DIEM_TRU_CO_PHEP,
  DIEM_TRU_DI_TRE,
  DIEM_TRU_VANG_KHONG_PHEP,
} from "./diemThiDua";
import {
  getThiDuaTuan,
  themChoLop,
  themChoCaNhan,
  xoaCuaLop,
  xoaCuaCaNhan,
} from "./thiDuaStorage";
import "./App.css";

export default function TabThiDua({ isAdmin = false }) {
  const { students, maLop } = useStudents();
  const [tuan, setTuan] = useState(layTuanISO(new Date()));
  const [tab, setTab] = useState("lop");
  const [duLieu, setDuLieu] = useState(null);
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [diemTuDong, setDiemTuDong] = useState({ diemTru: 0, chiTiet: {} });
  const [ngayNghi, setNgayNghi] = useState({});
  const [modalNgayNghi, setModalNgayNghi] = useState(false);
  const [ngayNghiMoi, setNgayNghiMoi] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [buoiNghiMoi, setBuoiNghiMoi] = useState("ca");

  const [selectedState, setSelected] = useState(students[0]?.id || "");
  const selected = students.some((s) => s.id === selectedState)
    ? selectedState
    : students[0]?.id || "";
  const [modal, setModal] = useState(null);
  const [chonMa, setChonMa] = useState("");
  const [ghiChu, setGhiChu] = useState("");

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tuan, maLop]);

  async function loadData() {
    if (!maLop) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const data = await getThiDuaTuan(maLop, tuan);
      setDuLieu(data);

      const tuDong = await tinhDiemTruTuDong(tuan, students, maLop);
      setDiemTuDong(tuDong);

      const nghi = await getNgayNghi(maLop);
      setNgayNghi(nghi);
    } catch (err) {
      console.error(err);
      setMsg("Lỗi: " + err.message);
    } finally {
      setLoading(false);
    }
  }

  function chuyenTuan(delta) {
    const parts = tuan.split("-T");
    if (parts.length !== 2) return;
    let tuanSo = parseInt(parts[1]);
    const nam = parseInt(parts[0]);
    tuanSo += delta;
    if (tuanSo < 1) tuanSo = 1;
    setTuan(`${nam}-T${String(tuanSo).padStart(2, "0")}`);
  }

  function veTuanHienTai() {
    setTuan(layTuanISO(new Date()));
  }

  async function handleThem() {
    if (!isAdmin) return;
    if (!chonMa) {
      setMsg("❌ Chưa chọn loại");
      return;
    }

    let item;
    if (modal.loai === "viPham") {
      const vp = DANH_SACH_VI_PHAM.find((v) => v.ma === chonMa);
      item = {
        ma: vp.ma,
        ten: vp.ten,
        diem: vp.diem,
        ngay: new Date().toISOString().slice(0, 10),
        ghiChu,
      };
    } else {
      const kt = DANH_SACH_KHEN_THUONG.find((k) => k.ma === chonMa);
      item = {
        ma: kt.ma,
        ten: kt.ten,
        diem: kt.diem,
        ngay: new Date().toISOString().slice(0, 10),
        ghiChu,
      };
    }

    try {
      if (modal.doiTuong === "lop") {
        await themChoLop(maLop, tuan, item);
      } else {
        await themChoCaNhan(maLop, tuan, selected, item);
      }
      setMsg("✅ Đã thêm");
      setModal(null);
      setChonMa("");
      setGhiChu("");
      await loadData();
      setTimeout(() => setMsg(""), 3000);
    } catch (err) {
      setMsg("❌ Lỗi: " + err.message);
    }
  }

  async function handleXoa(doiTuong, index, loai) {
    if (!isAdmin) return;
    if (!(await confirmToast({ message: "Xóa mục này?", destructive: true }))) return;
    try {
      if (doiTuong === "lop") {
        await xoaCuaLop(maLop, tuan, index, loai);
      } else {
        await xoaCuaCaNhan(maLop, tuan, selected, index, loai);
      }
      await loadData();
    } catch (err) {
      setMsg("❌ Lỗi: " + err.message);
    }
  }

  // ============ XUẤT EXCEL ============
  async function handleXuatTuan() {
    try {
      setMsg("⏳ Đang xuất Excel tuần...");
      await xuatExcelTuan(maLop, tuan, students);
      setMsg("✅ Đã xuất Excel tuần");
      setTimeout(() => setMsg(""), 3000);
    } catch (err) {
      console.error(err);
      setMsg("❌ Lỗi xuất Excel: " + err.message);
    }
  }

  async function handleXuatThang() {
    try {
      setMsg("⏳ Đang xuất Excel tháng...");
      await xuatExcelThang(maLop, tuan, students);
      setMsg("✅ Đã xuất Excel tháng");
      setTimeout(() => setMsg(""), 3000);
    } catch (err) {
      console.error(err);
      setMsg("❌ Lỗi xuất Excel: " + err.message);
    }
  }

  // ============ THÊM NGÀY NGHỈ ============
  async function handleThemNgayNghi() {
    if (!isAdmin) return;
    if (!ngayNghiMoi) {
      setMsg("❌ Chưa chọn ngày");
      return;
    }
    try {
      const moi = await themNgayNghi(maLop, ngayNghiMoi, buoiNghiMoi);
      setNgayNghi(moi);
      setMsg(
        `✅ Đã đánh dấu nghỉ: ${ngayNghiMoi} (${
          buoiNghiMoi === "ca"
            ? "cả ngày"
            : buoiNghiMoi === "sang"
            ? "sáng"
            : "chiều"
        })`
      );
      setModalNgayNghi(false);
      await loadData();
      setTimeout(() => setMsg(""), 3000);
    } catch (err) {
      setMsg("❌ Lỗi: " + err.message);
    }
  }

  async function handleXoaNgayNghi(ngay, buoi) {
    if (!isAdmin) return;
    if (!(await confirmToast({
      message: `Bỏ đánh dấu nghỉ ngày ${ngay} buổi ${
          buoi === "sang" ? "sáng" : "chiều"
        }?`,
      destructive: true,
    }))) return;
    try {
      const moi = await xoaNgayNghi(maLop, ngay, buoi);
      setNgayNghi(moi || {});
      setMsg("✅ Đã bỏ đánh dấu nghỉ");
      await loadData();
      setTimeout(() => setMsg(""), 3000);
    } catch (err) {
      setMsg("❌ Lỗi: " + err.message);
    }
  }

  if (!maLop) {
    return (
      <div
        style={{
          padding: 30,
          background: "#fef3c7",
          borderRadius: 12,
          textAlign: "center",
        }}
      >
        <b>⚠️ Chưa chọn lớp</b>
        <p>Vào nhóm 👥 Học sinh → 📋 Quản lý lớp để tạo lớp trước.</p>
      </div>
    );
  }

  if (loading || !duLieu) {
    return (
      <div className="skeleton-card-grid" role="status" aria-label="Đang tải thi đua">
        <SkeletonCard ariaHidden />
        <SkeletonCard ariaHidden />
        <SkeletonCard ariaHidden />
      </div>
    );
  }

  const lopData = duLieu.lop || {
    diem: DIEM_BAN_DAU,
    viPham: [],
    khenThuong: [],
  };
  const diemLopCuoi = lopData.diem + diemTuDong.diemTru;
  const diemLopHienThi = Math.max(0, diemLopCuoi);
  const lopXL = xepLoai(diemLopCuoi);

  const hsData = duLieu.caNhan?.[selected] || {
    diem: DIEM_BAN_DAU,
    viPham: [],
    khenThuong: [],
  };

  const chiTietHS = diemTuDong.chiTiet?.[selected] || {
    vang: 0,
    coPhep: 0,
    diTre: 0,
    diemTru: 0,
  };
  const diemHSCuoi = hsData.diem + chiTietHS.diemTru;
  const diemHSHienThi = Math.max(0, diemHSCuoi);
  const hsXL = xepLoai(diemHSCuoi);

  const hs = students.find((s) => s.id === selected);

  const bxh = students
    .map((s) => {
      const d = duLieu.caNhan?.[s.id];
      const diemNhapTay = d ? d.diem : DIEM_BAN_DAU;
      const chiTiet = diemTuDong.chiTiet?.[s.id] || { diemTru: 0 };
      return {
        id: s.id,
        name: s.name,
        diemGoc: diemNhapTay + chiTiet.diemTru,
      };
    })
    .map((entry) => ({
      ...entry,
      diemHienThi: Math.max(0, entry.diemGoc),
    }))
    .sort((a, b) => b.diemGoc - a.diemGoc);

  return (
    <>
      {/* THANH CHỌN TUẦN */}
      <div className="lichsu-toolbar">
        <div
          className="lichsu-date-picker"
          style={{ display: "flex", alignItems: "center", gap: 8 }}
        >
          <label>📅 Tuần:</label>
          <button
            onClick={() => chuyenTuan(-1)}
            style={{ background: "#3b82f6", padding: "8px 14px" }}
          >
            ← Tuần trước
          </button>
          <button
            onClick={veTuanHienTai}
            style={{ background: "#10b981", padding: "8px 14px" }}
          >
            Tuần hiện tại
          </button>
          <button
            onClick={() => chuyenTuan(1)}
            style={{ background: "#3b82f6", padding: "8px 14px" }}
          >
            Tuần sau →
          </button>
        </div>
        <div
          style={{
            fontSize: 15,
            color: "#1e3a8a",
            fontWeight: 700,
          }}
        >
          {tenTuan(tuan)} ({khoangNgayTuan(tuan)})
        </div>
      </div>

      {msg && <div className="msg">{msg}</div>}

      <div className="tabcon">
        <button
          className={tab === "lop" ? "active" : ""}
          onClick={() => setTab("lop")}
        >
          🏫 Điểm lớp
        </button>
        <button
          className={tab === "canhan" ? "active" : ""}
          onClick={() => setTab("canhan")}
        >
          👤 Điểm cá nhân
        </button>
        <button
          className={tab === "xephang" ? "active" : ""}
          onClick={() => setTab("xephang")}
        >
          🏆 Xếp hạng
        </button>
      </div>

      {/* TAB ĐIỂM LỚP */}
      {tab === "lop" && (
        <>
          <div
            className="card"
            style={{
              background: `linear-gradient(135deg, ${lopXL.mau}22, ${lopXL.mau}11)`,
              borderLeft: `6px solid ${lopXL.mau}`,
              padding: 25,
              borderRadius: 14,
              marginBottom: 20,
            }}
          >
            <h3 style={{ margin: 0, textAlign: "center" }}>
              🏫 Điểm thi đua lớp
            </h3>
            <p
              style={{
                fontSize: 48,
                textAlign: "center",
                margin: "15px 0",
                fontWeight: 800,
                color: lopXL.mau,
              }}
            >
              {diemLopHienThi}
            </p>
            <p
              style={{
                textAlign: "center",
                fontSize: 20,
                fontWeight: 700,
                color: lopXL.mau,
              }}
            >
              Xếp loại: {lopXL.ten}
            </p>
            <p
              style={{
                textAlign: "center",
                color: "#64748b",
                fontSize: 13,
              }}
            >
              Điểm chuẩn: {DIEM_BAN_DAU} / tuần
            </p>
            <p
              style={{
                textAlign: "center",
                color: "#dc2626",
                fontSize: 14,
                fontWeight: 700,
                margin: "8px 0 0",
              }}
            >
              🔻 Trừ tự động (điểm danh): {diemTuDong.diemTru}đ
            </p>
          </div>

          <div
            style={{
              display: "flex",
              gap: 10,
              marginBottom: 20,
              flexWrap: "wrap",
            }}
          >
            {isAdmin && (
              <>
                <button
                  onClick={() => {
                    setModal({ loai: "viPham", doiTuong: "lop" });
                    setChonMa("");
                  }}
                  style={{ background: "#dc2626", flex: 1, minWidth: 150 }}
                >
                  ➖ Thêm vi phạm lớp
                </button>
                <button
                  onClick={() => {
                    setModal({ loai: "khenThuong", doiTuong: "lop" });
                    setChonMa("");
                  }}
                  style={{ background: "#10b981", flex: 1, minWidth: 150 }}
                >
                  ➕ Thêm khen thưởng lớp
                </button>
                <button
                  onClick={() => setModalNgayNghi(true)}
                  style={{ background: "#f59e0b", flex: 1, minWidth: 150 }}
                >
                  🚫 Ngày không tính điểm
                </button>
              </>
            )}
            <button
              onClick={handleXuatTuan}
              style={{ background: "#8b5cf6", flex: 1, minWidth: 150 }}
            >
              📥 Xuất Excel tuần
            </button>
            <button
              onClick={handleXuatThang}
              style={{ background: "#06b6d4", flex: 1, minWidth: 150 }}
            >
              📥 Xuất Excel tháng
            </button>
          </div>

          {/* Hiển thị danh sách ngày nghỉ */}
          {Object.keys(ngayNghi).length > 0 && (
            <div
              style={{
                padding: 15,
                background: "#fef3c7",
                borderRadius: 12,
                marginBottom: 20,
                borderLeft: "5px solid #f59e0b",
              }}
            >
              <h4 style={{ margin: "0 0 10px", color: "#78350f" }}>
                🚫 Ngày không tính điểm ({Object.keys(ngayNghi).length} ngày)
              </h4>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                {Object.keys(ngayNghi)
                  .sort()
                  .map((ngay) =>
                    ngayNghi[ngay].map((buoi) => (
                      <div
                        key={`${ngay}-${buoi}`}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "6px 12px",
                          background: "white",
                          borderRadius: 8,
                          fontSize: 13,
                        }}
                      >
                        <span>
                          📅 <b>{ngay}</b> —{" "}
                          {buoi === "sang"
                            ? "🌅 Sáng"
                            : buoi === "chieu"
                            ? "🌆 Chiều"
                            : buoi}
                        </span>
                        {isAdmin && (
                          <button
                            onClick={() => handleXoaNgayNghi(ngay, buoi)}
                            style={{
                              background: "#e74c3c",
                              padding: "3px 8px",
                              fontSize: 11,
                            }}
                          >
                            🗑️
                          </button>
                        )}
                      </div>
                    ))
                  )}
              </div>
            </div>
          )}

          <h4>📋 Vi phạm do giáo viên nhập</h4>
          <p
            style={{
              fontSize: 13,
              color: "#64748b",
              marginBottom: 15,
              fontStyle: "italic",
            }}
          >
            Đi trễ và vắng mặt đã được trừ tự động ở trên. Danh sách này chỉ
            ghi nhận vi phạm nề nếp do giáo viên nhập.
          </p>
          {lopData.viPham.length === 0 ? (
            <EmptyState
              icon="🎉"
              title="Chưa có vi phạm nề nếp nào được ghi nhận"
              description="Điểm danh tự động (vắng, đi trễ) được hiển thị riêng."
            />
          ) : (
            <ul className="ls-thidua">
              {lopData.viPham.map((v, i) => (
                <li key={i}>
                  <span>
                    <b style={{ color: "#dc2626" }}>{v.diem}</b> {v.ten}
                    <small style={{ color: "#94a3b8", marginLeft: 10 }}>
                      {v.ngay} {v.ghiChu && `— ${v.ghiChu}`}
                    </small>
                  </span>
                  {isAdmin && (
                    <button
                      onClick={() => handleXoa("lop", i, "viPham")}
                      style={{
                        background: "#e74c3c",
                        padding: "3px 8px",
                        fontSize: 12,
                      }}
                    >
                      🗑️
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          <h4>🏆 Lịch sử khen thưởng</h4>
          {lopData.khenThuong.length === 0 ? (
            <p
              style={{
                color: "#94a3b8",
                textAlign: "center",
                padding: 20,
              }}
            >
              Chưa có khen thưởng
            </p>
          ) : (
            <ul className="ls-thidua">
              {lopData.khenThuong.map((k, i) => (
                <li key={i}>
                  <span>
                    <b style={{ color: "#10b981" }}>+{k.diem}</b> {k.ten}
                    <small style={{ color: "#94a3b8", marginLeft: 10 }}>
                      {k.ngay} {k.ghiChu && `— ${k.ghiChu}`}
                    </small>
                  </span>
                  {isAdmin && (
                    <button
                      onClick={() => handleXoa("lop", i, "khenThuong")}
                      style={{
                        background: "#e74c3c",
                        padding: "3px 8px",
                        fontSize: 12,
                      }}
                    >
                      🗑️
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {/* TAB ĐIỂM CÁ NHÂN */}
      {tab === "canhan" && (
        <>
          <select
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            style={{
              padding: 10,
              fontSize: 16,
              width: "100%",
              marginBottom: 20,
            }}
          >
            {students.map((s, i) => (
              <option key={s.id} value={s.id}>
                {i + 1}. {s.id} — {s.name}
              </option>
            ))}
          </select>

          <div
            className="card"
            style={{
              background: `linear-gradient(135deg, ${hsXL.mau}22, ${hsXL.mau}11)`,
              borderLeft: `6px solid ${hsXL.mau}`,
              padding: 25,
              borderRadius: 14,
              marginBottom: 20,
            }}
          >
            <h3 style={{ margin: 0, textAlign: "center" }}>
              👤 {hs?.name}
            </h3>
            <p
              style={{
                fontSize: 48,
                textAlign: "center",
                margin: "15px 0",
                fontWeight: 800,
                color: hsXL.mau,
              }}
            >
              {diemHSHienThi}
            </p>
            <p
              style={{
                textAlign: "center",
                fontSize: 20,
                fontWeight: 700,
                color: hsXL.mau,
              }}
            >
              Xếp loại: {hsXL.ten}
            </p>

            <div
              style={{
                marginTop: 15,
                padding: 12,
                background: "white",
                borderRadius: 10,
                fontSize: 13,
                color: "#475569",
                borderLeft: "4px solid #dc2626",
              }}
            >
              <p style={{ margin: "4px 0" }}>
                🔻 <b>Trừ tự động (điểm danh):</b> {chiTietHS.diemTru}đ
              </p>
              <p style={{ margin: "4px 0", fontSize: 12, color: "#64748b" }}>
                • Vắng: {chiTietHS.vang || 0} buổi ×{" "}
                {DIEM_TRU_VANG_KHONG_PHEP}đ ={" "}
                {(chiTietHS.vang || 0) * DIEM_TRU_VANG_KHONG_PHEP}đ
              </p>
              <p style={{ margin: "4px 0", fontSize: 12, color: "#64748b" }}>
                • Có phép: {chiTietHS.coPhep || 0} buổi ×{" "}
                {DIEM_TRU_CO_PHEP}đ ={" "}
                {(chiTietHS.coPhep || 0) * DIEM_TRU_CO_PHEP}đ
              </p>
              <p style={{ margin: "4px 0", fontSize: 12, color: "#64748b" }}>
                • Đi trễ: {chiTietHS.diTre || 0} tiết ×{" "}
                {DIEM_TRU_DI_TRE}đ ={" "}
                {(chiTietHS.diTre || 0) * DIEM_TRU_DI_TRE}đ
              </p>
            </div>
          </div>

          {isAdmin && (
            <div style={{ display: "flex", gap: 10, marginBottom: 20 }}>
              <button
                onClick={() => {
                  setModal({ loai: "viPham", doiTuong: "caNhan" });
                  setChonMa("");
                }}
                style={{ background: "#dc2626", flex: 1 }}
              >
                ➖ Thêm vi phạm
              </button>
              <button
                onClick={() => {
                  setModal({ loai: "khenThuong", doiTuong: "caNhan" });
                  setChonMa("");
                }}
                style={{ background: "#10b981", flex: 1 }}
              >
                ➕ Thêm khen thưởng
              </button>
            </div>
          )}

          <h4>📋 Vi phạm do giáo viên nhập</h4>
          <p
            style={{
              fontSize: 13,
              color: "#64748b",
              marginBottom: 15,
              fontStyle: "italic",
            }}
          >
            Đi trễ và vắng mặt đã được trừ tự động ở trên. Danh sách này chỉ
            ghi nhận vi phạm nề nếp do giáo viên nhập.
          </p>
          {hsData.viPham.length === 0 ? (
            <EmptyState
              icon="🎉"
              title="Chưa có vi phạm nề nếp nào được ghi nhận"
              description="Điểm danh tự động (vắng, đi trễ) được hiển thị riêng."
            />
          ) : (
            <ul className="ls-thidua">
              {hsData.viPham.map((v, i) => (
                <li key={i}>
                  <span>
                    <b style={{ color: "#dc2626" }}>{v.diem}</b> {v.ten}
                    <small style={{ color: "#94a3b8", marginLeft: 10 }}>
                      {v.ngay} {v.ghiChu && `— ${v.ghiChu}`}
                    </small>
                  </span>
                  {isAdmin && (
                    <button
                      onClick={() => handleXoa("caNhan", i, "viPham")}
                      style={{
                        background: "#e74c3c",
                        padding: "3px 8px",
                        fontSize: 12,
                      }}
                    >
                      🗑️
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          <h4>🏆 Lịch sử khen thưởng</h4>
          {hsData.khenThuong.length === 0 ? (
            <p
              style={{
                color: "#94a3b8",
                textAlign: "center",
                padding: 20,
              }}
            >
              Chưa có khen thưởng
            </p>
          ) : (
            <ul className="ls-thidua">
              {hsData.khenThuong.map((k, i) => (
                <li key={i}>
                  <span>
                    <b style={{ color: "#10b981" }}>+{k.diem}</b> {k.ten}
                    <small style={{ color: "#94a3b8", marginLeft: 10 }}>
                      {k.ngay} {k.ghiChu && `— ${k.ghiChu}`}
                    </small>
                  </span>
                  {isAdmin && (
                    <button
                      onClick={() => handleXoa("caNhan", i, "khenThuong")}
                      style={{
                        background: "#e74c3c",
                        padding: "3px 8px",
                        fontSize: 12,
                      }}
                    >
                      🗑️
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {/* TAB XẾP HẠNG */}
      {tab === "xephang" && (
        <>
          <h3 style={{ textAlign: "center" }}>
            🏆 Bảng xếp hạng {tenTuan(tuan)}
          </h3>
          <div className="table-responsive" role="region" aria-label="Bảng xếp hạng thi đua" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Hạng</th>
                  <th>Mã HS</th>
                  <th>Họ tên</th>
                  <th style={{ textAlign: "center" }}>Điểm</th>
                  <th style={{ textAlign: "center" }}>Xếp loại</th>
                </tr>
              </thead>
              <tbody>
              {bxh.map((e, i) => {
                const xl = xepLoai(e.diemGoc);
                let medal = "";
                if (i === 0) medal = "🥇";
                else if (i === 1) medal = "🥈";
                else if (i === 2) medal = "🥉";

                let cls = "vang";
                if (e.diemGoc >= 90) cls = "dunggio";
                else if (e.diemGoc >= 80) cls = "tre";

                return (
                  <tr key={e.id} className={cls}>
                    <td style={{ textAlign: "center", fontSize: 18 }}>
                      {medal || i + 1}
                    </td>
                    <td>{e.id}</td>
                    <td>{e.name}</td>
                    <td style={{ textAlign: "center" }}>
                      <b style={{ color: xl.mau, fontSize: 16 }}>{e.diemHienThi}</b>
                    </td>
                    <td style={{ textAlign: "center" }}>
                      <span
                        style={{
                          background: xl.mau,
                          color: "white",
                          padding: "3px 10px",
                          borderRadius: 20,
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        {xl.ten}
                      </span>
                    </td>
                  </tr>
                );
              })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* MODAL NGÀY NGHỈ */}
      {isAdmin && modalNgayNghi && (
        <ModalPortal>
          <div className="modal-sua" onClick={() => setModalNgayNghi(false)}>
            <div className="modal-sua-box" onClick={(e) => e.stopPropagation()}>
            <h3>🚫 Đánh dấu ngày không tính điểm</h3>
            <p style={{ textAlign: "center", color: "#64748b", fontSize: 13 }}>
              Ngày này sẽ không bị trừ điểm vắng/trễ
            </p>

            <div className="sua-group">
              <label>Chọn ngày:</label>
              <input
                type="date"
                value={ngayNghiMoi}
                onChange={(e) => setNgayNghiMoi(e.target.value)}
              />
            </div>

            <div className="sua-group">
              <label>Buổi:</label>
              <select
                value={buoiNghiMoi}
                onChange={(e) => setBuoiNghiMoi(e.target.value)}
              >
                <option value="ca">🚫 Cả ngày</option>
                <option value="sang">🌅 Chỉ Sáng</option>
                <option value="chieu">🌆 Chỉ Chiều</option>
              </select>
            </div>

            <div className="modal-buttons">
              <button
                onClick={() => setModalNgayNghi(false)}
                style={{ background: "#94a3b8" }}
              >
                ❌ Hủy
              </button>
              <button
                onClick={handleThemNgayNghi}
                style={{ background: "#f59e0b" }}
              >
                🚫 Đánh dấu
              </button>
            </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* MODAL THÊM */}
      {isAdmin && modal && (
        <ModalPortal>
          <div className="modal-sua" onClick={() => setModal(null)}>
            <div className="modal-sua-box" onClick={(e) => e.stopPropagation()}>
            <h3>
              {modal.loai === "viPham"
                ? "➖ Thêm vi phạm"
                : "➕ Thêm khen thưởng"}
              {modal.doiTuong === "lop" ? " cho lớp" : ` cho ${hs?.name}`}
            </h3>

            <div className="sua-group">
              <label>Chọn loại:</label>
              <select
                value={chonMa}
                onChange={(e) => setChonMa(e.target.value)}
              >
                <option value="">-- Chọn --</option>
                {(modal.loai === "viPham"
                  ? DANH_SACH_VI_PHAM
                  : DANH_SACH_KHEN_THUONG
                ).map((item) => (
                  <option key={item.ma} value={item.ma}>
                    {item.ten} ({item.diem > 0 ? "+" : ""}
                    {item.diem})
                  </option>
                ))}
              </select>
            </div>

            <div className="sua-group">
              <label>Ghi chú (không bắt buộc):</label>
              <input
                type="text"
                value={ghiChu}
                onChange={(e) => setGhiChu(e.target.value)}
                placeholder="Ví dụ: Tiết 3 ngày 7/10"
              />
            </div>

            <div className="modal-buttons">
              <button
                onClick={() => setModal(null)}
                style={{ background: "#94a3b8" }}
              >
                ❌ Hủy
              </button>
              <button onClick={handleThem} style={{ background: "#10b981" }}>
                ✅ Lưu
              </button>
            </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </>
  );
}