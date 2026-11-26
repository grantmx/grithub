---
title: "Making decisions with if, if...else and else if"
module: KM-02
section: KM-02-S16
components:
  - KM-02-KT09-KT0901
  - KM-02-KT09-KT0902
  - KM-02-KT09-KT0903
  - KM-02-KT09-KT0904
  - KM-02-KT09-KT0910
estimated_minutes: 8
outcomes:
  - "Explain what a conditional statement is and why programs need them."
  - "Write if, if...else and else if statements."
  - "Predict which block of code runs for a given value."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.9, pp.16-17 (KM-02-KT09): KT0901, KT0902, KT0903, KT0904, KT0910"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT09 Conditional Statements for Control Flow, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT09 Conditional Statements for Control Flow, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0901"
status: draft
audio_script: |
  This section is about decisions. A conditional statement lets your program run code only when a condition is true. They are essential for handling logic, user input and different paths through a program.
  Start with if. You write the word if, then a condition in brackets, then the code to run inside curly braces. The code inside the braces is called a block, and it only runs when the condition is true. For example, if the temperature is above thirty, print it is hot.
  Next, if else. This gives the program an alternative path. If the condition is true, the first block runs. If it is false, the else block runs instead. One or the other always runs. A pass or fail check is a perfect example.
  Third, else if. When there are more than two outcomes, you can chain conditions. JavaScript checks them from top to bottom. As soon as it finds one that is true, it runs that block and skips the rest. If none is true, the final else block runs, if you wrote one.
  Because of this, order matters. Put the most specific condition first. If you test for fifty or more before seventy-five or more, everyone who passes will be told pass, even a distinction.
  Remember to use curly braces and indent the code inside them, so the structure is easy to see.
glossary_terms:
  - conditional statement
  - condition
  - block
  - else if
---
# Making decisions with if, if...else and else if

**After this section you will be able to:**

- Explain what a conditional statement is and why programs need them.
- Write if, if...else and else if statements.
- Predict which block of code runs for a given value.

## Making decisions

A **conditional statement** runs code only when a **condition** is true. Conditional statements are essential for handling logic, user input and different paths through a program.

## if

An `if` statement runs a **block** of code only if its condition is `true`. A block is the code inside curly braces `{ }`.

```js
let temperature = 34;

if (temperature > 30) {
  console.log("It's hot!");
}
```

Output: `It's hot!`

If the condition is `false`, the block is skipped.

## if...else

`else` gives an alternative path. If the condition is `true`, the `if` block runs. If it is `false`, the `else` block runs. One or the other always runs.

```js
let score = 45;

if (score >= 50) {
  console.log("Pass");
} else {
  console.log("Fail");
}
```

Output: `Fail`

## else if

<!-- ADDED - needs subject-matter check: the whole else if subsection. The curriculum lists "Else...if" (KT0910), but neither the learner guide nor the facilitator guide teaches it. -->

When there are more than two outcomes, you can chain conditions with `else if`. JavaScript checks them from the top down. It runs the block for the first condition that is `true` and skips the rest. If none is `true`, the final `else` block runs.

```js
let mark = 68;

if (mark >= 75) {
  console.log("Distinction");
} else if (mark >= 50) {
  console.log("Pass");
} else {
  console.log("Fail");
}
```

Output: `Pass`

**Order matters.** If you test `mark >= 50` first, a mark of 80 is told "Pass", because the first true condition wins and the rest are skipped. Put the most specific condition first.

## Good habits

- Always use curly braces around the block.
- Indent the code inside the braces, so the structure is easy to see.
- Make each condition a clear question that gives `true` or `false`.

## Summary

- `if` runs a block when its condition is `true`.
- `if...else` gives an alternative block for when the condition is `false`.
- `else if` chains more conditions. The first `true` condition runs and the rest are skipped, so order matters.
