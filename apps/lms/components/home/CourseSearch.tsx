import ui from "../ui.module.css";
import home from "./home.module.css";
import { SubmitButton } from "@/components/SubmitButton";

/**
 * Home's search and filter bar (design.md §14, 2026-12-03): a plain GET form
 * that opens Learn with the search and topic applied (/learn/courses?q=…&topic=…),
 * so Learn is the one results page and it works without JavaScript.
 */
export function CourseSearch({
  topics,
}: {
  topics: { value: string; name: string }[];
}) {
  return (
    <form
      action="/learn/courses"
      method="get"
      role="search"
      aria-label="Find a course"
      className={home.search}
    >
      <div className={ui.field}>
        <label htmlFor="course-q" className={ui.label}>
          Search courses
        </label>
        <input
          id="course-q"
          name="q"
          type="search"
          className={ui.input}
          placeholder=" "
          maxLength={100}
          autoComplete="off"
        />
      </div>
      <div className={ui.field}>
        <label htmlFor="course-topic" className={ui.label}>
          Topic
        </label>
        <select id="course-topic" name="topic" className={ui.select}>
          <option value="">All topics</option>
          {topics.map((t) => (
            <option key={t.value} value={t.value}>
              {t.name}
            </option>
          ))}
        </select>
      </div>
      <SubmitButton type="submit" className={ui.secondary}>
        Search
      </SubmitButton>
    </form>
  );
}
