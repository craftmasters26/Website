import { useState, type FormEvent, type ReactNode } from "react";

type State = "idle" | "sending" | "sent" | "error";

/** Shared submit logic for the Boundless Bot contact and appeal forms: JSON POST to our own /api/boundless/* routes. */
export function useIntake(endpoint: string) {
  const [state, setState] = useState<State>("idle");
  const [error, setError] = useState("");
  const [bad, setBad] = useState<Record<string, true>>({});

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState("sending");
    setBad({});
    const data = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; fields?: Record<string, true> };
      if (!res.ok || !json.ok) {
        if (json.fields) setBad(json.fields);
        throw new Error(json.error || "Something went wrong. Please try again.");
      }
      setState("sent");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setState("error");
    }
  }
  return { state, error, bad, submit };
}

export function Field({ label, hint, bad, children }: { label: string; hint?: string; bad?: boolean; children: ReactNode }) {
  return (
    <label className="grid gap-1.5 text-sm font-semibold text-bone">
      {label}
      {children}
      {hint ? <span className={`text-[12.5px] font-normal ${bad ? "text-[#b42318]" : "text-bone-faint"}`}>{hint}</span> : null}
    </label>
  );
}

/** Honeypot: real visitors never see or fill this. */
export function Honeypot() {
  return <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />;
}

export function Sent({ title, body }: { title: string; body: string }) {
  return (
    <div role="status" className="rounded-xl border border-line-bright bg-void-raised p-7">
      <h2 className="font-serif text-[24px] text-bone">{title}</h2>
      <p className="mt-2 text-bone-dim">{body}</p>
    </div>
  );
}
