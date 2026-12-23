import type { Metadata } from "next";
import { cache } from "react";
import { Room } from "@/components/Room";
import { site } from "@/lib/site";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };

const find = cache(async (id: string): Promise<{ name: string; team: boolean; save: boolean } | null> => {
  if (!/^[\w-]{12}$/.test(id)) return null;
  const r = await fetch(`http://127.0.0.1:${process.env.PORT}/api/rooms/${id}`, { cache: "no-store" }).catch(() => null);
  return r?.ok ? r.json() : null;
});
// This is what the link looks like inside WhatsApp.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await find((await params).id), title = r ? (r.team ? `Meeting: ${r.name}` : `${r.name || "A friend"} is calling you`) : site.name;
  return { title, description: "Tap to talk, each in your own language.", openGraph: { title, siteName: site.name, description: "Tap to talk, each in your own language." }, robots: { index: false }, referrer: "no-referrer" };
}
export default async function Page({ params }: Props) {
  const { id } = await params, r = await find(id);
  return <Room id={id} host={r?.name || "Linya"} found={!!r} team={!!r?.team} saves={!!r?.save} />;
}
