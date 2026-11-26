---
title: "Function declarations versus function expressions"
module: KM-02
section: KM-02-S30
components:
  - KM-02-KT03-KT0302
  - KM-02-KT03-KT0310
estimated_minutes: 6
outcomes:
  - "Write a function declaration and a function expression."
  - "Explain how they differ, including hoisting."
  - "Call a function stored in a variable."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.3, p.14 (KM-02-KT03): KT0302, KT0310"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT03 Functions, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT03 Functions, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0301"
status: draft
audio_script: |
  This section is about two ways to create a function, and why the difference between them matters.
  The first is the function declaration, which you already know. You write the function keyword, then a name, then the brackets and body.
  The second is the function expression. Here you create a function and assign it to a variable. You write const, the variable name, an equals sign, then the function keyword, the brackets and the body. The function itself usually has no name of its own, so it is called an anonymous function, and you call it using the name of the variable. Because it is an assignment, you finish the line with a semicolon.
  Both can be called in the same way, with the name and brackets. So where is the difference?
  The difference is hoisting. A function declaration is hoisted, which means JavaScript makes it available to the whole scope before the code runs. So you can call a declaration on a line above where you wrote it. A function expression is not available until the line that creates it has run. If you try to call it earlier, you get an error.
  So a good rule: define your functions before you use them, and then the difference will not cause problems.
  Function expressions become especially useful later in the module, when you pass functions around as values.
glossary_terms:
  - function expression
  - hoisting
  - anonymous function
---
# Function declarations versus function expressions

**After this section you will be able to:**

- Write a function declaration and a function expression.
- Explain how they differ, including hoisting.
- Call a function stored in a variable.

## Two ways to create a function

You already know the **function declaration**. There is a second way: the **function expression**.

## Function declaration

```js
function add(a, b) {
  return a + b;
}
```

## Function expression

In a **function expression**, you create a function and assign it to a variable.

```js
const add = function (a, b) {
  return a + b;
};

console.log(add(2, 3)); // 5
```

The function itself has no name. We call it an **anonymous function**, and you call it using the variable's name. Because it is an assignment, the line ends with a semicolon.

<!-- ADDED - needs subject-matter check: the term anonymous function. -->

Both are called in the same way: `add(2, 3)`.

## The difference: hoisting

A function declaration is **hoisted**. JavaScript makes it available before the code runs, so you can call it on a line **above** where it is written.

```js
console.log(square(4)); // 16

function square(n) {
  return n * n;
}
```

A function expression is **not** hoisted. It is not available until the line that creates it has run. Calling it earlier gives an error.

```js
console.log(cube(3)); // ReferenceError: cube cannot be used before it is defined

const cube = function (n) {
  return n * n * n;
};
```

<!-- ADDED - needs subject-matter check: the hoisting explanation for functions. The learner guide states that declarations are hoisted and expressions are not. -->

A good habit is to define your functions before you use them. Then the difference does not cause problems.

## Summary

- A function declaration uses the `function` keyword and a name. A function expression assigns a function to a variable.
- Both are called the same way, such as `add(2, 3)`.
- Declarations are hoisted, so they can be called before the line where they are written. Expressions cannot.
