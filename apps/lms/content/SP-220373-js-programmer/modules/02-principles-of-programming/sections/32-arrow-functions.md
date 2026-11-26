---
title: "Arrow functions"
module: KM-02
section: KM-02-S32
components:
  - KM-02-KT03-KT0311
  - KM-02-KT03-KT0312
estimated_minutes: 7
outcomes:
  - "Write an arrow function."
  - "Write a concise body arrow function."
  - "Convert a function expression into an arrow function."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.3, p.14 (KM-02-KT03): KT0311, KT0312"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT03 Functions, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT03 Functions, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0301"
status: draft
audio_script: |
  This section introduces arrow functions, a shorter way to write function expressions.
  Arrow functions were introduced in ES6. Instead of the function keyword, you use an arrow, an equals sign followed by a greater-than sign. The pieces are the parameters in brackets, then the arrow, then the body in curly braces. You store the function in a variable, just like any other function expression.
  So a function that adds two numbers looks like this: const add equals a, b in brackets, arrow, curly braces with a return statement. You call it exactly the same way: add of two and three.
  Now the concise body. When the function body is just a single expression, and you want to return its value, you can leave out the curly braces and the return keyword. The value of the expression is returned automatically. So const square equals x arrow x times x is a complete function.
  The brackets around the parameters follow simple rules. With no parameters you must write empty brackets. With exactly one parameter, the brackets are optional. With two or more, you must use brackets.
  Arrow functions are popular because they are short, and you will see them everywhere in modern JavaScript, for example with array methods like map and filter, which come next.
  Practise by converting a function expression into an arrow function, step by step.
glossary_terms:
  - arrow function
  - concise body
---
# Arrow functions

**After this section you will be able to:**

- Write an arrow function.
- Write a concise body arrow function.
- Convert a function expression into an arrow function.

## Arrow functions

An **arrow function** is a shorter way to write a function expression. It was introduced in ES6. Instead of the `function` keyword, it uses an arrow `=>`.

```js
const greet = () => {
  console.log("Hello!");
};

greet(); // prints Hello!
```

The pieces are: the parameters in brackets, then `=>`, then the body in curly braces. You store the arrow function in a variable, just like any other function expression.

```js
const add = (a, b) => {
  return a + b;
};

console.log(add(2, 3)); // 5
```

## Concise body

When the body is a **single expression** and you want to return its value, you can leave out the curly braces **and** the `return` keyword. The value of the expression is returned automatically. This is called a **concise body**.

```js
const square = x => x * x;

console.log(square(4)); // 16
```

```js
const sayHi = () => "Hi";

console.log(sayHi()); // Hi
```

## Brackets around parameters

- **No parameters:** you must write empty brackets: `() => ...`
- **One parameter:** the brackets are optional: `x => x * x` or `(x) => x * x`
- **Two or more parameters:** you must use brackets: `(a, b) => a + b`

<!-- ADDED - needs subject-matter check: the rules about brackets around parameters. -->

## From function expression to arrow function

Start with a function expression:

```js
const double = function (n) {
  return n * 2;
};
```

1. Remove the word `function`.
2. Put `=>` between the brackets and the curly braces.
3. If the body is just one expression, remove the braces and `return`.

```js
const double = n => n * 2;

console.log(double(4)); // 8
```

You will see arrow functions everywhere in modern JavaScript, for example with the array methods in the next sections.

## Summary

- An arrow function uses `=>` instead of the `function` keyword.
- With a single expression, a concise body leaves out the braces and `return`.
- Use `()` for no parameters, and brackets for two or more.
