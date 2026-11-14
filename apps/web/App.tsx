import { Workspace } from "./Workspace";
const products = [
  {
    id: "verify",
    name: "Verify",
    summary: "Asset records and inspections",
    description:
      "Document valuable items and compare their condition between stays.",
    availability: "Planned for Phases 3–4",
  },
  {
    id: "guard-lite",
    name: "Guard Lite",
    summary: "Optional device monitoring",
    description:
      "Review tamper and device-health events from supported hardware, pending physical validation.",
    availability: "Planned for Phases 5–6",
  },
];

export function App() {
  return (
    <div className="min-h-screen bg-[#f5f6f0] text-[#172c27]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:block focus:p-3"
      >
        Skip to content
      </a>
      <header className="bg-[#101e1c] text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-10">
          <a
            href="#main"
            className="flex items-center gap-3 text-lg font-semibold tracking-tight"
          >
            <span
              aria-hidden="true"
              className="grid size-9 place-items-center rounded-xl bg-[#c9f18b] text-[#101e1c]"
            >
              S
            </span>
            StayProof
          </a>
          <nav
            aria-label="Products"
            className="flex gap-5 text-sm text-[#e0ece3]"
          >
            {products.map(({ id, name }) => (
              <a key={id} className="py-2 hover:underline" href={`#${id}`}>
                {name}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main
        id="main"
        className="mx-auto max-w-6xl px-5 py-12 sm:px-10 sm:py-20"
      >
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight sm:text-6xl">
          Asset protection for shortlet operators
        </h1>
        <p className="mt-5 max-w-xl text-base leading-relaxed text-[#435751]">
          StayProof is in foundation development. Explore the two planned
          product areas below.
        </p>
        <Workspace />
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          {products.map(({ id, name, summary, description, availability }) => (
            <section
              key={id}
              id={id}
              aria-labelledby={`${id}-title`}
              className="rounded-2xl border border-[#dce4da] bg-white p-6 sm:p-8"
            >
              <h2
                id={`${id}-title`}
                className="text-sm font-bold text-[#37604e]"
              >
                {name}
              </h2>
              <p className="mt-3 text-2xl font-semibold tracking-tight">
                {summary}
              </p>
              <p className="mt-3 leading-relaxed text-[#435751]">
                {description}
              </p>
              <p className="mt-6 border-t border-[#dce4da] pt-4 text-sm text-[#435751]">
                {availability}
              </p>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
