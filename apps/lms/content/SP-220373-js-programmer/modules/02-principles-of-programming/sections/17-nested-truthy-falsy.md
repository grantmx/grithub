---
title: "Nested ifs and truthy and falsy values"
module: KM-02
section: KM-02-S17
components:
  - KM-02-KT09-KT0905
  - KM-02-KT09-KT0908
  - KM-02-KT09-KT0909
estimated_minutes: 8
outcomes:
  - "Write a nested if statement and predict its result."
  - "List the falsy values and say which values are truthy."
  - "Use || to assign a default value."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.9, pp.16-17 (KM-02-KT09): KT0905, KT0908, KT0909"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT09 Conditional Statements for Control Flow, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT09 Conditional Statements for Control Flow, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0901"
status: draft
audio_script: |
  This section has three ideas: nesting decisions, truthy and falsy values, and assigning a default value.
  A nested if is an if statement placed inside another. The inner decision is only reached when the outer condition is true. For example, first check whether a learner has passed with fifty or more, and only then check whether they achieved seventy-five or more for a distinction. Nesting handles more complex logic, but too many levels become hard to read, so use it carefully.
  Now truthy and falsy. When JavaScript uses a value in a condition, it treats it as true or false even if it is not a Boolean. Falsy values are false, zero, an empty string, null, undefined and NaN. Everything else is truthy. That includes non-empty strings, non-zero numbers and objects. A surprise to remember: the text zero in quotation marks is a non-empty string, so it is truthy.
  Third, truthy and falsy assignment. The OR operator returns the first truthy value it finds. This lets you write a default. Name equals input name OR Guest means that if the input name is empty, falsy, the name becomes Guest. If it contains a real name, that name is kept.
  One warning: the number zero is falsy, so using this pattern with a number that can legitimately be zero will replace it. Think about which values you want to allow.
glossary_terms:
  - nested if
  - truthy
  - falsy
  - short-circuit evaluation
---
# Nested ifs and truthy and falsy values

**After this section you will be able to:**

- Write a nested if statement and predict its result.
- List the falsy values and say which values are truthy.
- Use || to assign a default value.

## Nested if statements

A **nested if** is an `if` statement placed inside another. The inner `if` is only reached when the outer condition is `true`.

```js
let score = 60;

if (score >= 50) {
  if (score >= 75) {
    console.log("Distinction");
  } else {
    console.log("Pass");
  }
}
```

Output: `Pass`

Nesting handles more complex logic. Too many levels, however, make code hard to read, so use it with care.

## Truthy and falsy values

When JavaScript uses a value in a condition, it treats the value as `true` or `false`, even when it is not a Boolean.

- **Falsy** values: `false`, `0`, `""` (an empty string), `null`, `undefined` and `NaN`.
- **Truthy** values: everything else, including non-empty strings, non-zero numbers and objects.

```js
console.log(Boolean(0));      // false
console.log(Boolean(""));     // false
console.log(Boolean(NaN));    // false
console.log(Boolean("hello")); // true
console.log(Boolean(42));     // true
console.log(Boolean("0"));    // true
```

The last line surprises many beginners. `"0"` is text that is not empty, so it is truthy.

<!-- ADDED - needs subject-matter check: the "0" example. It follows from the rule that non-empty strings are truthy. -->

In an `if` statement, this means you can test a value directly:

```js
let nickname = "";

if (nickname) {
  console.log("Has a nickname");
} else {
  console.log("No nickname");
}
```

Output: `No nickname`

## Truthy and falsy assignment

The `||` operator returns the first truthy value it finds. You can use this to give a variable a default value:

```js
let inputName = "";
let name = inputName || "Guest";
console.log(name); // Guest

inputName = "Thandi";
name = inputName || "Guest";
console.log(name); // Thandi
```

This is called **short-circuit evaluation**. If `inputName` is falsy, the result is `"Guest"`. If it holds a real name, that name is kept.

A warning: `0` is falsy, so a number that can legitimately be `0` would be replaced by the default.

<!-- ADDED - needs subject-matter check: the warning that 0 is falsy and would be replaced by the default. -->

## Summary

- A nested `if` is an `if` inside another `if`. Use it with care.
- Falsy values are `false`, `0`, `""`, `null`, `undefined` and `NaN`. Everything else is truthy.
- `value || default` gives the default when the value is falsy.
