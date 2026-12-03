/**
 * Languages for section narration (design decision 2026-12-03: English now,
 * stored per language so more can be added without code or schema changes).
 * GLOBAL reference data: the same for every tenant.
 *
 * To add a language: add it here, store its script in section_media_scripts
 * with that language code, and generate. ElevenLabs only speaks the text it is
 * given; it does not translate.
 */
export const AUDIO_LANGUAGES = {
  en: { label: "English", elevenLabsCode: "en" },
} as const satisfies Record<string, { label: string; elevenLabsCode: string }>;

export type AudioLanguage = keyof typeof AUDIO_LANGUAGES;

/** The language content packages are written in, and the one learners hear today. */
export const DEFAULT_AUDIO_LANGUAGE: AudioLanguage = "en";

export function isAudioLanguage(v: string): v is AudioLanguage {
  return Object.hasOwn(AUDIO_LANGUAGES, v);
}
