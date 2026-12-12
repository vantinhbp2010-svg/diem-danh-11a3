import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const output = resolve(root, "dist");
const required = ["VITE_FACE_API_URL", "VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY"];
const values = Object.fromEntries(required.map((key) => [key, process.env[key]?.trim()]));
const missing = required.filter((key) => !values[key]);
if (missing.length) {
  throw new Error(`Missing frontend build variables: ${missing.join(", ")}`);
}

await mkdir(output, { recursive: true });
for (const file of ["index.html", "style.css", "script.js"]) {
  await cp(resolve(root, file), resolve(output, file));
}
const runtimeConfig = {
  apiUrl: values.VITE_FACE_API_URL,
  supabaseUrl: values.VITE_SUPABASE_URL,
  supabaseAnonKey: values.VITE_SUPABASE_ANON_KEY,
};
await writeFile(
  resolve(output, "config.js"),
  `window.APP_CONFIG = ${JSON.stringify(runtimeConfig)};\n`,
  "utf8",
);
console.log("Built static frontend with public Supabase configuration.");
