import { createFileRoute, redirect } from "@tanstack/react-router";

// One dashboard only: the full one lives in the Next.js app at /boundless/en/dashboard.
export const Route = createFileRoute("/boundless/dashboard/")({
  beforeLoad: () => {
    throw redirect({ href: "/boundless/en/dashboard" });
  },
});
