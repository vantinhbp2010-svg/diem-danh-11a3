import admin from "firebase-admin";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";

const file = join(process.cwd(), "backup", "firebase-backup.json");
const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT;
const projectId = process.env.FIREBASE_PROJECT_ID || "diem-danh-11a3";

if (!serviceAccountRaw && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  throw new Error(
    "Thiếu thông tin xác thực. Thiết lập FIREBASE_SERVICE_ACCOUNT hoặc GOOGLE_APPLICATION_CREDENTIALS trước khi chạy restore."
  );
}

if (serviceAccountRaw) {
  const serviceAccount = JSON.parse(serviceAccountRaw);
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    projectId: serviceAccount.project_id || projectId,
  });
} else {
  admin.initializeApp({
    projectId,
    credential: admin.credential.applicationDefault(),
  });
}

const db = admin.firestore();

try {
  const content = JSON.parse(readFileSync(file, "utf-8"));
  const entries = content.data || {};
  const groupedEntries = new Map();

  for (const [path, value] of Object.entries(entries)) {
    const pathSegments = path.split("/");
    if (
      pathSegments.some((segment) => !segment) ||
      pathSegments.length < 2 ||
      pathSegments.length % 2 !== 0
    ) {
      throw new Error(`Đường dẫn Firestore không hợp lệ trong backup: ${path}`);
    }

    const parentDocumentPath = pathSegments.slice(0, 2).join("/");
    const group = groupedEntries.get(parentDocumentPath) || [];
    group.push({ path, value, depth: pathSegments.length });
    groupedEntries.set(parentDocumentPath, group);
  }

  for (const [parentDocumentPath, group] of groupedEntries) {
    group.sort((a, b) => a.depth - b.depth);
    for (const entry of group) {
      await db.doc(entry.path).set(entry.value);
    }
    console.log(`✅ Đã khôi phục ${parentDocumentPath} và sub-collection`);
  }

  console.log(`✅ Restore Firestore hoàn tất từ ${file}`);
} catch (error) {
  console.error("Khôi phục Firestore thất bại:", error);
  process.exitCode = 1;
}
