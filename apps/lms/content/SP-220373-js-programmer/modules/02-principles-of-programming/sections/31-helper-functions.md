---
title: "Helper functions and functions calling functions"
module: KM-02
section: KM-02-S31
components:
  - KM-02-KT03-KT0303
  - KM-02-KT03-KT0309
estimated_minutes: 6
outcomes:
  - "Explain what a helper function is."
  - "Write a function that calls another function."
  - "Explain why breaking a task into small functions helps."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.3, p.14 (KM-02-KT03): KT0303, KT0309"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT03 Functions, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT03 Functions, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0301"
status: draft
audio_script: |
  This section is about building bigger programs out of small functions.
  A helper function is a small function that supports a larger function by performing a subtask. Instead of one long function that does everything, you break the task into steps, give each step its own small function, and then have a main function call the helpers.
  Think of calculating the length of a diagonal using two squared values. First you write a helper called square that returns a number multiplied by itself. Then you write a second function that calls square twice and adds the results. The second function does not need to know how squaring works. It just calls the helper.
  The same idea works for text. One function builds a full name from a first name and a last name. A second function calls it to create a greeting.
  This approach has clear benefits. It promotes modular design and readability, because each function has one job and a clear name. It lets you reuse a helper in many places. And it makes bugs easier to find, because you can test each small function on its own.
  Notice what happens when one function calls another: JavaScript pauses the first function, runs the second one to completion, takes the returned value, and then carries on with the first.
  When you write functions, ask yourself whether part of the job could be its own helper.
glossary_terms:
  - helper function
---
# Helper functions and functions calling functions

**After this section you will be able to:**

- Explain what a helper function is.
- Write a function that calls another function.
- Explain why breaking a task into small functions helps.

## Small functions that work together

A **helper function** is a small function that supports a larger function by performing a subtask. Instead of one long function that does everything, you break the task into steps, give each step its own function, and let the main function call the helpers.

Functions can call other functions.

## Example: squares

```js
function square(n) {
  return n * n;
}

function sumOfSquares(a, b) {
  return square(a) + square(b);
}

console.log(sumOfSquares(3, 4)); // 25
```

`sumOfSquares` does not need to know how squaring works. It just calls the helper `square`. Here, `square(3)` is `9`, `square(4)` is `16`, and `9 + 16` is `25`.

## Example: text

```js
function fullName(first, last) {
  return first + " " + last;
}

function greet(first, last) {
  console.log("Hello, " + fullName(first, last));
}

greet("Thandi", "Mokoena"); // Hello, Thandi Mokoena
```

Here `fullName` is the helper, and `greet` calls it.

When one function calls another, JavaScript pauses the first function, runs the second one to the end, takes the value it returns, and then carries on with the first.

<!-- ADDED - needs subject-matter check: the description of how JavaScript pauses and resumes functions. -->

## Why use helper functions?

- **Readability:** each function has one job and a clear name.
- **Reuse:** you can use a helper in many places.
- **Easier fixing:** you can test each small function on its own.

<!-- ADDED - needs subject-matter check: the list of benefits beyond modular design and readability. -->

When you write a function, ask yourself: could part of this job be its own helper?

## Summary

- A helper function does a small subtask that supports a larger function.
- A function can call another function, and use the value it returns.
- Small functions make code more readable, reusable and easier to fix.
