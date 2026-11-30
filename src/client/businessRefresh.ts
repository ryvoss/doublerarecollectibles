import { useEffect, useRef } from "react";

// Each mounted reader owns its request. A replacement or unmount invalidates it.
export function useLatestRead() {
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  return current;
}

export type BusinessResource = "inventory" | "funds" | "accounting" | "position" | "shows" | "credits" | "recommendations";

export function notifyBusinessChange(...resources: BusinessResource[]) {
  window.dispatchEvent(new CustomEvent("business-data-changed", { detail: resources }));
}

export function affectsBusinessResource(event: Event, resource: BusinessResource) {
  const resources: unknown = (event as CustomEvent).detail;
  return !Array.isArray(resources) || resources.includes(resource);
}
