import type { Metadata, Viewport } from "next";
import "@fontsource-variable/rubik";
import "./globals.css";
import { site } from "@/lib/site";
export const metadata: Metadata = { title: { default: `${site.name}: talk to anyone in your own language`, template: `%s | ${site.name}` }, description: "Send a link and talk. You each speak your own language and read the other one in yours." };
export const viewport: Viewport = { themeColor: "#5B21C8", viewportFit: "cover", interactiveWidget: "resizes-content" };
export default function Layout({ children }: { children: React.ReactNode }) { return <html lang="en" data-scroll-behavior="smooth"><body>{children}</body></html>; }
