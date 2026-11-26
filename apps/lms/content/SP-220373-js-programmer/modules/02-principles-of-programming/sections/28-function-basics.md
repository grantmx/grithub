---
title: "Functions: what they are, declaring and calling"
module: KM-02
section: KM-02-S28
components:
  - KM-02-KT03-KT0301
  - KM-02-KT03-KT0304
  - KM-02-KT03-KT0305
estimated_minutes: 7
outcomes:
  - "Explain what a function is and why programs use functions."
  - "Declare a function."
  - "Call a function."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.3, p.14 (KM-02-KT03): KT0301, KT0304, KT0305"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT03 Functions, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT03 Functions, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0301"
status: draft
audio_script: |
  This section introduces functions, the main way to organise and reuse code.
  A function is a block of code designed to perform a specific task. Instead of writing the same instructions again and again, you write them once, give them a name, and then run them whenever you need them. That keeps your code organised, reusable and easier to manage.
  There are two separate steps, and it is important to keep them apart.
  The first step is declaring the function, which means defining it. You write the keyword function, then the name, then a pair of brackets, then the code of the function inside curly braces. The code inside the braces is the function body. Declaring a function does not run it. It just teaches JavaScript what the name means.
  The second step is calling the function, which means running it. You write the name followed by brackets. Every time you call the function, the body runs. You can call it as many times as you like.
  A very common mistake is to declare a function and then wonder why nothing happens. The answer is that you never called it.
  Here is a nice discovery: you have been calling functions all along. Console dot log is a function, and so are Number and parseInt. They were declared for you, and you just call them.
  Choose function names that say what the function does, often starting with a verb.
glossary_terms:
  - function
  - function declaration
  - function body
  - call (a function)
---
# Functions: what they are, declaring and calling

**After this section you will be able to:**

- Explain what a function is and why programs use functions.
- Declare a function.
- Call a function.

## What is a function?

A **function** is a block of code designed to perform a task. Instead of writing the same instructions again and again, you write them once, give them a name, and run them whenever you need them. This keeps code organised, reusable and easier to manage.

There are two separate steps: **declaring** the function, and **calling** it.

## Declaring a function

To **declare** a function means to define it. You write:

- the keyword `function`,
- the function's name,
- a pair of brackets `()`,
- the code to run inside curly braces `{ }`. This is the **function body**.

```js
function greet() {
  console.log("Hello, learner!");
}
```

Declaring a function does **not** run it. It only teaches JavaScript what the name means.

## Calling a function

To **call** a function means to run it. Write the name followed by brackets.

```js
function greet() {
  console.log("Hello, learner!");
}

greet();
greet();
```

Output: `Hello, learner!` is printed twice, once for each call.

You can call a function as many times as you like. That is what makes functions reusable.

## A common mistake

If you declare a function but never call it, nothing happens.

```js
function greet() {
  console.log("Hello, learner!");
}
// Nothing is printed. The function was never called.
```

## You have been calling functions already

`console.log()`, `Number()` and `parseInt()` are all functions. Someone else declared them for you, and you call them by writing their name and brackets.

<!-- ADDED - needs subject-matter check: console.log, Number and parseInt are examples of built-in functions already used in this module. -->

Choose a name that says what the function does, often starting with a verb, such as `greet` or `calculateTotal`.

<!-- ADDED - needs subject-matter check: the advice to start function names with a verb. -->

## Summary

- A function is a reusable block of code that performs a task.
- Declare a function with `function name() { ... }`. Declaring does not run it.
- Call a function with `name();` to run it. You can call it many times.
