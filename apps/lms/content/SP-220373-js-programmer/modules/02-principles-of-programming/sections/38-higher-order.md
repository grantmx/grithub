---
title: "First-class and higher-order functions"
module: KM-02
section: KM-02-S38
components:
  - KM-02-KT11-KT1103
  - KM-02-KT11-KT1105
estimated_minutes: 8
outcomes:
  - "Explain what it means for functions to be first-class."
  - "Explain what a higher-order function is."
  - "Write a function that returns another function."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.11, p.17 (KM-02-KT11): KT1103, KT1105"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT11 Advanced Functions in JavaScript, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT11 Advanced Functions in JavaScript, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC1101"
status: draft
audio_script: |
  This section is about an idea that makes JavaScript very powerful: functions are values.
  In JavaScript, functions are first-class. That means a function is treated like any other value, such as a number or a piece of text. You can store a function in a variable, pass it to another function as an argument, and return it from a function. Remember assigning a function to a variable with a function expression? That was this idea in action.
  A higher-order function is a function that takes other functions as arguments, returns a function, or both. You have already used higher-order functions: map, filter and reduce all take a function as an argument. The next section looks closely at passing functions in. This section focuses on returning functions.
  Here is the classic example, a multiplier. You write a function called multiplier that takes a number called factor. Inside, it returns a new function, and that new function takes a number x and returns x times factor. When you call multiplier with two, you do not get a number back. You get a function that doubles whatever you give it. Store it in a variable called double, and calling double with five gives ten.
  Notice that the inner function remembers the value of factor, even after multiplier has finished. We call that a closure.
  Functions that make functions let you build flexible tools from a single piece of code.
glossary_terms:
  - first-class function
  - higher-order function
  - closure
---
# First-class and higher-order functions

**After this section you will be able to:**

- Explain what it means for functions to be first-class.
- Explain what a higher-order function is.
- Write a function that returns another function.

## Functions are values

In JavaScript, functions are **first-class**. That means a function is treated like any other value. You can:

- store it in a variable,
- pass it to another function as an argument,
- return it from a function.

```js
function greet() {
  return "Hi";
}

const sayHi = greet;       // store the function in another variable

console.log(sayHi());      // Hi
```

Notice that `greet` has no brackets here. Writing `greet` refers to the function itself. Writing `greet()` calls it.

## Higher-order functions

A **higher-order function** is a function that takes other functions as arguments, returns a function, or both.

You have already used some: `map`, `filter` and `reduce` all take a function as an argument. The next section looks at passing functions in. This section looks at **returning** functions.

## Functions that return functions

A function can generate and return another function.

```js
function multiplier(factor) {
  return function (x) {
    return x * factor;
  };
}

const double = multiplier(2);

console.log(double(5)); // 10
```

Notice what happens. `multiplier(2)` does not give a number. It gives back a **new function** that multiplies its input by `2`. We store it in `double`, and calling `double(5)` gives `10`.

You can make as many as you like from the same code:

```js
const triple = multiplier(3);

console.log(triple(4)); // 12
```

The inner function remembers the value of `factor`, even after `multiplier` has finished. This is called a **closure**.

<!-- ADDED - needs subject-matter check: the term closure and the explanation that the inner function remembers factor. -->

## Summary

- Functions are first-class: they can be stored in variables, passed as arguments and returned from functions.
- A higher-order function takes a function as an argument, returns a function, or both.
- A function that returns a function lets you build many similar tools from one piece of code.
