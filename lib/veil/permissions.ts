/**
 * Something you switched on or off changed what the app may do (the Auto Pay Agent, sign-once sends, adding money,
 * Veil's permission to send). Everything that shows that state listens here and reads it again, so a screen shows the
 * new setting straight after you confirm, not after a refresh. It fires again a moment later in case the first read
 * landed on a node that was a block behind.
 */
const EVENT = "veil:permissions";

export function permissionsChanged() {
  if (typeof window === "undefined") return;
  const fire = () => { try { window.dispatchEvent(new Event(EVENT)); } catch { /* no window */ } };
  fire();
  window.setTimeout(fire, 2500);
}

export function onPermissionsChanged(cb: () => void) {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}
