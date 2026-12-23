/* แจ้งเตือน Web Push ของแอพพนักงาน (ฝั่งเครื่อง)
   - กุญแจสาธารณะ VAPID ใส่ในโค้ดได้ (เป็นข้อมูลเปิดเผยโดยออกแบบ) ส่วนกุญแจส่วนตัวอยู่ใน secret ของ Supabase เท่านั้น
   - iPhone/iPad รับ push ได้เมื่อ "เพิ่มลงหน้าจอโฮม" แล้วเปิดจากไอคอน (iOS 16.4+) */
import type { Api } from "./api";

export const VAPID_PUBLIC_KEY = "BHgmFMdVbQUM4cxgrJ7cEp8G6dnnCGcnRop2xD3Fjzr1gVvOb_T2Q71yU0eJNRAdhYB5Op32zbMwlqrU2A_-hOM";
const FLAG = "ess-push-on", SYNCED = "ess-push-synced";

export type PushState = "unsupported" | "ios-install" | "denied" | "off" | "on";

const b64 = (buf: ArrayBuffer | null) => buf ? btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : "";
const key = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export async function pushState(): Promise<PushState> {
  if (!pushSupported()) return isIos() && !standalone() ? "ios-install" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  try {
    const reg = await navigator.serviceWorker.getRegistration("/me/");
    const sub = await reg?.pushManager.getSubscription();
    return sub && Notification.permission === "granted" ? "on" : "off";
  } catch { return "off"; }
}

async function register(api: Api, ask: boolean): Promise<boolean> {
  if (!pushSupported()) return false;
  if (Notification.permission === "default" && ask) await Notification.requestPermission();
  if (Notification.permission !== "granted") return false;
  const reg = (await navigator.serviceWorker.getRegistration("/me/")) ?? (await navigator.serviceWorker.register("/me/sw.js", { scope: "/me/" }));
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(VAPID_PUBLIC_KEY) }));
  await api.pushSub({ endpoint: sub.endpoint, p256dh: b64(sub.getKey("p256dh")), auth: b64(sub.getKey("auth")), ua: navigator.userAgent.slice(0, 160) });
  try { localStorage.setItem(FLAG, "1"); localStorage.setItem(SYNCED, String(Date.now())); } catch { /* */ }
  return true;
}

/** ผู้ใช้กดเปิดแจ้งเตือน */
export const enablePush = (api: Api) => register(api, true);

export async function disablePush(api: Api) {
  try {
    const reg = await navigator.serviceWorker.getRegistration("/me/");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) { await api.pushUnsub(sub.endpoint).catch(() => {}); await sub.unsubscribe(); }
  } finally { try { localStorage.removeItem(FLAG); } catch { /* */ } }
}

/** เปิดแอพ: ถ้าเคยเปิดไว้ ลงทะเบียนซ้ำเงียบๆ วันละครั้ง (เผื่อเครื่องถูกลบออกจากฐานข้อมูลหรือเปลี่ยนบัญชี) */
export async function syncPush(api: Api) {
  try {
    if (localStorage.getItem(FLAG) !== "1" || Date.now() - Number(localStorage.getItem(SYNCED) || 0) < 864e5) return;
    await register(api, false);
  } catch { /* ไม่ต้องรบกวนผู้ใช้ */ }
}

/** push เปิดอยู่ → ไม่ต้องใช้แจ้งเตือนในเครื่องแบบเดิมซ้ำ */
export const pushOn = () => { try { return localStorage.getItem(FLAG) === "1"; } catch { return false; } };
