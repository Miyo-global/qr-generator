"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useToast } from "@/components/toast";

type Row = {
  id: number;
  code: string;
  label: string | null;
  destination: string;
  status: "active" | "stopped";
  scanCount: number;
  createdAt: string;
  lastScannedAt: string | null;
  shortUrl: string;
};

const FORMATS = ["png", "jpg", "svg", "pdf", "webp", "eps", "zip"];
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "—");

export function QrTable({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const { toast, toastNode } = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  async function call(id: number, method: "PATCH" | "DELETE", body?: object, ok = "Saved") {
    setBusy(id);
    const res = await fetch(`/api/qr/${id}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    setBusy(null);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(data.error ?? "Failed", true);
      return false;
    }
    toast(ok);
    router.refresh();
    return true;
  }

  function openEdit(r: Row) {
    setEditing(r);
    dialog.current?.showModal();
  }

  if (!rows.length) return <p className="rounded-2xl bg-white p-6 text-slate-600 shadow-sm">No QR codes found.</p>;

  return (
    <>
      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="border-b bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3">Label</th>
              <th className="p-3">Short link</th>
              <th className="p-3">Destination</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Scans</th>
              <th className="p-3">Created</th>
              <th className="p-3">Last scanned</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b align-top last:border-0">
                <td className="p-3 font-medium">
                  <Link href={`/dashboard/${r.id}`} className="underline-offset-2 hover:underline">
                    {r.label || <span className="text-slate-400">(no label)</span>}
                  </Link>
                </td>
                <td className="p-3 font-mono text-xs">{r.shortUrl}</td>
                <td className="max-w-56 truncate p-3" title={r.destination}>
                  {r.destination}
                </td>
                <td className="p-3">
                  <span
                    className={`rounded-full px-2 py-1 text-xs font-medium ${r.status === "active" ? "bg-green-100 text-green-800" : "bg-slate-200 text-slate-700"}`}
                  >
                    {r.status}
                  </span>
                </td>
                <td className="p-3 text-right tabular-nums">{r.scanCount}</td>
                <td className="p-3 whitespace-nowrap">{fmt(r.createdAt)}</td>
                <td className="p-3 whitespace-nowrap">{fmt(r.lastScannedAt)}</td>
                <td className="p-3">
                  <div className="flex flex-wrap gap-1">
                    <button
                      className="btn-secondary"
                      onClick={async () => {
                        await navigator.clipboard.writeText(r.shortUrl);
                        toast("Short link copied");
                      }}
                    >
                      Copy
                    </button>
                    <select
                      aria-label={`Download ${r.label ?? r.code}`}
                      className="input w-auto"
                      defaultValue=""
                      onChange={(e) => {
                        if (!e.target.value) return;
                        const a = document.createElement("a");
                        a.href = `/api/qr/${r.id}/download?format=${e.target.value}`;
                        a.click();
                        toast(`Downloading ${e.target.value.toUpperCase()}`);
                        e.target.value = "";
                      }}
                    >
                      <option value="">Download…</option>
                      {FORMATS.map((f) => (
                        <option key={f} value={f}>
                          {f.toUpperCase()}
                        </option>
                      ))}
                    </select>
                    <button className="btn-secondary" onClick={() => openEdit(r)}>
                      Edit
                    </button>
                    <button
                      className="btn-secondary"
                      disabled={busy === r.id}
                      onClick={() =>
                        call(
                          r.id,
                          "PATCH",
                          { status: r.status === "active" ? "stopped" : "active" },
                          r.status === "active" ? "QR stopped" : "QR reactivated",
                        )
                      }
                    >
                      {r.status === "active" ? "Stop" : "Reactivate"}
                    </button>
                    <button
                      className="btn-danger"
                      disabled={busy === r.id}
                      onClick={() => {
                        if (
                          confirm(
                            `Delete "${r.label ?? r.code}"?\n\nPrinted copies will show "no longer active". The code is never reused.`,
                          )
                        )
                          call(r.id, "DELETE", undefined, "QR deleted");
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dialog
        ref={dialog}
        className="m-auto w-full max-w-md rounded-2xl p-0 backdrop:bg-black/40"
        onClose={() => setEditing(null)}
      >
        {editing && (
          <form
            className="space-y-4 p-5"
            onSubmit={async (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              const ok = await call(editing.id, "PATCH", {
                destination: fd.get("destination"),
                label: fd.get("label"),
              });
              if (ok) dialog.current?.close();
            }}
          >
            <h2 className="text-lg font-semibold">Edit QR</h2>
            <p className="text-xs text-slate-500">The QR image stays the same; only where it leads changes.</p>
            <div>
              <label htmlFor="edit-label" className="label">
                Label
              </label>
              <input id="edit-label" name="label" defaultValue={editing.label ?? ""} className="input" />
            </div>
            <div>
              <label htmlFor="edit-dest" className="label">
                Destination
              </label>
              <input id="edit-dest" name="destination" defaultValue={editing.destination} required className="input" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => dialog.current?.close()}>
                Cancel
              </button>
              <button className="btn-primary" disabled={busy === editing.id}>
                Save
              </button>
            </div>
          </form>
        )}
      </dialog>
      {toastNode}
    </>
  );
}
