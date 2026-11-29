import type { Block } from '@/lib/docs/content';

/** Inline `code` spans only. Text is always rendered as text, never as markup. */
export function Inline({ text }: { text: string }) {
  return <>{text.split(/(`[^`]+`)/g).map((part, i) => (part.startsWith('`') && part.endsWith('`') && part.length > 2 ? <code key={i} className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[0.9em]">{part.slice(1, -1)}</code> : <span key={i}>{part}</span>))}</>;
}

export function Blocks({ blocks }: { blocks: readonly Block[] }) {
  return (
    <div className="flex flex-col gap-4">
      {blocks.map((b, i) => {
        if (b.t === 'h') return <h2 key={i} className="mt-4 text-step-2">{b.text}</h2>;
        if (b.t === 'p') return <p key={i} className="text-muted"><Inline text={b.text} /></p>;
        if (b.t === 'note') return <p key={i} className="rounded-panel border border-line bg-surface-2 p-4"><Inline text={b.text} /></p>;
        const List = b.t === 'ol' ? 'ol' : 'ul';
        return <List key={i} className={`${b.t === 'ol' ? 'list-decimal' : 'list-disc'} flex flex-col gap-2 pl-6 text-muted marker:text-accent`}>{b.items.map((it) => (<li key={it}><Inline text={it} /></li>))}</List>;
      })}
    </div>
  );
}
