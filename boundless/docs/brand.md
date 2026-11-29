# Boundless brand guidelines

## Idea
"Boundless" is a horizon with no edge. The identity uses one motif: a **hairline that runs past both sides of the frame, with a small sun resting on it**. It appears as the logo mark, as the line under the home hero (the sun rises into place once), and in the favicon. Nothing else is decorative.

## Logo
- Mark: a 2px horizon line plus a filled circle (the sun) sitting on it. Files: `apps/web/public/favicon.svg`, `public/logo.svg`; the React version is `components/marketing/Logo.tsx`.
- Wordmark: "Boundless" in Bricolage Grotesque Bold, set next to the mark with a gap of 0.6 of the mark width.
- Clear space: half the mark's height on every side. Minimum mark size 16px.
- Do not: recolor the sun (it is always the `sun` token), rotate the mark, add outlines or gradients, or put the sun above the line.

## Color
Tokens live in `apps/web/src/app/globals.css` (single source). Dark "night" is the default; light "day" is available.

| Token | Dark | Light | Use |
|---|---|---|---|
| bg | 0B1020 | F6F7FB | Page background |
| surface | 121933 | FFFFFF | Panels, inputs |
| raised | 1B2446 | EDF0F9 | Hover, tabs, tooltips |
| line | 36426C | C5CDE5 | Decorative dividers |
| edge | 7885B6 | 7A85AA | Borders of controls (3:1 minimum) |
| ink | EAEEFB | 141A33 | Text |
| muted | A3AECD | 465278 | Secondary text |
| accent | 8FA2FF | 3F51D8 | Actions, links, focus |
| sun | FFC878 | 8A5A00 | The sun, "free" highlights |
| ok / warn / danger / info | see CSS | see CSS | State only, never decoration |

Rules: the accent is for things you can act on. Sun is used sparingly: the logo, the horizon and the "free for every server" block. State colors always come with an icon or text, never alone. Every text and background pair is checked for WCAG AA (4.5:1) and every control border for 3:1 by `src/test/contrast.test.ts`.

## Typography
- Display: Bricolage Grotesque (700), tight leading, balanced wrapping.
- Body: Public Sans (400 and 600), about 17px, line height 1.6, lines capped near 66 characters.
- Scale: seven fluid steps, `step--1` to `step-5` (see the preview page).

## Shape and motion
- Radius by role: controls 8px, panels 14px, sheets and dialogs 22px, pills fully round.
- Hairline borders instead of shadows; shadows only on floating layers (tooltip, modal, drawer, toast).
- Motion shows change (120 to 480 ms, ease-out). Reduced-motion users get none.

## Voice
Plain and specific. Say what the bot does and what it will not. Short sentences. No hype, no exclamation marks, no countdowns. Never mention plans, tiers or upgrades: every feature is free for every server, and limits are called "fair-use limits".

Terms: "server" (not "guild"), "module" for a feature with a switch, "request" for a dashboard change waiting for the bot.

## Originality
All names, copy, shapes and colors are original to this project. Do not copy another bot's logo, palette, mascot or text.
