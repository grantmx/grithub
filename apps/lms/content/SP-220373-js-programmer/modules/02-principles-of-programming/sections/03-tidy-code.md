---
title: "Writing tidy code: whitespace, semicolons and comments"
module: KM-02
section: KM-02-S03
components:
  - KM-02-KT01-KT0105
  - KM-02-KT01-KT0106
  - KM-02-KT01-KT0107
estimated_minutes: 7
outcomes:
  - "Explain how JavaScript treats whitespace and line breaks, and why layout still matters."
  - "Explain what a semicolon does."
  - "Write single-line and multi-line comments and say why they are useful."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.1, p.13 (KM-02-KT01): KT0105, KT0106, KT0107"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT01 JavaScript Syntax, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT01 JavaScript Syntax, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0101"
status: draft
audio_script: |
  This section is about writing code that other people, and your future self, can read.
  Start with whitespace, which means spaces, tabs and blank lines, and with line breaks. JavaScript ignores most of them. You could squash a whole program onto one line and it would still run. But people have to read code, so we use spaces around operators, blank lines between groups of statements, and indentation to show structure. Tidy layout makes code easier to read and to maintain.
  Next, the semicolon. A statement is a single instruction, such as storing a value or printing something. A semicolon marks the end of a statement. JavaScript has a feature called automatic semicolon insertion, which adds missing semicolons in many places. But it is considered best practice to write them yourself, so you never depend on guesswork. If you put two statements on one line, you must separate them with a semicolon.
  Finally, comments. A comment is text that JavaScript ignores. A comment starting with two slashes runs to the end of the line. A comment starting with slash star and ending with star slash can run over many lines. Use comments to explain why your code does something, not to repeat what it obviously does. You can also use a comment to switch a line of code off temporarily while you test.
  Good layout, clear semicolons and useful comments are the habits of a disciplined coder.
glossary_terms:
  - whitespace
  - statement
  - semicolon
  - comment
---
# Writing tidy code: whitespace, semicolons and comments

**After this section you will be able to:**

- Explain how JavaScript treats whitespace and line breaks, and why layout still matters.
- Explain what a semicolon does.
- Write single-line and multi-line comments and say why they are useful.

## Whitespace and line breaks

**Whitespace** means spaces, tabs and blank lines. JavaScript ignores most of it, so these two versions do exactly the same thing:

```js
let price=100;let discount=10;console.log(price-discount); // 90
```

```js
let price = 100;
let discount = 10;

console.log(price - discount); // 90
```

The second version is much easier for a person to read. Use spaces around operators, blank lines between groups of statements, and indentation to show structure. Good layout makes your code easier to read and to maintain.

## Semicolons

A **statement** is one instruction, such as storing a value or printing something. A **semicolon** (`;`) marks the end of a statement.

```js
let a = 5;
let b = 10;
console.log(a + b); // 15
```

JavaScript can add missing semicolons for you, using a feature called automatic semicolon insertion. Even so, it is best practice to write them yourself. If you put two statements on the same line, you must separate them with a semicolon.

## Comments

A **comment** is text that JavaScript ignores. It is written for people.

- `//` starts a **single-line comment**. It runs to the end of the line.
- `/* ... */` marks a **multi-line comment**. It can run over several lines.

```js
// Calculate the total price
let total = 100 + 15; // 100 is the price, 15 is the delivery fee

/* This is a longer comment.
   It can run over several lines. */
console.log(total); // 115
```

Use comments to explain *why* your code does something, not to repeat what the code obviously says.

You can also use a comment to switch a line off while you test:

```js
let name = "Sipho";
// console.log("Debugging: " + name);
console.log("Hello, " + name); // Hello, Sipho
```

<!-- ADDED - needs subject-matter check: the advice to explain why and not what in comments. -->

## Summary

- JavaScript ignores most whitespace, but tidy layout makes code easier to read.
- A semicolon ends a statement. Write them yourself, even though JavaScript can sometimes add them for you.
- `//` makes a single-line comment and `/* ... */` makes a multi-line comment. JavaScript ignores both.
