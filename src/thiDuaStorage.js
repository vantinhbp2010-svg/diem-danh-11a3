import { db } from "./firebase";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { DIEM_BAN_DAU } from "./diemThiDua";

const DOC_REF = doc(db, "diemdanh", "thiDua");

/**
 * Lấy toàn bộ dữ liệu thi đua
 */
export async function getThiDuaAll() {
  const snap = await getDoc(DOC_REF);
  const all = snap.exists() ? snap.data().data || {} : {};

  Object.entries(all).forEach(([maLop, tuanData]) => {
    Object.entries(tuanData || {}).forEach(([tuanISO, data]) => {
      if (data && typeof data === "object") {
        all[maLop][tuanISO] = chuanHoaTuan(data);
      }
    });
  });

  return all;
}

async function saveThiDuaAll(data) {
  await setDoc(DOC_REF, { data });
}

function tinhDiemNhapTay(mucDiem) {
  const viPham = Array.isArray(mucDiem?.viPham) ? mucDiem.viPham : [];
  const khenThuong = Array.isArray(mucDiem?.khenThuong)
    ? mucDiem.khenThuong
    : [];
  return (
    DIEM_BAN_DAU +
    viPham.reduce((tong, item) => tong + (Number(item?.diem) || 0), 0) +
    khenThuong.reduce((tong, item) => tong + (Number(item?.diem) || 0), 0)
  );
}

function chuanHoaMucDiem(mucDiem) {
  const viPham = Array.isArray(mucDiem?.viPham) ? mucDiem.viPham : [];
  const khenThuong = Array.isArray(mucDiem?.khenThuong)
    ? mucDiem.khenThuong
    : [];
  const normalized = { ...mucDiem, viPham, khenThuong };
  normalized.diem = tinhDiemNhapTay(normalized);
  return normalized;
}

function chuanHoaTuan(tuanData) {
  const caNhan = Object.fromEntries(
    Object.entries(tuanData.caNhan || {}).map(([studentId, diem]) => [
      studentId,
      chuanHoaMucDiem(diem),
    ])
  );
  return {
    ...tuanData,
    lop: chuanHoaMucDiem(tuanData.lop || {}),
    caNhan,
  };
}

/**
 * Lấy dữ liệu thi đua 1 tuần của 1 lớp
 * @param maLop "11A3"
 * @param tuanISO "2026-W05"
 */
export async function getThiDuaTuan(maLop, tuanISO) {
  const all = await getThiDuaAll();
  const cuaLop = all[maLop] || {};
  if (!cuaLop[tuanISO]) {
    return {
      lop: { diem: DIEM_BAN_DAU, viPham: [], khenThuong: [] },
      caNhan: {},
    };
  }
  return chuanHoaTuan(cuaLop[tuanISO]);
}

/**
 * Thêm vi phạm/khen thưởng cho LỚP
 */
export async function themChoLop(maLop, tuanISO, item) {
  const all = await getThiDuaAll();

  if (!all[maLop]) all[maLop] = {};
  if (!all[maLop][tuanISO]) {
    all[maLop][tuanISO] = {
      lop: { diem: DIEM_BAN_DAU, viPham: [], khenThuong: [] },
      caNhan: {},
    };
  }
  if (!all[maLop][tuanISO].lop) {
    all[maLop][tuanISO].lop = {
      diem: DIEM_BAN_DAU,
      viPham: [],
      khenThuong: [],
    };
  }

  const lop = all[maLop][tuanISO].lop;
  if (item.diem <= 0) {
    lop.viPham.push(item);
  } else {
    lop.khenThuong.push(item);
  }

  lop.diem = tinhDiemNhapTay(lop);

  await saveThiDuaAll(all);
  return lop;
}

/**
 * Thêm vi phạm/khen thưởng cho CÁ NHÂN
 */
export async function themChoCaNhan(maLop, tuanISO, studentId, item) {
  const all = await getThiDuaAll();

  if (!all[maLop]) all[maLop] = {};
  if (!all[maLop][tuanISO]) {
    all[maLop][tuanISO] = {
      lop: { diem: DIEM_BAN_DAU, viPham: [], khenThuong: [] },
      caNhan: {},
    };
  }
  if (!all[maLop][tuanISO].caNhan) all[maLop][tuanISO].caNhan = {};
  if (!all[maLop][tuanISO].caNhan[studentId]) {
    all[maLop][tuanISO].caNhan[studentId] = {
      diem: DIEM_BAN_DAU,
      viPham: [],
      khenThuong: [],
    };
  }

  const hs = all[maLop][tuanISO].caNhan[studentId];
  if (item.diem <= 0) {
    hs.viPham.push(item);
  } else {
    hs.khenThuong.push(item);
  }

  hs.diem = tinhDiemNhapTay(hs);

  await saveThiDuaAll(all);
  return hs;
}

/**
 * Xóa 1 vi phạm/khen thưởng của lớp
 */
export async function xoaCuaLop(maLop, tuanISO, index, loai) {
  const all = await getThiDuaAll();
  if (!all[maLop] || !all[maLop][tuanISO] || !all[maLop][tuanISO].lop) return;

  const lop = all[maLop][tuanISO].lop;
  if (loai === "viPham") lop.viPham.splice(index, 1);
  else lop.khenThuong.splice(index, 1);

  lop.diem = tinhDiemNhapTay(lop);

  await saveThiDuaAll(all);
}

/**
 * Xóa 1 vi phạm/khen thưởng của cá nhân
 */
export async function xoaCuaCaNhan(maLop, tuanISO, studentId, index, loai) {
  const all = await getThiDuaAll();
  if (
    !all[maLop] ||
    !all[maLop][tuanISO] ||
    !all[maLop][tuanISO].caNhan ||
    !all[maLop][tuanISO].caNhan[studentId]
  )
    return;

  const hs = all[maLop][tuanISO].caNhan[studentId];
  if (loai === "viPham") hs.viPham.splice(index, 1);
  else hs.khenThuong.splice(index, 1);

  hs.diem = tinhDiemNhapTay(hs);

  await saveThiDuaAll(all);
}

export async function resetDiemThiDua(maLop) {
  if (!maLop) throw new Error("Mã lớp không hợp lệ");

  const all = await getThiDuaAll();
  delete all[maLop];
  await saveThiDuaAll(all);

  return {
    lop: { diem: DIEM_BAN_DAU, viPham: [], khenThuong: [] },
    caNhan: {},
  };
}