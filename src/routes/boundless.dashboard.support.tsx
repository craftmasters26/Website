import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/boundless/dashboard-layout";

export const Route = createFileRoute("/boundless/dashboard/support")({
  component: () => (
    <>
      <PageHeader title="Support and appeals" description="Reach the team or contest a decision." />
      <div className="flex flex-col gap-3 sm:flex-row">
        <Link to="/boundless/contact" className="btn btn-fill">Contact support</Link>
        <Link to="/boundless/appeal" className="btn btn-outline">Submit an appeal</Link>
      </div>
    </>
  ),
});
