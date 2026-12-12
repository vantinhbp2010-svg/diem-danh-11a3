import { useEffect, useState } from "react";
import { useStudents } from "./StudentsContext";
import { getDSLop } from "./lopStorage";
import { getThiDuaTuan } from "./thiDuaStorage";
import { tinhDiemTruTuDong } from "./tinhDiemTuDong";
import { DIEM_BAN_DAU, layTuanISO, tenTuan, xepLoai } from "./diemThiDua";
import "./App.css";

export default function TabXepHangLop() {
  const { danhSachLop, loading: loadingStudents } = useStudents();
  const [loading, setLoading] = useState(true);
  const [danhSachXepHang, setDanhSachXepHang] = useState([]);
  const [error, setError] = useState("");
  const [tuan] = useState(() => layTuanISO(new Date()));

  useEffect(() => {
    let cancelled = false;

    async function loadRankings() {
      if (loadingStudents) return;

      setLoading(true);
      setError("");

      try {
        const xepHang = await Promise.all(
          Object.keys(danhSachLop).map(async (maLop) => {
            const students = (await getDSLop(maLop)) || [];
            const [duLieuThiDua, diemTuDong] = await Promise.all([
              getThiDuaTuan(maLop, tuan),
              tinhDiemTruTuDong(tuan, students, maLop),
            ]);

            const diemNhapTay = Number(
              duLieuThiDua.lop?.diem ?? DIEM_BAN_DAU
            );
            const diem = Math.max(0, diemNhapTay + diemTuDong.diemTru);

            return {
              maLop,
              tenLop: danhSachLop[maLop]?.tenHienThi || `Lớp ${maLop}`,
              siSo: students.length,
              diem,
            };
          })
        );

        xepHang.sort((a, b) => b.diem - a.diem);
        if (!cancelled) setDanhSachXepHang(xepHang);
      } catch (loadError) {
        console.error("Lỗi tải bảng xếp hạng các lớp:", loadError);
        if (!cancelled) {
          setError(`Không thể tải bảng xếp hạng: ${loadError.message}`);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadRankings();
    return () => {
      cancelled = true;
    };
  }, [danhSachLop, loadingStudents, tuan]);

  if (loading || loadingStudents) {
    return <p role="status">Đang tải bảng xếp hạng các lớp...</p>;
  }

  return (
    <section aria-labelledby="xep-hang-lop-title">
      <h2 id="xep-hang-lop-title" style={{ textAlign: "center" }}>
        🏆 Xếp hạng các lớp — {tenTuan(tuan)}
      </h2>
      {error && <p className="error-text" role="alert">{error}</p>}
      {!error && danhSachXepHang.length === 0 && (
        <p className="empty-state">Chưa có lớp nào trong danh sách.</p>
      )}
      {!error && danhSachXepHang.length > 0 && (
        <div
          className="table-responsive"
          role="region"
          aria-label="Bảng xếp hạng thi đua các lớp"
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                <th>Lớp</th>
                <th style={{ textAlign: "center" }}>Sĩ số</th>
                <th style={{ textAlign: "center" }}>Điểm</th>
                <th style={{ textAlign: "center" }}>Xếp loại</th>
              </tr>
            </thead>
            <tbody>
              {danhSachXepHang.map((lop, index) => {
                const loai = xepLoai(lop.diem);
                const huyChuong = ["🥇", "🥈", "🥉"][index] || "";

                return (
                  <tr key={lop.maLop}>
                    <td>
                      {huyChuong && <span aria-label={`Hạng ${index + 1}`}>{huyChuong} </span>}
                      <b>{lop.tenLop}</b>
                    </td>
                    <td style={{ textAlign: "center" }}>{lop.siSo}</td>
                    <td style={{ textAlign: "center" }}>
                      <b style={{ color: loai.mau }}>{lop.diem}</b>
                    </td>
                    <td style={{ textAlign: "center" }}>
                      <span
                        style={{
                          background: loai.mau,
                          color: "white",
                          padding: "3px 10px",
                          borderRadius: 20,
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        {loai.ten}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
