import { BASE_PATH } from '@/lib/basePath';
export default function NotFound() {
  // Rendered inside the language layout. The copy is language-neutral enough to work before the locale is known.
  return (
    <div className="mx-auto max-w-page px-5 py-24">
      <h1 className="text-step-4">404</h1>
      <p className="mt-4 max-w-prose text-step-1 text-muted">This page does not exist or has moved. Cette page n&apos;existe pas. Esta página no existe. Diese Seite existiert nicht.</p>
      <p className="mt-6"><a href={`${BASE_PATH}/`} className="font-semibold underline underline-offset-4">Boundless</a></p>
    </div>
  );
}
