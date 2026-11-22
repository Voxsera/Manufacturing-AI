import Link from "next/link";
import { LogoMark } from "@/components/brand/logo";

export default function NotFound() {
  return (
    <div className="grid min-h-screen place-items-center p-6 text-center">
      <div>
        <LogoMark size={40} className="mx-auto" />
        <h1 className="mt-4 text-lg font-semibold">No signal here</h1>
        <p className="mt-1 text-sm text-ink-2">That page does not exist.</p>
        <Link href="/login" className="mt-4 inline-block text-sm font-medium text-signal hover:text-signal-strong">
          Back to Signal
        </Link>
      </div>
    </div>
  );
}
