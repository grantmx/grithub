/**
 * Fundisa's welcome on a course home (design.md §14, 2026-12-13): a script an
 * SDP admin writes per course in Admin → Courses, recorded with ElevenLabs on
 * save. No script = no welcome. Pure helpers shared by the server, the edit
 * form and the pages.
 */

/** Longest welcome script: about 90 seconds spoken. */
export const WELCOME_MAX = 1500;

/** ElevenLabs speaks about 15 characters a second (the 92 s intro was ~1,400). */
export const CHARS_PER_SECOND = 15;

/** Rough spoken length of a script, for the edit form's hint. */
export function estimateSpokenSeconds(chars: number): number {
  return chars <= 0 ? 0 : Math.max(1, Math.round(chars / CHARS_PER_SECOND));
}

/** Where a course's welcome is served; `version` changes whenever the recording does. */
export const courseWelcomePath = (id: string, version: string) =>
  `/learn/courses/${id}/welcome?v=${encodeURIComponent(version)}`;

/** The content hash in a welcome's storage key (course-welcome/<id>/<hash>.mp3). */
export function welcomeVersion(key: string): string {
  return key.slice(key.lastIndexOf("/") + 1).replace(/\.mp3$/, "");
}

/** Remembers on this device that the learner has played this course's welcome. */
export const welcomePlayedKey = (id: string) => `fundisa-welcome-played:${id}`;

/** Script text as stored: Windows line ends and outer space removed. */
export function cleanWelcomeScript(raw: string): string {
  return raw.replace(/\r\n?/g, "\n").trim();
}
