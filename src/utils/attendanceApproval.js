export function coMinhChung(record) {
  return (
    typeof record?.minhChung === "string" &&
    record.minhChung.trim().length > 0
  );
}

export function laChoDuyet(record) {
  const status = record?.trangThai;
  return Boolean(
    record &&
      (status === "ChoDuyet" ||
        status === "GiaoVienDaDuyet" ||
        status === "Chờ duyệt" ||
        (status === "Có phép" && record.adminDuyet !== true))
  );
}

export function laChoGiaoVienDuyet(record) {
  const status = record?.trangThai;
  return Boolean(
    status === "ChoDuyet" ||
      status === "Chờ duyệt" ||
      (status === "Có phép" && record.adminDuyet !== true)
  );
}

export function laGiaoVienDaDuyet(record) {
  return record?.trangThai === "GiaoVienDaDuyet";
}

export function laCoPhepDuocDuyet(record) {
  return record?.trangThai === "Có phép" && record.adminDuyet === true;
}
