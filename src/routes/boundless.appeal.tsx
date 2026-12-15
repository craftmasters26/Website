import { createFileRoute } from "@tanstack/react-router";
import { seo } from "@/lib/seo";
import { en } from "@/lib/boundless/copy";
import { BPage } from "@/components/boundless/bits";
import { Field, Honeypot, Sent, useIntake } from "@/components/boundless/intake-form";

const A = en.pages.appeal;

export const Route = createFileRoute("/boundless/appeal")({
  head: () => seo({ title: `${A.title} · Boundless Bot`, description: A.intro, path: "/boundless/appeal" }),
  component: Page,
});

function AppealForm() {
  const { state, error, bad, submit } = useIntake("/api/boundless/appeal");
  if (state === "sent") return <Sent title={A.sent} body={A.sentBody} />;
  return (
    <form onSubmit={submit} className="grid gap-4 rounded-xl border border-line-bright bg-void-raised p-5 sm:p-7">
      <Field label={A.fields.userId} hint={bad.userId ? A.errors.userId : A.fields.userIdHint} bad={bad.userId}>
        <input name="userId" required inputMode="numeric" maxLength={20} pattern="\d{17,20}" className="field" />
      </Field>
      <Field label={A.fields.serverId} hint={bad.serverId ? A.errors.server : undefined} bad={bad.serverId}>
        <input name="serverId" inputMode="numeric" maxLength={20} pattern="\d{17,20}|" className="field" />
      </Field>
      <Field label="How can we reach you? (optional)" hint="A Discord name or an email. Only staff can read it.">
        <input name="contact" maxLength={120} className="field" />
      </Field>
      <Field label={A.fields.reason} hint={bad.reason ? A.errors.reason : A.fields.reasonHint} bad={bad.reason}>
        <textarea name="reason" required minLength={30} maxLength={2000} rows={7} className="field" />
      </Field>
      <Honeypot />
      {state === "error" ? (
        <p role="alert" className="text-sm font-semibold text-[#b42318]">
          {error}
        </p>
      ) : null}
      <div>
        <button type="submit" className="btn btn-fill w-full sm:w-auto" disabled={state === "sending"} aria-busy={state === "sending"}>
          {state === "sending" ? `${A.fields.sending}…` : A.fields.submit}
        </button>
      </div>
    </form>
  );
}

function Page() {
  return (
    <BPage eyebrow="Boundless Bot" title={A.title} intro={A.intro} narrow>
      <AppealForm />
    </BPage>
  );
}
