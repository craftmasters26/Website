import { createFileRoute } from "@tanstack/react-router";
import { seo } from "@/lib/seo";
import { BPage } from "@/components/boundless/bits";
import { Field, Honeypot, Sent, useIntake } from "@/components/boundless/intake-form";
import { BOUNDLESS_SERVER_INVITE } from "@/lib/site";

export const Route = createFileRoute("/boundless/contact")({
  head: () =>
    seo({
      title: "Contact · Boundless Bot",
      description: "Get in touch about Boundless Bot: questions, bugs, feature ideas, partnerships and business enquiries.",
      path: "/boundless/contact",
    }),
  component: Page,
});

const TOPICS = ["Question about the bot", "Bug report", "Feature idea", "Partnership", "Business enquiry", "Something else"];

function ContactForm() {
  const { state, error, submit } = useIntake("/api/boundless/contact");
  if (state === "sent") {
    return <Sent title="Message sent." body="Thanks. We read every message and reply by email." />;
  }
  return (
    <form onSubmit={submit} className="grid gap-4 rounded-xl border border-line-bright bg-void-raised p-5 sm:p-7">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name">
          <input name="name" required maxLength={80} autoComplete="name" className="field" />
        </Field>
        <Field label="Email">
          <input name="email" type="email" required maxLength={120} autoComplete="email" className="field" />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Topic">
          <select name="topic" className="field" defaultValue={TOPICS[0]}>
            {TOPICS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Field label="Server ID (optional)" hint="17 to 20 digits. Helps us look into server-specific problems.">
          <input name="serverId" inputMode="numeric" maxLength={20} pattern="\d{17,20}|" className="field" />
        </Field>
      </div>
      <Field label="Message">
        <textarea name="message" required minLength={10} maxLength={1500} rows={6} className="field" />
      </Field>
      <Honeypot />
      {state === "error" ? (
        <p role="alert" className="text-sm font-semibold text-[#b42318]">
          {error}
        </p>
      ) : null}
      <div>
        <button type="submit" className="btn btn-fill w-full sm:w-auto" disabled={state === "sending"} aria-busy={state === "sending"}>
          {state === "sending" ? "Sending…" : "Send message"}
        </button>
      </div>
    </form>
  );
}

function Page() {
  return (
    <BPage
      eyebrow="Boundless Bot"
      title="Contact us"
      intro="For quick help, our Discord server is the fastest route. For anything else, send us a message here."
      narrow
    >
      <div className="grid gap-8">
        <div className="rounded-xl border border-line-bright bg-void-raised p-5 sm:p-7">
          <h2 className="font-serif text-[22px] text-bone">Need help right now?</h2>
          <p className="mt-1 mb-4 text-[15px] text-bone-dim">Staff and the community answer in the support server.</p>
          <a href={BOUNDLESS_SERVER_INVITE} className="btn btn-outline" target="_blank" rel="noreferrer">
            Join the Discord server
          </a>
        </div>
        <ContactForm />
      </div>
    </BPage>
  );
}
