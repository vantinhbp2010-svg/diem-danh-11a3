import { useState } from "react";
import { useStudents } from "./StudentsContext";
import ModalPortal from "./ModalPortal";
import { saveDSLop, xoaLop } from "./lopStorage";
import { confirmToast } from "./utils/toast";
import { SkeletonLoading } from "./UxComponents";
import ImportHocSinh from "./components/ImportHocSinh";
import "./App.css";

export default function QuanLyLop({ isAdmin = false }) {
  const {
    students,
    reload,
    maLop,
    danhSachLop,
    loading,
    chonLop,
    doiTen,
  } = useStudents();
  const [msg, setMsg] = useState("");
  const [tenLopMoi, setTenLopMoi] = useState("");
  const [dangXuLy, setDangXuLy] = useState(false);

  const [showThem, setShowThem] = useState(false);
  const [tenHSMoi, setTenHSMoi] = useState("");
  // ✅ State đổi tên lớp
  const [showDoiTen, setShowDoiTen] = useState(false);
  const [tenLopMoiDoi, setTenLopMoiDoi] = useState("");

  function sinhMaHS(danhSachHienCo, lopCode) {
    if (!lopCode) lopCode = "XX";
    const prefix = `${lopCode}-`;
    const soLonNhat = danhSachHienCo
      .filter((s) => String(s.id).startsWith(prefix))
      .map((s) => {
        const m = String(s.id).slice(prefix.length).match(/\d+/);
        return m ? parseInt(m[0]) : 0;
      })
      .reduce((a, b) => Math.max(a, b), 0);
    return `${prefix}${String(soLonNhat + 1).padStart(3, "0")}`;
  }

  async function handleThemHS() {
    if (!maLop) {
      setMsg("❌ Chưa chọn lớp");
      return;
    }
    if (!tenHSMoi.trim()) {
      setMsg("❌ Chưa nhập tên học sinh");
      return;
    }

    const maHS = sinhMaHS(students, maLop);
    const hsMoi = {
      id: maHS,
      name: tenHSMoi.trim(),
      class: maLop,
    };

    try {
      setDangXuLy(true);
      const dsMoi = [...students, hsMoi];
      await saveDSLop(maLop, dsMoi);
      await reload();

      setMsg(`✅ Đã thêm: ${hsMoi.name} (${hsMoi.id})`);
      setTenHSMoi("");
      setTimeout(() => setMsg(""), 3000);
    } catch (err) {
      setMsg("❌ Lỗi thêm: " + err.message);
    } finally {
      setDangXuLy(false);
    }
  }

  async function handleXoaHS(hs) {
    if (!(await confirmToast({
      message: `XÓA học sinh khỏi lớp?\n\n${hs.name} (${hs.id})\n\n` +
        `Lưu ý: Chỉ xóa khỏi danh sách lớp. Điểm danh cũ vẫn còn.`,
      destructive: true,
    })))
      return;

    try {
      setDangXuLy(true);
      const dsMoi = students.filter((s) => s.id !== hs.id);
      await saveDSLop(maLop, dsMoi);
      await reload();
      setMsg(`🗑️ Đã xóa: ${hs.name}`);
      setTimeout(() => setMsg(""), 3000);
    } catch (err) {
      setMsg("❌ Lỗi xóa: " + err.message);
    } finally {
      setDangXuLy(false);
    }
  }

  // ✅ Mở modal đổi tên — prefill tên hiện tại
  function moDoiTen() {
    setTenLopMoiDoi(danhSachLop[maLop]?.tenHienThi || maLop);
    setShowDoiTen(true);
  }

  // ✅ Lưu tên hiển thị mới cho lớp
  async function handleDoiTen() {
    if (!maLop) return;
    const tenMoi = tenLopMoiDoi.trim();
    if (!tenMoi) {
      setMsg("❌ Chưa nhập tên mới");
      return;
    }
    try {
      setDangXuLy(true);
      await doiTen(maLop, tenMoi);
      setMsg(`✅ Đã đổi tên lớp thành: ${tenMoi}`);
      setShowDoiTen(false);
      setTenLopMoiDoi("");
      setTimeout(() => setMsg(""), 3000);
    } catch (err) {
      setMsg("❌ Lỗi: " + err.message);
    } finally {
      setDangXuLy(false);
    }
  }

  async function handleXoaLop() {
    if (!maLop) {
      setMsg("❌ Chưa có lớp nào");
      return;
    }
    if (!(await confirmToast({
      message: `Xóa lớp "${maLop}"?\n\nToàn bộ học sinh của lớp này sẽ bị xóa khỏi danh sách.`,
      destructive: true,
    })))
      return;

    try {
      const result = await xoaLop(maLop);
      await reload();
      if (result.canhBao) {
        console.warn("Các bước dọn dữ liệu lớp chưa hoàn tất:", result.loiChiTiet);
        setMsg(`⚠️ ${result.message}\n${result.loiChiTiet.join("\n")}`);
      } else {
        setMsg(`✅ ${result.message}`);
        setTimeout(() => setMsg(""), 3000);
      }
    } catch (err) {
      setMsg("❌ Lỗi: " + err.message);
    }
  }

  async function handleImported(importedClass, count) {
    await reload();
    await chonLop(importedClass);
    setTenLopMoi("");
    setMsg(`✅ Đã import ${count} học sinh vào lớp ${importedClass}`);
    setTimeout(() => setMsg(""), 5000);
  }

  const dsLopKeys = Object.keys(danhSachLop);
  const maHSTiepTheo = maLop ? sinhMaHS(students, maLop) : "";

  if (loading) {
    return (
      <>
        <h3>📋 Quản lý lớp</h3>
        <SkeletonLoading variant="table" rows={6} />
      </>
    );
  }

  return (
    <>
      <h3>📋 Quản lý lớp</h3>

      <p
        style={{
          padding: 14,
          background: maLop ? "#d1fae5" : "#fef3c7",
          borderRadius: 10,
          fontSize: 14,
          borderLeft: `5px solid ${maLop ? "#10b981" : "#f59e0b"}`,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10,
        }}
      >
        {maLop ? (
          <>
            <span>
              ✅ Đang xem lớp <b>{danhSachLop[maLop]?.tenHienThi || maLop}</b> — có <b>{students.length}</b> học sinh.
            </span>
            <button
              onClick={moDoiTen}
              style={{
                background: "#3b82f6",
                padding: "6px 12px",
                fontSize: 13,
              }}
            >
              ✏️ Đổi tên
            </button>
          </>
        ) : (
          <>
            ⚠️ Chưa có lớp nào. Hãy tạo lớp mới bằng cách <b>import Excel</b>{" "}
            bên dưới.
          </>
        )}
      </p>

      {showDoiTen && (
        <ModalPortal>
          <div
            className="modal-sua"
            onClick={() => setShowDoiTen(false)}
          >
            <div className="modal-sua-box" onClick={(e) => e.stopPropagation()}>
            <h3>✏️ Đổi tên lớp</h3>
            <p style={{ textAlign: "center", color: "#64748b" }}>
              Mã lớp: <b>{maLop}</b>
            </p>

            <div className="sua-group">
              <label>Tên hiển thị mới:</label>
              <input
                type="text"
                value={tenLopMoiDoi}
                onChange={(e) => setTenLopMoiDoi(e.target.value)}
                placeholder="VD: 11A3 - Chuyên Toán"
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleDoiTen();
                }}
                autoFocus
              />
              <p style={{ fontSize: 12, color: "#64748b", marginTop: 6 }}>
                💡 Tên này sẽ hiện ở tiêu đề và dropdown chọn lớp. Mã lớp không đổi.
              </p>
            </div>

            <div className="modal-buttons">
              <button
                onClick={() => setShowDoiTen(false)}
                style={{ background: "#94a3b8" }}
              >
                ❌ Hủy
              </button>
              <button
                onClick={handleDoiTen}
                style={{ background: "#10b981" }}
                disabled={dangXuLy || !tenLopMoiDoi.trim()}
              >
                {dangXuLy ? "⏳ Đang lưu..." : "✅ Lưu"}
              </button>
            </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {msg && <div className="msg">{msg}</div>}

      {dsLopKeys.length > 0 && (
        <div
          style={{
            padding: 20,
            background: "#f8fafc",
            borderRadius: 14,
            marginTop: 20,
          }}
        >
          <h4>📚 Các lớp đã tạo ({dsLopKeys.length})</h4>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {dsLopKeys.map((k) => (
              <div
                key={k}
                onClick={() => {
                  if (k !== maLop) chonLop(k);
                }}
                style={{
                  padding: "10px 16px",
                  background: k === maLop ? "#667eea" : "white",
                  color: k === maLop ? "white" : "#1f2937",
                  borderRadius: 10,
                  border: "2px solid #e5e7eb",
                  fontWeight: 600,
                  fontSize: 14,
                  cursor: k === maLop ? "default" : "pointer",
                }}
              >
                {danhSachLop[k].tenHienThi || `Lớp ${k}`} ({danhSachLop[k].soHS} HS)
              </div>
            ))}
          </div>
        </div>
      )}

      {maLop && (
        <div
          style={{
            padding: 20,
            background: "#f8fafc",
            borderRadius: 14,
            marginTop: 20,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 10,
              marginBottom: 15,
            }}
          >
            <h4 style={{ margin: 0 }}>
              👥 Danh sách lớp {maLop} ({students.length} HS)
            </h4>
            <button
              onClick={() => setShowThem(!showThem)}
              style={{ background: "#10b981" }}
              disabled={dangXuLy}
            >
              {showThem ? "❌ Hủy" : "➕ Thêm học sinh"}
            </button>
          </div>

          {showThem && (
            <div
              style={{
                padding: 16,
                background: "var(--success-light)",
                borderRadius: 12,
                marginBottom: 15,
                border: "2px solid #10b981",
              }}
            >
              <h4 style={{ margin: "0 0 12px", color: "var(--success-dark)" }}>
                ➕ Thêm học sinh mới
              </h4>
              <div
                style={{
                  display: "flex",
                  gap: 10,
                  flexWrap: "wrap",
                  alignItems: "flex-end",
                }}
              >
                <div style={{ flex: "1 1 300px" }}>
                  <input
                    type="text"
                    value={tenHSMoi}
                    onChange={(e) => setTenHSMoi(e.target.value)}
                    placeholder="VD: Nguyễn Văn An"
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      fontSize: 15,
                      borderRadius: 8,
                      border: "2px solid #e5e7eb",
                      color: "#1f2937",
                      background: "white",
                      boxSizing: "border-box",
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleThemHS();
                    }}
                  />
                  <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--text-secondary)" }}>
                    💡 Mã HS sẽ tự sinh: <b>{maHSTiepTheo}</b>
                  </p>
                </div>
                <button
                  onClick={handleThemHS}
                  disabled={dangXuLy || !tenHSMoi.trim()}
                  style={{
                    background: tenHSMoi.trim() ? "#10b981" : "#94a3b8",
                    padding: "10px 20px",
                    fontSize: 15,
                  }}
                >
                  💾 Lưu
                </button>
              </div>
            </div>
          )}

          <div
            className="table-responsive"
            role="region"
            aria-label="Danh sách học sinh"
            tabIndex={0}
            style={{ maxHeight: 500, overflowY: "auto" }}
          >
            <table>
              <thead>
                <tr>
                  <th>STT</th>
                  <th>Mã HS</th>
                  <th>Họ tên</th>
                  <th style={{ textAlign: "center" }}>Hành động</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s, i) => (
                  <tr key={s.id}>
                    <td>{i + 1}</td>
                    <td>{s.id}</td>
                    <td>{s.name}</td>
                    <td style={{ textAlign: "center" }}>
                      <button
                        onClick={() => handleXoaHS(s)}
                        disabled={dangXuLy}
                        style={{
                          background: "#e74c3c",
                          padding: "5px 12px",
                          fontSize: 13,
                        }}
                      >
                        🗑️ Xóa
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isAdmin && (
        <div style={{ marginTop: 20 }}>
          <div
            style={{
              display: "flex",
              gap: 10,
              alignItems: "center",
              flexWrap: "wrap",
              marginBottom: 12,
            }}
          >
            <label htmlFor="import-class-code" style={{ fontWeight: 600, fontSize: 14 }}>
              Mã lớp:
            </label>
            <input
              id="import-class-code"
              type="text"
              value={tenLopMoi}
              onChange={(event) => setTenLopMoi(event.target.value)}
              placeholder={maLop ? `Để trống dùng lớp ${maLop}` : "VD: 11A3"}
              style={{
                padding: "10px 14px",
                fontSize: 15,
                borderRadius: 8,
                border: "2px solid #e5e7eb",
                width: 220,
                color: "#1f2937",
                background: "white",
              }}
            />
          </div>
          <ImportHocSinh
            isAdmin={isAdmin}
            lopCode={tenLopMoi.trim() || maLop}
            existingStudentCount={
              danhSachLop[tenLopMoi.trim() || maLop]?.soHS ||
              ((tenLopMoi.trim() || maLop) === maLop ? students.length : 0)
            }
            onImported={handleImported}
          />
        </div>
      )}

      {maLop && (
        <div
          style={{
            marginTop: 30,
            padding: 15,
            background: "var(--danger-light)",
            borderRadius: 10,
            borderLeft: "5px solid #dc2626",
          }}
        >
          <h4 style={{ color: "#991b1b", marginTop: 0 }}>⚠️ Vùng nguy hiểm</h4>
          <button onClick={handleXoaLop} style={{ background: "#dc2626" }}>
            🗑️ Xóa lớp {maLop}
          </button>
        </div>
      )}
    </>
  );
}