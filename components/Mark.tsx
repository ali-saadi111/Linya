import Link from "next/link";
import { site } from "@/lib/site";
/** Two voices that meet: each bubble points at its own speaker. */
export const Mark = ({ away }: { away?: boolean }) => (
  <Link href="/" className="mark" target={away ? "_blank" : undefined}>
    <svg viewBox="0 0 40 32" width="40" height="32" aria-hidden="true"><path d="M2 30V12A10 10 0 0 1 12 2h4a10 10 0 0 1 0 20h-6z" className="m1" /><path d="M38 30V18A10 10 0 0 0 28 8h-3a10 10 0 0 0 0 20h5z" className="m2" /></svg>{site.name}</Link>
);
