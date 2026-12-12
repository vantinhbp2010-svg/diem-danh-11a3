import { useCallback, useEffect, useRef, useState } from "react";
import { useStudents } from "./StudentsContext";
import { getDSLop } from "./lopStorage";
import { getAttendanceByDate } from "./storage";
import { layNgayHomNay } from "./thoiKhoaBieu";
import "./App.css";

function laySoTiet(tietKey) {
  const match = /^tiet(\d+)$/i.exec(tietKey);
  return match ? Number(match[1]) : null;
}

function soSanhViPham(a, b) {
  return (
    a.tenLop.localeCompare(b.tenLop, "vi") ||
    a.hoTen.localeCompare(b.hoTen, "vi")
  );
}

export default function TabBaoCaoToanTruong() {
  const { danhSachLop, loading: loadingStudents } = useStudents();
  const [ngay, setNgay] = useState(() => layNgayHomNay());
  const [buoi, setBuoi] = useState("sang");
  const [danhSachVang, setDanhSachVang] = useState([]);
  const [danhSachTre, setDanhSachTre] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  const fetchData = useCallback(async () => {
    if (loadingStudents) return;

    const currentRequest = ++requestId.current;
    setLoading(true);
    setError("");

    try {
      const cacLop = Object.entries(danhSachLop || {});
      const [diemDanhTheoNgay, rosters] = await Promise.all([
        getAttendanceByDate(ngay),
        Promise.all(
          cacLop.map(async ([maLop]) => [
            maLop,
            (await getDSLop(maLop)) || [],
          ])
        ),
      ]);

      const vangTheoHocSinh = new Map();
      const treTheoHocSinh = new Map();

      rosters.forEach(([maLop, students]) => {
        const tenLop =
          danhSachLop[maLop]?.tenHienThi ||
          danhSachLop[maLop]?.ten ||
          `Lớp ${maLop}`;

        students.forEach((student) => {
          const hoTen = student.name || student.hoTen || student.id;
          const diemDanhBuoi = diemDanhTheoNgay[student.id]?.[buoi] || {};
          const khoa = `${maLop}:${student.id}`;

          Object.entries(diemDanhBuoi).forEach(([tietKey, record]) => {
            const tiet = laySoTiet(tietKey);
            if (tiet === null) return;

            if (record?.trangThai === "Vắng") {
              const viPham = vangTheoHocSinh.get(khoa) || {
                id: student.id,
                hoTen,
                tenLop,
                cacTiet: new Set(),
              };
              viPham.cacTiet.add(tiet);
              vangTheoHocSinh.set(khoa, viPham);
            } else if (record?.trangThai === "Đi trễ") {
              const viPham = treTheoHocSinh.get(khoa) || {
                id: student.id,
                hoTen,
                tenLop,
                cacTiet: [],
              };
              viPham.cacTiet.push({
                tiet,
                gioVao: record.gioVao || "—",
              });
              treTheoHocSinh.set(khoa, viPham);
            }
          });
        });
      });

      const vang = Array.from(vangTheoHocSinh.values())
        .map((viPham) => ({
          ...viPham,
          tiet: Array.from(viPham.cacTiet)
            .sort((a, b) => a - b)
            .map((tiet) => `Tiết ${tiet}`)
            .join(", "),
        }))
        .sort(soSanhViPham);

      const tre = Array.from(treTheoHocSinh.values())
        .map((viPham) => {
          const cacTiet = viPham.cacTiet.sort((a, b) => a.tiet - b.tiet);
          return {
            ...viPham,
            tiet: cacTiet.map(({ tiet }) => `Tiết ${tiet}`).join(", "),
            gioVao: cacTiet.map(({ gioVao }) => gioVao).join(", "),
          };
        })
        .sort(soSanhViPham);

      if (currentRequest !== requestId.current) return;
      setDanhSachVang(vang);
      setDanhSachTre(tre);
    } catch (fetchError) {
      if (currentRequest !== requestId.current) return;
      console.error("Lỗi tải báo cáo toàn trường:", fetchError);
      setError(`Không thể tải báo cáo: ${fetchError.message}`);
      setDanhSachVang([]);
      setDanhSachTre([]);
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, [buoi, danhSachLop, loadingStudents, ngay]);

  useEffect(() => {
    Promise.resolve().then(fetchData);
    return () => {
      requestId.current += 1;
    };
  }, [fetchData]);

  return (
    <section className="bao-cao-toan-truong" aria-labelledby="bao-cao-title">
      <h2 id="bao-cao-title">📊 Báo cáo toàn trường</h2>
      <div className="bao-cao-toan-truong__filters">
        <label>
          Ngày
          <input
            type="date"
            value={ngay}
            onChange={(event) => setNgay(event.target.value)}
          />
        </label>
        <label>
          Buổi
          <select value={buoi} onChange={(event) => setBuoi(event.target.value)}>
            <option value="sang">Sáng</option>
            <option value="chieu">Chiều</option>
          </select>
        </label>
      </div>

      {error && <p className="error-text" role="alert">{error}</p>}
      {loading || loadingStudents ? (
        <p role="status">Đang tải báo cáo toàn trường...</p>
      ) : error ? null : (
        <div className="bao-cao-toan-truong__cards">
          <section className="bao-cao-card bao-cao-card--vang">
            <h3>Danh sách Vắng ({danhSachVang.length})</h3>
            {danhSachVang.length === 0 ? (
              <p>Không có học sinh nào vi phạm</p>
            ) : (
              <div className="table-responsive" role="region" aria-label="Danh sách học sinh vắng" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th>STT</th>
                      <th>Họ tên</th>
                      <th>Lớp</th>
                      <th>Tiết vắng</th>
                    </tr>
                  </thead>
                  <tbody>
                    {danhSachVang.map((student, index) => (
                      <tr key={`${student.tenLop}-${student.id}`}>
                        <td>{index + 1}</td>
                        <td>{student.hoTen}</td>
                        <td>{student.tenLop}</td>
                        <td>{student.tiet}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="bao-cao-card bao-cao-card--tre">
            <h3>Danh sách Đi trễ ({danhSachTre.length})</h3>
            {danhSachTre.length === 0 ? (
              <p>Không có học sinh nào vi phạm</p>
            ) : (
              <div className="table-responsive" role="region" aria-label="Danh sách học sinh đi trễ" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th>STT</th>
                      <th>Họ tên</th>
                      <th>Lớp</th>
                      <th>Tiết trễ</th>
                      <th>Giờ vào</th>
                    </tr>
                  </thead>
                  <tbody>
                    {danhSachTre.map((student, index) => (
                      <tr key={`${student.tenLop}-${student.id}`}>
                        <td>{index + 1}</td>
                        <td>{student.hoTen}</td>
                        <td>{student.tenLop}</td>
                        <td>{student.tiet}</td>
                        <td>{student.gioVao}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
