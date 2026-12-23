import type { Metadata } from "next";
import { Space } from "@/components/Space";
export const metadata: Metadata = { title: "My space", robots: { index: false } };
export default function Page() { return <Space />; }
