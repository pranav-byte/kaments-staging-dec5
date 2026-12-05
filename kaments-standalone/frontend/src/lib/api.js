import axios from "axios";

export const BACKEND = (process.env.REACT_APP_BACKEND_URL || "").replace(/\/+$/, "");
export const api = axios.create({ baseURL: `${BACKEND}/api` });

let tokenGetter = null;
export const setTokenGetter = (fn) => { tokenGetter = fn; };

api.interceptors.request.use(async (cfg) => {
  if (tokenGetter) {
    const t = await tokenGetter();
    if (t) cfg.headers.Authorization = `Bearer ${t}`;
  }
  return cfg;
});

export const mediaUrl = (u) => (u && u.startsWith("/api") ? `${BACKEND}${u}` : u);

export const errMsg = (e) => {
  const d = e?.response?.data?.detail;
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d[0]?.msg || "Invalid input";
  return d?.message || "Something went wrong";
};

export const timeAgo = (isoStr) => {
  const s = Math.max(1, Math.floor((Date.now() - new Date(isoStr).getTime()) / 1000));
  const units = [["y", 31536000], ["mo", 2592000], ["d", 86400], ["h", 3600], ["m", 60]];
  for (const [u, n] of units) if (s >= n) return `${Math.floor(s / n)}${u} ago`;
  return "just now";
};

export const fmt = (n) => (Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : `${n}`);

export { default as LOGO } from "@/assets/kaments-logo.png";
