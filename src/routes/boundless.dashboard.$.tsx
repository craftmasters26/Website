import { createFileRoute, redirect } from "@tanstack/react-router";

// /boundless/dashboard/<anything> goes to the same page of the full dashboard.
export const Route = createFileRoute("/boundless/dashboard/$")({
  beforeLoad: ({ params }) => {
    const rest = (params._splat ?? "").split("/").filter((p) => p && p !== "." && p !== "..").map(encodeURIComponent).join("/");
    throw redirect({ href: `/boundless/en/dashboard${rest ? `/${rest}` : ""}` });
  },
});
