import Link from "next/link";
import { Wordmark } from "@/components/Mark";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-5 py-20 text-center">
      <Wordmark />
      <h1 className="display mt-8 text-[36px] font-semibold">Nothing here.</h1>
      <p className="mt-3 text-[17px] text-stone">That link may have expired. Nothing you need to do right now.</p>
      <Link href="/" className="btn-secondary mt-8">
        Go to overlap
      </Link>
    </main>
  );
}
