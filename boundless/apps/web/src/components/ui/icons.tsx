import type { LucideIcon, LucideProps } from 'lucide-react';
import { TriangleAlert, ArrowLeft, ArrowRight, Check, ChevronDown, ChevronRight, Globe, Info, Lock, Menu, Moon, Search, Sun, X } from 'lucide-react';

/**
 * The dashboard's icon set is Lucide. These wrappers keep the names the rest of the app already imports and give every icon the
 * same default size, stroke and screen-reader behavior (decorative: hidden from assistive technology unless a label is passed).
 */
type P = Omit<LucideProps, 'ref'>;
const wrap = (Glyph: LucideIcon) => function Icon(p: P) { return <Glyph size={18} aria-hidden focusable="false" {...p} />; };

export const CheckIcon = wrap(Check);
export const CrossIcon = wrap(X);
export const LockIcon = wrap(Lock);
export const SearchIcon = wrap(Search);
export const MenuIcon = wrap(Menu);
export const SunIcon = wrap(Sun);
export const MoonIcon = wrap(Moon);
export const GlobeIcon = wrap(Globe);
export const ChevronIcon = wrap(ChevronRight);
export const ChevronDownIcon = wrap(ChevronDown);
export const ArrowLeftIcon = wrap(ArrowLeft);
export const ArrowRightIcon = wrap(ArrowRight);
export const InfoIcon = wrap(Info);
export const AlertIcon = wrap(TriangleAlert);
