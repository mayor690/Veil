/* Veil service worker: lets the app be installed and shows notifications.
   It caches nothing and never answers a request itself: the fetch listener below only exists
   because browsers look for one before they offer "Install app". */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("fetch", () => { /* let the browser handle every request */ });
// An alert sent while Veil is closed. It carries plain words only, never an amount.
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { /* not JSON */ }
  const title = data.title || "Veil";
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || "Open Veil to see what changed.",
    icon: "/icon.svg", badge: "/icon.svg", tag: title, data: { url: data.url || "/dashboard" },
  }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/dashboard";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) { if ("focus" in c) { c.navigate(url).catch(() => {}); return c.focus(); } }
      return self.clients.openWindow(url);
    }),
  );
});
