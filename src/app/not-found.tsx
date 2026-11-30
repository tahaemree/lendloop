import Link from "next/link";
import { Wrench } from "lucide-react";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF9F6] text-[#1C1917]">
      <header className="border-b border-[#E7E5E4] bg-[#FFFFFF]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-md transition-opacity hover:opacity-85"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E7E5E4] bg-[#FAF9F6] text-[#C2410C]">
              <Wrench className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-lg font-bold tracking-tight text-[#1C1917]">
              LendLoop
            </span>
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-16 sm:px-6">
        <div className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-8">
          <p className="font-mono text-xs font-medium tabular-nums text-[#57534E]">
            404 · Page not found
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#1C1917]">
            This shelf is empty
          </h1>
          <p className="mt-2 text-sm leading-6 text-[#57534E]">
            The page you requested does not exist or may have moved. Head back
            to the neighborhood tool board or try the interactive UI demo.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center justify-center rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412]"
            >
              Return home
            </Link>
            <Link
              href="/demo"
              className="inline-flex items-center justify-center rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1C1917] transition-colors hover:bg-[#FAF9F6]"
            >
              Explore Interactive UI Demo
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
