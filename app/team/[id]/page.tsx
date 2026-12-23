import type { Metadata } from "next";
import { Team } from "@/components/Team";
export const metadata: Metadata = { title: "Group", robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <Team id={(await params).id} />; }
