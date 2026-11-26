---
title: "Scope: what it is and local scope"
module: KM-02
section: KM-02-S35
components:
  - KM-02-KT10-KT1001
  - KM-02-KT10-KT1002
  - KM-02-KT02-KT0202
estimated_minutes: 7
outcomes:
  - "Explain what scope is and why it matters."
  - "Explain local scope and where a local variable can be used."
  - "Explain the difference between block scope and function scope."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.2, pp.13-14 (KM-02-KT02): KT0202"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT02 JavaScript Variables, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT02 JavaScript Variables, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0201"
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.10, p.17 (KM-02-KT10): KT1001, KT1002"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT10 Scope, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT10 Scope, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC1001"
status: draft
audio_script: |
  This section is about scope, which is the part of a program where a variable can be used.
  Scope matters because it prevents variable conflicts, and it helps manage memory and structure your code. A variable that exists everywhere can be changed from anywhere, which is risky. A variable that only exists where it is needed is safer.
  Local scope means a variable declared inside a function or a block. A block is any code between curly braces, for example inside an if statement or a loop. A local variable can only be used inside the function or block where it was declared. If you try to use it outside, JavaScript reports a ReferenceError, saying the variable is not defined.
  There are two kinds of local scope, and they depend on how the variable was declared. Variables declared with let and const have block scope: they exist only inside the braces where they were declared. Variables declared with var have function scope: they exist anywhere inside the function, even outside a block within that function. This is another reason that var is generally avoided, because it can leak out of blocks.
  A function's parameters are also local to the function.
  So the rule of thumb is simple: declare a variable as close as possible to where you use it.
video_outline:
  - "Draw nested boxes labelled global, function and block on screen."
  - "Add variables to each box and show which code can see them."
  - "Run a snippet that tries to use a block variable outside its block and show the ReferenceError."
glossary_terms:
  - scope
  - local scope
  - block scope
  - function scope
  - ReferenceError
---
# Scope: what it is and local scope

**After this section you will be able to:**

- Explain what scope is and why it matters.
- Explain local scope and where a local variable can be used.
- Explain the difference between block scope and function scope.

## What is scope?

**Scope** is the part of a program where a variable can be used. It prevents variable conflicts and helps manage memory and the structure of your code.

A variable that exists everywhere can be changed from anywhere, which is risky. A variable that exists only where it is needed is safer.

## Local scope

A variable declared inside a function or a block has **local scope**. A **block** is any code between curly braces, such as the body of an `if` statement or a loop.

A local variable can only be used inside the function or block where it was declared. If you use it outside, JavaScript reports a **ReferenceError**.

```js
function greet() {
  let learnerName = "Alice";
  console.log(learnerName); // Alice
}

greet();
console.log(learnerName);   // ReferenceError: learnerName is not defined
```

A function's parameters are also local to the function.

<!-- ADDED - needs subject-matter check: function parameters are local to the function. -->

## Block scope and function scope

How a variable is declared decides how far its scope reaches:

- `let` and `const` have **block scope**. They exist only inside the curly braces where they were declared.
- `var` has **function scope**. It exists anywhere inside the function, including outside a block.

```js
{
  let inside = "let stays in the block";
  var leaky = "var leaks out of the block";
}

console.log(leaky);   // var leaks out of the block
console.log(inside);  // ReferenceError: inside is not defined
```

This is another reason why `var` is generally avoided in modern JavaScript.

## A rule of thumb

Declare a variable as close as possible to where you use it.

## Summary

- Scope is where a variable can be used. Local scope means inside a function or a block.
- Using a local variable outside its scope causes a `ReferenceError`.
- `let` and `const` are block-scoped. `var` is function-scoped, so it can leak out of a block.
