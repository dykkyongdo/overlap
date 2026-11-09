import type { Metadata } from "next";
import { LoginForm } from "./LoginForm";
import { Wordmark } from "@/components/Mark";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-5 py-16">
      <div className="card w-full max-w-sm p-8">
        <Wordmark />
        <h1 className="display mt-6 text-[26px] font-semibold">Admin</h1>
        <p className="mt-1 mb-6 text-[14px] text-stone">Where you run the agent by hand while it learns.</p>
        <LoginForm />
      </div>
    </main>
  );
}
