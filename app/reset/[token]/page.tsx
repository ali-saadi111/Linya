import type { Metadata } from "next";
import { Reset } from "@/components/Login";
export const metadata: Metadata = { title: "New password", robots: { index: false }, referrer: "no-referrer" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) { return <Reset token={(await params).token} />; }
