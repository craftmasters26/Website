import { notFound } from 'next/navigation';

/** Any unknown path under a language shows the 404 page inside the site layout. */
export default function CatchAll() {
  notFound();
}
