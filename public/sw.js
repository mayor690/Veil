/* Veil service worker: lets the app be installed and shows notifications.
   It caches nothing and never answers a request itself: the fetch listener below only exists
   because browsers look for one before they offer "Install app". */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("fetch", () => { /* let the browser handle every request */ });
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
