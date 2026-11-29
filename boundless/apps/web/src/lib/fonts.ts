import { Bricolage_Grotesque, Public_Sans } from 'next/font/google';

/** Display: Bricolage Grotesque (optical-size grotesque with a lot of character at large sizes). Body: Public Sans (plain, readable at length). */
export const display = Bricolage_Grotesque({ subsets: ['latin', 'latin-ext'], variable: '--font-display', display: 'swap' });
export const body = Public_Sans({ subsets: ['latin', 'latin-ext'], variable: '--font-body', display: 'swap' });
