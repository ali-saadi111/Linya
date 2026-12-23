import type { Metadata } from "next";
import { Notes } from "@/components/Notes";
export const metadata: Metadata = { title: "Notes", robots: { index: false }, referrer: "no-referrer" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <Notes id={(await params).id} />; }
