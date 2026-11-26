---
title: "Controlling loops with break and continue"
module: KM-02
section: KM-02-S27
components:
  - KM-02-KT05-KT0507
  - KM-02-KT05-KT0511
  - KM-02-KT05-KT0512
  - KM-02-KT09-KT0906
  - KM-02-KT09-KT0907
estimated_minutes: 8
outcomes:
  - "Use break to leave a loop early."
  - "Use continue to skip to the next iteration."
  - "Use break and continue with if statements while looping through an array."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.5, p.15 (KM-02-KT05): KT0507, KT0511, KT0512"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT05 Iteration (Loops), Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT05 Iteration (Loops), Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0501"
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.9, pp.16-17 (KM-02-KT09): KT0906, KT0907"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT09 Conditional Statements for Control Flow, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT09 Conditional Statements for Control Flow, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0901"
status: draft
audio_script: |
  This section is about controlling a loop while it runs, using two keywords: break and continue.
  Normally a loop runs until its condition is false. Loop control lets you change that from the inside.
  Break exits the loop immediately. As soon as JavaScript meets break, it leaves the loop and carries on with the code after it. Use break when you have found what you were looking for, or when carrying on makes no sense. For example, stop searching once you find the learner you need.
  Continue is gentler. It skips the rest of the current pass and jumps straight to the next one. The loop is not finished, it just moves on. Use continue to skip values you do not want to process, such as an empty entry.
  Both are almost always used inside an if statement, because you only want to break or continue when a certain condition is met. That is why the curriculum lists them under both loops and conditional statements.
  Two tips. In a while loop, remember that continue skips the update too, so make sure the counter still changes before you use continue. And do not confuse this break with the break in a switch, which ends a case. The idea is similar: leave the structure now.
  Trace each loop on paper to be sure you know which values are printed.
video_outline:
  - "Show a loop with a break condition and highlight the pass where break runs and the loop stops."
  - "Show the same loop with continue instead and highlight the skipped pass."
  - "Show a loop over an array of marks that uses both together."
glossary_terms:
  - loop control
  - break
  - continue
---
# Controlling loops with break and continue

**After this section you will be able to:**

- Use break to leave a loop early.
- Use continue to skip to the next iteration.
- Use break and continue with if statements while looping through an array.

## Controlling a loop

Normally a loop runs until its condition is `false`. **Loop control** lets you change that from the inside, with two keywords: `break` and `continue`.

## break

`break` **exits the loop immediately**. JavaScript leaves the loop and carries on with the code after it.

```js
for (let i = 0; i < 10; i++) {
  if (i === 3) {
    break;
  }
  console.log(i);
}
```

Output: `0`, `1`, `2`, each on its own line. When `i` reaches `3`, `break` stops the loop, so `3` is never printed.

Use `break` when you have found what you were looking for, or when carrying on makes no sense.

## continue

`continue` **skips the rest of the current pass** and moves on to the next one. The loop is not finished.

```js
for (let i = 0; i < 5; i++) {
  if (i === 2) {
    continue;
  }
  console.log(i);
}
```

Output: `0`, `1`, `3`, `4`, each on its own line. When `i` is `2`, `continue` skips the print, and the loop carries on with `3`.

Use `continue` to skip values you do not want to process.

## Using both with an array

Both keywords are almost always used inside an `if` statement, because you only want to break or continue when a condition is met. That is why the curriculum lists them under both loops and conditional statements.

```js
const marks = [55, 0, 72, 40, 90];

for (const mark of marks) {
  if (mark === 0) {
    continue; // skip absent learners
  }
  if (mark < 50) {
    console.log("Stop at failing mark " + mark);
    break;
  }
  console.log("OK " + mark);
}
```

Output:

```
OK 55
OK 72
Stop at failing mark 40
```

The `0` is skipped. The loop stops at `40`, so `90` is never reached.

## Two cautions

- In a `while` loop, `continue` skips the rest of the pass, including the update. Make sure the counter still changes before you use it, or the loop may never end.
- The `break` in a `switch` (section 18) is a similar idea: it leaves the `switch`.

<!-- ADDED - needs subject-matter check: the caution about continue skipping the update in a while loop. -->

## Summary

- `break` exits the loop immediately.
- `continue` skips the rest of the current pass and goes to the next one.
- Both are usually used inside an `if` statement.
