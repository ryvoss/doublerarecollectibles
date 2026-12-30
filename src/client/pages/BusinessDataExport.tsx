import { useEffect, useRef, useState } from "react";
import { adminFetch } from "../adminFetch";

export default function BusinessDataExport() {
  const pending = useRef<AbortController | null>(null);
  const [state, setState] = useState<"idle" | "pending" | "done" | "error">("idle");
  const [error, setError] = useState("");
  useEffect(() => () => pending.current?.abort(), []);

  async function download() {
    if (pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setState("pending");
    try {
      const response = await adminFetch("/api/reports/business-intelligence", {
        signal: request.signal, cache: "no-store", headers: { Accept: "application/json" },
      });
      const filename = response.headers.get("Content-Disposition")?.match(
        /^attachment; filename="(double-rare-business-intelligence-\d{4}-\d{2}-\d{2}\.json)"$/,
      )?.[1];
      if (!response.ok || !filename || !response.headers.get("Content-Type")?.startsWith("application/json")) {
        setError(response.status === 429 ? "An export is running. Retry shortly." :
          response.status === 413 ? "Report exceeds the export limit." : "Export failed. Check Accounting and retry.");
        setState("error");
        return;
      }
      const blob = await response.blob();
      request.signal.throwIfAborted();
      const url = URL.createObjectURL(blob);
      try {
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        try { link.click(); } finally { link.remove(); }
        setState("done");
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch {
      if (request.signal.aborted) return;
      setError("Export interrupted. Please retry.");
      setState("error");
    } finally {
      pending.current = null;
    }
  }

  return <div className="business-export">
    <button type="button" className="secondary-button" disabled={state === "pending"} onClick={download}>
      {state === "pending" ? "Generating export…" : "Export Business Data"}
    </button>
    {state === "done" && <small role="status">Download requested</small>}
    {state === "error" && <small role="alert">{error}</small>}
  </div>;
}
