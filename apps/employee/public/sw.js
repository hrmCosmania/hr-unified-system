/* แอพพนักงาน: เก็บตัวแอพ (HTML/JS/CSS/รูป) ไว้ในเครื่อง เพื่อเปิดแอพและลงเวลาได้แม้ไม่มีอินเทอร์เน็ต
   ข้อมูลจากฐานข้อมูล (supabase) ไม่ผ่านที่นี่ — ไม่แคชข้อมูลพนักงานใน service worker */
const CACHE = "ess-shell-v1";
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/me/"])).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || !u.pathname.startsWith("/me/")) return;
  // เปิดหน้า: ลองเน็ตก่อน ไม่ได้ค่อยใช้ของที่เก็บไว้ · ไฟล์อื่น: ใช้ของเก็บไว้ก่อนแล้วอัปเดตเบื้องหลัง
  if (r.mode === "navigate") {
    e.respondWith(fetch(r).then((x) => { caches.open(CACHE).then((c) => c.put("/me/", x.clone())); return x; }).catch(() => caches.match("/me/")));
    return;
  }
  e.respondWith(caches.match(r).then((hit) => {
    const net = fetch(r).then((x) => { if (x.ok) caches.open(CACHE).then((c) => c.put(r, x.clone())); return x; }).catch(() => hit);
    return hit || net;
  }));
});
