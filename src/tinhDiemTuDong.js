// ============ TÍNH ĐIỂM TRỪ TỰ ĐỘNG TỪ ĐIỂM DANH ============
// Quy tắc:
//  - Vắng không phép: -5đ/học sinh/buổi
//  - Chỉ vắng có phép đã được Admin duyệt mới không bị trừ điểm
//  - Đi trễ: -3đ/học sinh/tiết
// TÍNH THEO TUẦN ĐANG XEM (không giới hạn tháng, tránh bug tuần bắc qua tháng)

import { getAttendanceBetween } from "./storage";
import { getNgayNghi, laNgayNghi } from "./ngayNghiStorage";
import {
  DIEM_TRU_CO_PHEP,
  DIEM_TRU_DI_TRE,
  DIEM_TRU_VANG_KHONG_PHEP,
  layKhoangNgayTuanHoc,
} from "./diemThiDua";
import { layNgayHomNay } from "./thoiKhoaBieu";
import {
  laChoDuyet,
  laCoPhepDuocDuyet,
} from "./utils/attendanceApproval";

export async function tinhDiemTruTuDong(tuanCode, students, maLop) {
  const { start, end } = layKhoangNgayTuanHoc(tuanCode);

  if (!start || !end) {
    const empty = {};
    students.forEach((s) => {
      empty[s.id] = { vang: 0, coPhep: 0, diTre: 0, diemTru: 0 };
    });
    return { diemTru: 0, chiTiet: empty };
  }

  const all = await getAttendanceBetween(
    layNgayHomNay(start),
    layNgayHomNay(end)
  );
  const ngayNghi = maLop ? await getNgayNghi(maLop) : {};

  // ⭐ CHỈ LỌC THEO start/end, KHÔNG LỌC THÁNG
  // → Tránh bug tuần bắc qua 2 tháng (VD tuần 5: 03/10 → 09/10)
  const dsNgay = Object.keys(all).filter((ngay) => {
    const d = new Date(ngay + "T00:00:00");
    return d >= start && d <= end;
  });

  // Khởi tạo chi tiết cho TẤT CẢ HS trong lớp hiện tại
  const chiTiet = {};
  students.forEach((s) => {
    chiTiet[s.id] = { vang: 0, coPhep: 0, diTre: 0, diemTru: 0 };
  });

  // Set mã HS của lớp hiện tại để lọc nhanh
  const maHSCuaLop = new Set(students.map((s) => s.id));

  dsNgay.forEach((ngay) => {
    const dataNgay = all[ngay] || {};

    // Duyệt tất cả HS trong ngày, lọc chỉ lấy HS thuộc lớp hiện tại
    Object.keys(dataNgay).forEach((maHS) => {
      if (!maHSCuaLop.has(maHS)) return;

      const hsData = dataNgay[maHS];
      if (!hsData) return;

      ["sang", "chieu"].forEach((buoi) => {
        if (laNgayNghi(ngayNghi, ngay, buoi)) return;

        if (!hsData[buoi]) return;
        const tietTrongBuoi = Object.values(hsData[buoi]).filter(
          (record) => record && typeof record === "object"
        );
        const coVang = tietTrongBuoi.some(
          (record) =>
            record.trangThai === "Vắng" ||
              laChoDuyet(record) ||
            (record.trangThai === "Có phép" &&
              !laCoPhepDuocDuyet(record))
        );
        const coCoPhep = tietTrongBuoi.some(laCoPhepDuocDuyet);
        const soLanTre = tietTrongBuoi.filter(
          (record) => record.trangThai === "Đi trễ"
        ).length;

        // Mỗi buổi chỉ phạt vắng một lần, dù nhiều tiết trong buổi đều vắng.
        if (coVang) {
          chiTiet[maHS].vang++;
          chiTiet[maHS].diemTru -= DIEM_TRU_VANG_KHONG_PHEP;
        } else if (coCoPhep) {
          chiTiet[maHS].coPhep++;
          chiTiet[maHS].diemTru -= DIEM_TRU_CO_PHEP;
        }

        if (soLanTre > 0) {
          chiTiet[maHS].diTre += soLanTre;
          chiTiet[maHS].diemTru -= soLanTre * DIEM_TRU_DI_TRE;
        }
      });
    });
  });

  let diemTru = 0;
  Object.values(chiTiet).forEach((c) => {
    diemTru += c.diemTru;
  });

  return { diemTru, chiTiet };
}