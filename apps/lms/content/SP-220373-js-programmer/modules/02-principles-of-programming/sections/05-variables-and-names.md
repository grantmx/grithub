---
title: "Variables: what they are and how to name them"
module: KM-02
section: KM-02-S05
components:
  - KM-02-KT02-KT0201
  - KM-02-KT02-KT0204
estimated_minutes: 6
outcomes:
  - "Explain what a variable is and why programs need them."
  - "Follow the rules for naming a variable."
  - "Explain why a reserved word cannot be used as a variable name."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.2, pp.13-14 (KM-02-KT02): KT0201, KT0204"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT02 JavaScript Variables, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT02 JavaScript Variables, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0201"
status: draft
audio_script: |
  This section is about variables, which are how a program remembers things.
  A variable is a symbolic name for a value. Think of it as a container with a label on it. The value is stored in the computer’s memory, and the name lets you store it, get it back and change it later. Without variables, a program could only work with fixed values it had written down in advance.
  You create a variable by choosing a name and giving it a value. Because it is a container, you can put a new value in later, and the old one is replaced.
  Names have rules. A name must begin with a letter, an underscore or a dollar sign. After that it can also contain digits. It cannot contain spaces or hyphens. And names are case-sensitive, which means score with a small s and Score with a capital S are two completely different variables.
  Beyond the rules there are good habits. Choose names that describe what the variable holds, so total price is far better than a single letter x. The usual style in JavaScript is camel case, where the first word is lowercase and each new word starts with a capital letter.
  Finally, reserved words. These are words like class, function, return and let that already have a special meaning in the language. You cannot use them as variable names, and if you try, JavaScript reports a syntax error.
glossary_terms:
  - variable
  - case-sensitive
  - camelCase
  - reserved word
---
# Variables: what they are and how to name them

**After this section you will be able to:**

- Explain what a variable is and why programs need them.
- Follow the rules for naming a variable.
- Explain why a reserved word cannot be used as a variable name.

## What is a variable?

A **variable** is a symbolic name for a value. You can think of it as a labelled container. The value is stored in the computer’s memory, and the name lets you store it, get it back and change it while the program runs.

```js
let learnerName = "Thandi";
let age = 21;

console.log(learnerName, age); // Thandi 21
```

You can give a variable a new value later. The old value is replaced.

```js
let age = 21;
age = 22;

console.log(age); // 22
```

## Rules for naming a variable

A variable name must follow these rules:

- It must begin with a letter, an underscore (`_`) or a dollar sign (`$`).
- It can also contain digits after the first character, but it cannot begin with one.
- It cannot contain spaces or hyphens.
- It is **case-sensitive**. `score` and `Score` are two different variables.

<!-- ADDED - needs subject-matter check: digits are allowed after the first character, and spaces and hyphens are not allowed. -->

```js
let score = 10;
let Score = 20;

console.log(score, Score); // 10 20
```

| Name | Valid? | Why |
|---|---|---|
| `totalPrice` | Yes | Starts with a letter |
| `_count` | Yes | Starts with an underscore |
| `2ndPlace` | No | Starts with a digit |
| `my-name` | No | Contains a hyphen |

## Choose descriptive names

A good name tells the reader what the variable holds. `totalPrice` is much clearer than `x`. In JavaScript, the usual style is **camelCase**: the first word is lowercase and each new word starts with a capital letter, such as `learnerName` or `totalPrice`.

## Reserved words

**Reserved words** are words that already have a special meaning in JavaScript, such as `class`, `function`, `return` and `let`. You cannot use them as variable names.

```js
let function = 5; // SyntaxError: function is a reserved word
```

## Summary

- A variable is a named container for a value. You can store it, read it and change it.
- Names start with a letter, `_` or `$`, are case-sensitive, and should describe the value. camelCase is the usual style.
- Reserved words such as `class` and `function` cannot be used as variable names.
