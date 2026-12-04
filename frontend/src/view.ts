// Simple or expert view. New users read plain words and only what they need to decide; experts
// also see method names, parameters, counts and how each rule was judged. The choice is kept in
// the browser. CSS hides what carries the class "expert-only" in the simple view.
import { useSyncExternalStore } from "react";

const KEY = "aio-view";
const listeners = new Set<() => void>();

function read(): boolean {
  try { return localStorage.getItem(KEY) === "expert"; } catch { return false; }
}

let expert = read();
document.documentElement.dataset.view = expert ? "expert" : "simple";

export function setExpert(on: boolean) {
  expert = on;
  document.documentElement.dataset.view = on ? "expert" : "simple";
  try { localStorage.setItem(KEY, on ? "expert" : "simple"); } catch { /* private window */ }
  listeners.forEach((tell) => tell());
}

function subscribe(tell: () => void) {
  listeners.add(tell);
  return () => { listeners.delete(tell); };
}

export const useExpert = () => useSyncExternalStore(subscribe, () => expert);
