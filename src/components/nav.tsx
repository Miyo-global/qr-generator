"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

export function Nav() {
  const path = usePathname();
  const router = useRouter();
  const link = (href: string, text: string) => (
    <Link
      href={href}
      aria-current={path === href ? "page" : undefined}
      className={`btn ${path === href ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-200"}`}
    >
      {text}
    </Link>
  );
  return (
    <header className="border-b border-slate-200 bg-white">
      <nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-2">
        <span className="mr-auto font-semibold">QR Generator</span>
        {link("/", "Create")}
        {link("/dashboard", "Dashboard")}
        <button
          className="btn text-slate-700 hover:bg-slate-200"
          onClick={async () => {
            await fetch("/api/logout", { method: "POST" });
            router.replace("/login");
            router.refresh();
          }}
        >
          Log out
        </button>
      </nav>
    </header>
  );
}
