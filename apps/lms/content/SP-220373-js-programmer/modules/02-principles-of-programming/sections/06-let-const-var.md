---
title: "Declaring variables with let, const and var"
module: KM-02
section: KM-02-S06
components:
  - KM-02-KT02-KT0204
estimated_minutes: 8
outcomes:
  - "Declare variables using let, const and var."
  - "Explain how let, const and var differ."
  - "Say why var is generally avoided in modern JavaScript."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.2, pp.13-14 (KM-02-KT02): KT0204"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT02 JavaScript Variables, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT02 JavaScript Variables, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0201"
status: draft
audio_script: |
  This section is about the three keywords you can use to declare a variable: let, const and var. Declaring a variable simply means creating it.
  Start with let. It was introduced in ES6, the 2015 update to JavaScript. A variable created with let can be given a new value later, which we call reassigning. But you cannot declare the same name twice in the same scope, and JavaScript will report an error if you try. Let is block-scoped, which means it only exists inside the curly braces where you create it. You will explore this properly in the scope sections.
  Next, const, short for constant. A const must be given a value at the moment you create it, and it cannot be reassigned afterwards. If you try, JavaScript reports an error. Const is also block-scoped. Use it for values that should not change, like a tax rate or a course name.
  Then var, the traditional way. A var can be reassigned and it can even be declared twice. It is function-scoped, not block-scoped. And it has an odd behaviour called hoisting, where you can use the variable before the line that declares it and get undefined instead of an error. This surprises people, and it is why var is generally avoided in modern JavaScript.
  In practice, choose const when the value will not change, let when it will, and leave var for reading older code.
glossary_terms:
  - declare
  - initialise
  - let
  - const
  - var
  - hoisting
---
# Declaring variables with let, const and var

**After this section you will be able to:**

- Declare variables using let, const and var.
- Explain how let, const and var differ.
- Say why var is generally avoided in modern JavaScript.

## Three ways to declare a variable

To **declare** a variable means to create it. JavaScript gives you three keywords for this: `let`, `const` and `var`.

## let

`let` was introduced in a 2015 update to JavaScript known as ES6. A variable created with `let` can be given a new value, but you cannot declare the same name twice in the same scope. A `let` variable is **block-scoped**, so it only exists inside the curly braces where it is created. Scope is explained fully later in this module.

```js
let city = "George";
city = "Mossel Bay";    // allowed: the value is replaced

console.log(city);      // Mossel Bay
```

```js
let total = 5;
let total = 10; // SyntaxError: total has already been declared
```

## const

`const` creates a constant. It must be given a value when it is created (we say it must be **initialised**), and it cannot be reassigned afterwards. It is also block-scoped.

```js
const country = "South Africa";
country = "Namibia"; // TypeError: assignment to a constant variable
```

```js
const rate; // SyntaxError: a const must be given a value
```

## var

`var` is the traditional way to declare a variable. It can be reassigned and redeclared. It is **function-scoped** instead of block-scoped.

```js
var count = 1;
var count = 2;

console.log(count); // 2
```

`var` also has a surprising behaviour called **hoisting**. You can use the variable before the line that declares it, and you get `undefined` instead of an error.

```js
console.log(items); // undefined
var items = 5;
```

<!-- ADDED - needs subject-matter check: the explanation of hoisting. The sources only say that var is generally avoided because of hoisting issues. -->

For this reason, `var` is generally avoided in modern JavaScript. You will still see it in older code.

## Comparing the three

| Keyword | Can be reassigned? | Can be redeclared in the same scope? | Scope |
|---|---|---|---|
| `let` | Yes | No | Block |
| `const` | No | No | Block |
| `var` | Yes | Yes | Function |

A sensible habit is to use `const` when a value will not change, `let` when it will, and `var` only when reading older code.

<!-- ADDED - needs subject-matter check: the advice to use const by default. -->

## Summary

- `let` creates a variable that can be reassigned but not redeclared in the same scope.
- `const` creates a constant that must be given a value and cannot be reassigned.
- `var` is the older keyword. It is function-scoped, can be redeclared, and has hoisting problems, so it is generally avoided.
