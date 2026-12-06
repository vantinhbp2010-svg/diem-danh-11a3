const STORAGE_KEY = "chatbot_dao_duc_ai_v1";
const SO_LAN_CANH_BAO_TOI_DA = 3;
const DANH_SACH_TU_CAM = [
  "địt",
  "đụ",
  "đéo",
  "đĩ",
  "lồn",
  "cặc",
  "cứt",
  "buồi",
  "đm",
  "đmm",
  "đcm",
  "dmm",
  "dcm",
  "vcl",
  "clm",
  "fuck",
  "fucking",
  "shit",
  "bitch",
  "asshole",
];

const TRANG_THAI_MAC_DINH = {
  soLanViPham: 0,
  soLanBiPhat: 0,
  thoiGianHetPhat: 0,
};

function luuTrangThai(trangThai) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(trangThai));
  return trangThai;
}

function docTrangThai() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return { ...TRANG_THAI_MAC_DINH };

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ...TRANG_THAI_MAC_DINH };
  }

  const soLanViPham = Number.isFinite(Number(parsed?.soLanViPham))
    ? Math.max(0, Math.min(SO_LAN_CANH_BAO_TOI_DA, Math.floor(Number(parsed.soLanViPham))))
    : 0;
  const soLanBiPhat = Number.isFinite(Number(parsed?.soLanBiPhat))
    ? Math.max(0, Math.floor(Number(parsed.soLanBiPhat)))
    : 0;
  const thoiGianHetPhat = Number.isFinite(Number(parsed?.thoiGianHetPhat))
    ? Math.max(0, Number(parsed.thoiGianHetPhat))
    : 0;

  return { soLanViPham, soLanBiPhat, thoiGianHetPhat };
}

export function kiemTraTuCam(noiDung) {
  if (typeof noiDung !== "string" || !noiDung.trim()) return false;
  const text = noiDung.normalize("NFC");

  return DANH_SACH_TU_CAM.some((tuCam) => {
    const tuTrongRegex = tuCam
      .split(/\s+/)
      .map((tu) => tu.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("\\s+");
    const regex = new RegExp(
      `(^|[^\\p{L}\\p{N}])${tuTrongRegex}(?=$|[^\\p{L}\\p{N}])`,
      "iu"
    );
    return regex.test(text);
  });
}

export function layTrangThaiDaoDucAI(now = Date.now()) {
  const trangThai = docTrangThai();
  if (trangThai.thoiGianHetPhat > 0 && trangThai.thoiGianHetPhat <= now) {
    return luuTrangThai({
      ...trangThai,
      soLanViPham: 0,
      thoiGianHetPhat: 0,
    });
  }
  return trangThai;
}

export function ghiNhanViPham(now = Date.now()) {
  const trangThai = layTrangThaiDaoDucAI(now);
  if (trangThai.thoiGianHetPhat > now) return trangThai;

  const soLanViPham = Math.min(
    SO_LAN_CANH_BAO_TOI_DA,
    trangThai.soLanViPham + 1
  );
  if (soLanViPham < SO_LAN_CANH_BAO_TOI_DA) {
    return luuTrangThai({ ...trangThai, soLanViPham });
  }

  const soLanBiPhat = trangThai.soLanBiPhat + 1;
  const soPhutBiPhat = soLanBiPhat + 5;
  return luuTrangThai({
    soLanViPham,
    soLanBiPhat,
    thoiGianHetPhat: now + soPhutBiPhat * 60 * 1000,
  });
}

export function dinhDangThoiGianConLai(milliseconds) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}
