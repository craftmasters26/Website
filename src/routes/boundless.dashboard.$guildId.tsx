import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, SECTIONS } from "@/components/boundless/dashboard-layout";

export const Route = createFileRoute("/boundless/dashboard/$guildId")({ component: Page });

function Page() {
  const { guildId } = Route.useParams();
  return (
    <>
      <PageHeader title="Manage server" description="Choose a section to open." />
      <ul className="grid gap-3 md:grid-cols-2">
        {SECTIONS.map(([path, name, text]) => (
          <li key={name}>
            <a href={`/boundless/en/dashboard/${encodeURIComponent(guildId)}${path}`} className="block h-full rounded-xl border border-line p-4 hover:border-accent">
              <span className="font-semibold text-ink">{name}</span>
              <span className="mt-1 block text-sm text-ink-muted">{text}</span>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
