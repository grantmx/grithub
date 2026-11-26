---
title: "Immediately invoked function expressions (IIFE)"
module: KM-02
section: KM-02-S41
components:
  - KM-02-KT11-KT1108
estimated_minutes: 5
outcomes:
  - "Explain what an immediately invoked function expression (IIFE) is."
  - "Write an IIFE."
  - "Explain why an IIFE keeps variables private."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.11, p.17 (KM-02-KT11): KT1108"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT11 Advanced Functions in JavaScript, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT11 Advanced Functions in JavaScript, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC1101"
status: draft
audio_script: |
  This final section is about the IIFE, pronounced iffy, which stands for immediately invoked function expression. It is a function that runs as soon as it is defined.
  Let us build it up. Start with a normal function expression. Wrap the whole function in brackets. Then add a second pair of brackets straight after it. The first brackets turn the function into an expression, and the second pair calls it immediately. So the whole thing runs once, right where it is written, and you do not need to give the function a name or call it later.
  You can also write an IIFE with an arrow function, and you can pass arguments into the final brackets, which become the parameters.
  Why use one? The main reason is scope. Everything declared inside an IIFE is local to it, so none of it becomes a global variable. That keeps the rest of the program clean and avoids name conflicts. This is useful for setup code that should run once, and it was a very common pattern in older JavaScript, before other tools for organising code existed.
  You can prove the privacy for yourself. Declare a variable inside the IIFE, and try to use it outside. It is not there.
  That brings us to the end of the module. You now have all the building blocks of programming with JavaScript: syntax, variables, data types, operators, decisions, arrays, loops and functions.
glossary_terms:
  - IIFE
---
# Immediately invoked function expressions (IIFE)

**After this section you will be able to:**

- Explain what an immediately invoked function expression (IIFE) is.
- Write an IIFE.
- Explain why an IIFE keeps variables private.

## A function that runs at once

An **immediately invoked function expression**, or **IIFE**, is a function that runs as soon as it is defined. It is pronounced "iffy".

You build it in two steps:

1. Write a function expression and wrap it in brackets.
2. Add a second pair of brackets straight after it, which calls it.

```js
(function () {
  console.log("IIFE running");
})();
```

The first brackets turn the function into an expression. The second pair `()` calls it at once. It runs once, right where it is written, and it needs no name.

## Arrow function IIFE and arguments

You can use an arrow function, and you can pass arguments in the final brackets:

```js
(() => {
  console.log("Arrow IIFE running");
})();

(function (learnerName) {
  console.log("Hello, " + learnerName);
})("Thandi");
```

The second one prints `Hello, Thandi`.

## Why use an IIFE?

The main reason is **scope**. Everything declared inside an IIFE is local to it, so none of it becomes a global variable. This keeps the rest of the program clean and avoids name conflicts.

```js
(function () {
  const secret = "hidden";
  console.log("Inside: " + secret); // Inside: hidden
})();

console.log(typeof secret);         // undefined
```

The variable `secret` does not exist outside the IIFE.

<!-- ADDED - needs subject-matter check: the explanation of why IIFEs are used (private scope, one-time setup). The learner guide defines an IIFE as a function that runs as soon as it is defined. -->

## You have finished KM-02

You now have the building blocks of programming with JavaScript: syntax, variables, data types, operators, decisions, arrays, loops and functions. The practical module PM-02 asks you to use these skills in code.

## Summary

- An IIFE is a function expression wrapped in brackets and called straight away with `()`.
- It runs once, where it is written, and needs no name.
- Variables inside an IIFE are private. They do not become global.
