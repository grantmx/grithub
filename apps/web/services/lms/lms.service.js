import { cacheTag, cacheLife } from 'next/cache'

/**
 * GRIT Learn (apps/lms) integration: program cards on the home and programs
 * pages are rendered from the LMS's public course feed (GET /api/public/courses).
 * Only published courses are in the feed; enrolment and payment happen on the LMS.
 */

export const LMS_URL = (process.env.LMS_URL || 'https://learn.grithub.org.za').replace(/\/+$/, '')

/** The LMS course catalogue (all published courses). */
export const LMS_CATALOGUE_URL = `${LMS_URL}/learn/courses`


/**
 * Published LMS courses, in catalogue order (topic order, then title).
 * Never throws: if the LMS can't be reached the course sections are hidden.
 * @returns {Promise<Array<{
 *   id: string, title: string, summary: string|null, kind: 'accredited'|'short_course',
 *   nqfLevel: number|null, credits?: number|null, durationDays?: number|null,
 *   studyMinutes?: number, priceLabel: string|null, url: string,
 *   coverUrl: string|null, coverAlt: string|null, createdAt: string, topics: string[]
 * }>>}
 */

export async function getLmsCourses() {
    "use cache"

    cacheTag('lms-courses')
    cacheLife('hours')

    try {
        const res = await fetch(`${LMS_URL}/api/public/courses`, {
            headers: { accept: 'application/json' },
            signal: AbortSignal.timeout(8000),
        })

        if (!res.ok) throw new Error(`status ${res.status}`)

        const data = await res.json()
        return Array.isArray(data?.courses) ? data.courses : []

    } catch (e) {
        console.error(`[lms] course feed unavailable: ${e.message}`)
        return []
    }
}



/**
 * The newest published courses, like the LMS home page's "Featured courses".
 * @param {number} limit
 */

export async function getFeaturedLmsCourses(limit = 3) {
    const courses = await getLmsCourses()

    return [...courses]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.title.localeCompare(b.title))
        .slice(0, limit)
}



/**
 * A course page link, tagged so the LMS can tell visits came from the website.
 * @param {string} url
 * @param {string} medium e.g. "home" or "programs"
 */

export function lmsLink(url, medium) {
    const u = new URL(url)
    u.searchParams.set('utm_source', 'grithub.org.za')
    u.searchParams.set('utm_medium', medium)
    return u.toString()
}
