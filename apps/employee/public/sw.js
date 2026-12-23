/* แอพพนักงาน: เก็บตัวแอพ (HTML/JS/CSS/รูป) ไว้ในเครื่อง เพื่อเปิดแอพและลงเวลาได้แม้ไม่มีอินเทอร์เน็ต
   ข้อมูลจากฐานข้อมูล (supabase) ไม่ผ่านที่นี่ — ไม่แคชข้อมูลพนักงานใน service worker */
const CACHE = "ess-shell-v2";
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

/* แจ้งเตือน Web Push: เซิร์ฟเวอร์ส่งข้อความที่เข้ารหัสมา (push-send) → แสดงบนเครื่องแม้ปิดแอพ
   ถ้าแอพเปิดอยู่หน้าจอ (visible) ไม่ต้องเด้งซ้ำ เพราะแอพดึงข้อมูลใหม่ทุก 1 นาทีและตอนกลับมาที่แอพอยู่แล้ว */
self.addEventListener("push", (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { /* ข้อความไม่ใช่ JSON */ }
  const title = String(d.title || "HR พนักงาน").slice(0, 120);
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    if (cs.some((c) => c.visibilityState === "visible")) return;
    return self.registration.showNotification(title, {
      body: String(d.body || "").slice(0, 300), icon: "/me/icon-192.png", badge: "/me/icon-192.png",
      tag: d.tag || undefined, data: { url: typeof d.url === "string" && d.url.startsWith("/me/") ? d.url : "/me/" },
    });
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/me/";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => x.url.includes("/me/"));
    if (c) { c.navigate(url).catch(() => {}); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
