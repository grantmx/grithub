---
title: "JavaScript syntax: values and literals"
module: KM-02
section: KM-02-S01
components:
  - KM-02-KT01-KT0101
  - KM-02-KT01-KT0102
  - KM-02-KT01-KT0103
estimated_minutes: 6
outcomes:
  - "Explain what syntax is and why JavaScript needs it."
  - "Identify values such as numbers, strings and Booleans in code."
  - "Recognise a literal and say what type it is."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.1, p.13 (KM-02-KT01): KT0101, KT0102, KT0103"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT01 JavaScript Syntax, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT01 JavaScript Syntax, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0101"
status: draft
audio_script: |
  This section introduces the very first idea in JavaScript: syntax.
  Syntax is the set of rules for how code must be written, a bit like grammar in a language. JavaScript can only run your program if it can read it. If you break a rule, for example by forgetting a closing quotation mark, JavaScript stops and reports a syntax error. So following the rules is not optional, it is what makes your program run as you intended.
  Next, values. A value is a piece of data, and values are the building blocks of every program. You will meet three kinds first. Numbers, like forty-two. Strings, which are text written between quotation marks, like the word hello. And Booleans, which are just true or false.
  Then literals. A literal is a fixed value written directly in your code. When you write the number one hundred, or the text in quotes, or the word false, what you see is exactly the value, which is why it is called a literal. A variable name is different: it is a label that points to a value, it is not a literal itself.
  Two small details to remember. Strings can use double or single quotation marks. And JavaScript is case-sensitive, so false with a small f is the Boolean, but a capital F version is not.
  Finally, you will use console dot log all the time. It prints a value in the console so you can see what your code is doing.
glossary_terms:
  - syntax
  - syntax error
  - value
  - literal
  - string
---
# JavaScript syntax: values and literals

**After this section you will be able to:**

- Explain what syntax is and why JavaScript needs it.
- Identify values such as numbers, strings and Booleans in code.
- Recognise a literal and say what type it is.

## What syntax is

Every programming language has rules for how code must be written. These rules are called **syntax**. JavaScript can only run your program if it can read it, so following the syntax makes sure the program runs as you intended.

This line follows the rules, so it works:

```js
console.log("Hello, George!");
```

`console.log` prints a value in the **console**, the place where JavaScript shows output while you test your code.

Now look at a line with a missing closing quotation mark:

```js
console.log("Hello, George!); // SyntaxError: the closing quote is missing
```

JavaScript cannot read this line, so it stops and reports a **syntax error**. Fixing the mistake fixes the error.

## Values

A **value** is a piece of data. Values are the building blocks of every program. You will meet three kinds first:

- **Numbers**, such as `42` or `3.14`.
- **Strings**, which are text written between quotation marks, such as `"hello"`.
- **Booleans**, which are either `true` or `false`.

```js
console.log(42);       // 42
console.log("hello");  // hello
console.log(true);     // true
```

## Literals

A **literal** is a fixed value written directly in your code. What you see is exactly the value. `100` is a numeric literal, `"text"` is a string literal, and `false` is a Boolean literal.

A name such as `learners` is not a literal. It is a label for a value, and you will learn how to create these labels in the next section on variables.

```js
let learners = 25;          // 25 is a numeric literal
let course = "JavaScript";  // "JavaScript" is a string literal
let passed = false;         // false is a Boolean literal

console.log(learners, course, passed); // 25 JavaScript false
```

Two small details:

- A string can use double quotation marks or single ones. `"Hello"` and `'Hello'` are the same string.
- JavaScript is case-sensitive. `false` is a Boolean, but `False` is not.

<!-- ADDED - needs subject-matter check: strings may use single or double quotation marks, and False is not a Boolean (case sensitivity). -->

## Summary

- Syntax is the set of rules for writing code. Breaking a rule causes a syntax error.
- A value is a piece of data: a number, a string or a Boolean.
- A literal is a fixed value written directly in the code, such as `100`, `"text"` or `false`.
