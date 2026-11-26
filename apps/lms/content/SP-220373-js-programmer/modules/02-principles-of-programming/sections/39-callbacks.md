---
title: "Callback functions"
module: KM-02
section: KM-02-S39
components:
  - KM-02-KT11-KT1104
estimated_minutes: 7
outcomes:
  - "Explain what a callback function is."
  - "Write a function that accepts a callback and calls it."
  - "Pass a function as a callback without calling it."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.11, p.17 (KM-02-KT11): KT1104"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT11 Advanced Functions in JavaScript, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT11 Advanced Functions in JavaScript, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC1101"
status: draft
audio_script: |
  This section is about callbacks, which are functions you hand to another function to be called later.
  A callback function is simply a function that is passed as an argument to another function, and that other function calls it at the right moment. The function that receives the callback decides when to run it, and what to give it.
  Here is the pattern from the course. A function called process takes some data and a callback. Inside, it calls the callback and passes the data in. So when you call process with the text Task and the function console dot log, process calls console dot log with Task, and Task is printed. You can pass any function you like, and process does something different each time, without changing its own code.
  This gives you flexibility. A loop helper can run any piece of code on each item, and the caller decides what the code does.
  You have already used callbacks. When you gave map or filter or forEach a function, that function was a callback.
  One thing to be careful about. When you pass a callback, you write just the function name, with no brackets. If you add brackets, you are calling the function right now and passing whatever it returns, which is almost never what you want.
  So think of a callback as saying: here is a function, call it when you are ready.
glossary_terms:
  - callback function
---
# Callback functions

**After this section you will be able to:**

- Explain what a callback function is.
- Write a function that accepts a callback and calls it.
- Pass a function as a callback without calling it.

## What is a callback?

A **callback function** is a function that is passed as an argument to another function. The other function calls it at the right moment. The function that receives the callback decides when to run it and what to give it.

```js
function process(data, callback) {
  callback(data);
}

process("Task", console.log); // Task
```

Here `process` receives the text `"Task"` and a function, `console.log`. Inside, it calls the callback with the data, so `Task` is printed.

You can pass any function you like. `process` does something different each time, without any change to its own code.

## A callback of your own

```js
function repeat(times, callback) {
  for (let i = 0; i < times; i++) {
    callback(i);
  }
}

repeat(3, i => console.log(i * 2));
```

Output: `0`, `2`, `4`, each on its own line.

Here `repeat` runs the callback three times. The caller decides what the callback does. This is what makes callbacks flexible.

## You have used callbacks already

When you gave `map`, `filter` or `forEach` a function, that function was a callback.

```js
const prices = [100, 250, 80];
const doubled = prices.map(p => p * 2);

console.log(doubled); // [200, 500, 160]
```

<!-- ADDED - needs subject-matter check: map, filter and forEach callbacks as examples of callbacks already used. -->

## Pass the function, do not call it

When you pass a callback, write just the function name. **Do not add brackets.**

```js
function greet() {
  return "Hi";
}

function run(callback) {
  console.log(callback());
}

run(greet);     // correct: passes the function itself
```

`run(greet())` would call `greet` right now and pass its **result**, the text `"Hi"`. `run` would then try to call a piece of text, which causes an error.

## Summary

- A callback is a function passed to another function, which calls it later.
- The receiving function decides when to call it, and what to pass in.
- Pass a callback by name without brackets, so that you pass the function and do not call it.
