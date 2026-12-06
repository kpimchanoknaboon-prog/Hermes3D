/**
 * Prompt for the 3D words in the office (names, bubbles, notes), so they
 * match the page's UI (AO, 5 Dec 2026). Troika (drei's <Text>) takes one
 * font file, so each weight is one .woff holding both the Thai and the
 * Latin cut of @fontsource/prompt, merged with fontTools (OFL, see OFL.txt
 * beside them). Troika cannot read .woff2. Anything not in it (emoji)
 * falls back to Troika's own fonts.
 */

/** Body text: chat lines, task rows. */
export const PROMPT_3D_REGULAR = "/fonts/prompt/prompt-thai-latin-400.woff";
/** Small emphasis. */
export const PROMPT_3D_MEDIUM = "/fonts/prompt/prompt-thai-latin-500.woff";
/** Names and headings. */
export const PROMPT_3D_SEMIBOLD = "/fonts/prompt/prompt-thai-latin-600.woff";
