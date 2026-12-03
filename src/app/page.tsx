import { redirect } from "next/navigation";
import { Nav } from "@/components/nav";
import { isAdmin } from "@/lib/auth";
import { CreateQr } from "./create-qr";

export default async function Home() {
  if (!(await isAdmin())) redirect("/login");
  return (
    <>
      <Nav />
      <CreateQr />
    </>
  );
}
