"use client";

import { useCallback, useRef, useState } from "react";

/** Minimal toast: one message at a time, announced to screen readers. */
export function useToast() {
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const toast = useCallback((text: string, error = false) => {
    clearTimeout(timer.current);
    setMsg({ text, error });
    timer.current = setTimeout(() => setMsg(null), 2500);
  }, []);
  const node = (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      {msg && (
        <div
          className={`rounded-lg px-4 py-3 text-sm font-medium text-white shadow-lg ${msg.error ? "bg-red-600" : "bg-slate-900"}`}
        >
          {msg.text}
        </div>
      )}
    </div>
  );
  return { toast, toastNode: node };
}
