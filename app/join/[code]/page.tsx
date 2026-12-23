import type { Metadata } from "next";
import { JoinGroup } from "@/components/Login";
export const metadata: Metadata = { title: "Join a group", robots: { index: false }, referrer: "no-referrer" };
export default async function Page({ params }: { params: Promise<{ code: string }> }) { return <JoinGroup code={(await params).code} />; }
