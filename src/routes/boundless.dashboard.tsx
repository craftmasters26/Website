import { createFileRoute, Outlet } from "@tanstack/react-router";
import { seo } from "@/lib/seo";
import { dashboardCopy as t } from "@/lib/boundless/copy";
import { BoundlessDashboardLayout } from "@/components/boundless/dashboard-layout";

export const Route = createFileRoute("/boundless/dashboard")({
  head: () => seo({ title: "Dashboard · Boundless", description: t.intro, path: "/boundless/dashboard" }),
  component: () => (
    <BoundlessDashboardLayout>
      <Outlet />
    </BoundlessDashboardLayout>
  ),
});
