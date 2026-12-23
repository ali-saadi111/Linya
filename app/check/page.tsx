import type { Metadata } from "next";
import { Compare } from "@/components/Compare";
export const metadata: Metadata = { title: "Compare translators", robots: { index: false } };
export default function Page() { return <Compare />; }
