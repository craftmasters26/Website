import { createFileRoute } from "@tanstack/react-router";
import { BpLayout, PageHead } from "@/components/bp-layout";
import { FILTERS, ProjectsBrowser, type ProjectFilter } from "@/components/projects";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/projects")({
  validateSearch: (s: Record<string, unknown>): { filter?: ProjectFilter } => {
    const f = FILTERS.find((x) => x.id === s.filter);
    return f ? { filter: f.id } : {};
  },
  head: () =>
    seo({
      title: "Projects — Boundless Productions",
      description:
        "Everything Boundless Productions is making: BleachDex and Boundless Bot, our live Discord projects, and the games currently in development.",
      path: "/projects",
    }),
  component: Projects,
});

function Projects() {
  const { filter } = Route.useSearch();
  return (
    <BpLayout>
      <PageHead title="Our projects." eyebrow="Games and Discord bots">
        What is live today and what we are building next.
      </PageHead>
      <section className="pb-24">
        <div className="wrap">
          <ProjectsBrowser initial={filter ?? "all"} />
        </div>
      </section>
    </BpLayout>
  );
}
