import { useSyncExternalStore } from "react";

// Match the dock breakpoint when the phone needs different markup or controls.
const query =
  "(max-width: 800px), (pointer: coarse) and (max-height: 500px) and (max-width: 1024px)";
const screen = typeof window === "undefined" ? null : window.matchMedia(query);
function subscribe(update: () => void) {
  screen?.addEventListener("change", update);
  return () => screen?.removeEventListener("change", update);
}
const phone = () => screen?.matches ?? false;

export function usePhoneLayout() {
  return useSyncExternalStore(subscribe, phone, () => false);
}
