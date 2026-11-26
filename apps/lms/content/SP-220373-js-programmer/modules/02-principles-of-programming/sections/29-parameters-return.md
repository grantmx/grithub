---
title: "Parameters, arguments, default values and return"
module: KM-02
section: KM-02-S29
components:
  - KM-02-KT03-KT0306
  - KM-02-KT03-KT0307
  - KM-02-KT03-KT0308
  - KM-02-KT11-KT1101
estimated_minutes: 9
outcomes:
  - "Explain the difference between a parameter and an argument."
  - "Write a function that takes parameters, uses a default parameter and returns a value."
  - "Explain what return does."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.3, p.14 (KM-02-KT03): KT0306, KT0307, KT0308"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT03 Functions, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT03 Functions, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0301"
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.11, p.17 (KM-02-KT11): KT1101"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT11 Advanced Functions in JavaScript, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT11 Advanced Functions in JavaScript, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC1101"
status: draft
audio_script: |
  This section is about giving a function inputs and getting a result back, which is what makes functions truly useful.
  First, parameters and arguments, two words that are easy to mix up. Parameters are the variables listed in the brackets when you define the function. They are like blanks waiting to be filled. Arguments are the actual values you pass in when you call the function. So if a function greet has a parameter called name, then calling greet with the text Thandi passes the argument Thandi, and inside the function, name holds that value. A function can have several parameters, separated by commas.
  Second, default parameters. You can give a parameter a default value in the definition, using an equals sign. If the caller does not provide an argument, the default is used. So greet called with nothing can still say hello to Guest.
  Third, return. A function can send a value back to the code that called it using the return keyword. The value can be stored in a variable or used straight away. Return also ends the function, so any code after it in the body does not run.
  Notice the difference between printing and returning. Console dot log shows something on the screen, but return hands a value back. If a function has no return, it gives back undefined.
  Use return when other code needs the result.
glossary_terms:
  - parameter
  - argument
  - default parameter
  - return
---
# Parameters, arguments, default values and return

**After this section you will be able to:**

- Explain the difference between a parameter and an argument.
- Write a function that takes parameters, uses a default parameter and returns a value.
- Explain what return does.

## Parameters and arguments

**Parameters** are the variables listed in the brackets when you define a function. They are like blanks waiting to be filled. **Arguments** are the actual values you pass in when you call the function.

```js
function greet(name) {          // name is a parameter
  console.log("Hello, " + name);
}

greet("Thandi");                // "Thandi" is an argument
```

Output: `Hello, Thandi`

A function can have several parameters, separated by commas:

```js
function add(a, b) {
  return a + b;
}
```

## Default parameters

You can give a parameter a **default value**. It is used when no argument is passed.

```js
function greet(name = "Guest") {
  console.log("Hello, " + name);
}

greet("Thandi"); // Hello, Thandi
greet();         // Hello, Guest
```

The default is used when the argument is missing.

<!-- ADDED - needs subject-matter check: the default is used when the argument is missing (or undefined). -->

Default parameters are also listed in the curriculum under advanced functions, as the same idea.

## The return keyword

A function can send a value back to the code that called it with **return**. You can store the value or use it straight away.

```js
function add(a, b) {
  return a + b;
}

const result = add(2, 3);
console.log(result);       // 5
console.log(add(10, 20));  // 30
```

`return` also **ends** the function. Any code after it in the body does not run.

If a function has no `return`, it gives back `undefined`:

```js
function showDouble(n) {
  n * 2;
}

console.log(showDouble(4)); // undefined
```

<!-- ADDED - needs subject-matter check: a function without return gives back undefined. -->

## Printing is not returning

`console.log()` shows a value on the screen. `return` hands a value back to the code that called the function. Use `return` when other code needs the result.

## Summary

- Parameters are the names in the function definition. Arguments are the values passed in the call.
- A default parameter is used when no argument is given: `function greet(name = "Guest")`.
- `return` sends a value back and ends the function. Without it, the function gives back `undefined`.
