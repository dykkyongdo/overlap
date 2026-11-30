import { Check } from "./check.tsx";

// Rendered per request: no prerender, so nothing here reads build-time bindings (research 18).
export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <main>
      <h1>overlap</h1>
      <p>The owner's inbox comes here next.</p>
      <Check />
    </main>
  );
}
