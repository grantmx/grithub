---
title: "Primitive and trivial data types"
module: KM-02
section: KM-02-S08
components:
  - KM-02-KT06-KT0603
  - KM-02-KT06-KT0605
estimated_minutes: 7
outcomes:
  - "Name and describe the primitive types: Number, String and Boolean."
  - "Explain what it means that primitive values are immutable."
  - "Explain the difference between null and undefined."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.6, p.15 (KM-02-KT06): KT0603, KT0605"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT06 JavaScript Data Types, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT06 JavaScript Data Types, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0601"
status: draft
audio_script: |
  This section looks closely at the simplest data types: the primitive types, and the two the curriculum calls trivial types.
  Primitive types hold a single value and they are immutable. Immutable means the value itself cannot be changed. You can replace it with a different value, but you cannot alter it in place. The three primitives we focus on are Number, String and Boolean.
  A Number is any number, whole or decimal. A String is text between quotation marks, and when you use the plus sign on strings, it joins them together. A Boolean is true or false, and you will use Booleans constantly when your program makes decisions.
  Then the trivial types, which are null and undefined. They both describe the idea of no value, but they mean different things.
  Undefined means a variable has been declared but not given a value. JavaScript sets it for you. Null means empty on purpose. You set it yourself to say there is deliberately nothing here.
  So if you see undefined, usually a value has not been given yet. If you see null, someone chose it.
  Symbol and BigInt are also primitive types in standard JavaScript, but you will rarely need them early on.
  Keep in mind the difference between the two special values, because you will meet them again when we compare values and handle errors.
glossary_terms:
  - primitive data type
  - immutable
  - trivial data type
---
# Primitive and trivial data types

**After this section you will be able to:**

- Name and describe the primitive types: Number, String and Boolean.
- Explain what it means that primitive values are immutable.
- Explain the difference between null and undefined.

## Primitive data types

The simplest data types are called **primitive** data types. In this course the main ones are **Number**, **String** and **Boolean**. A primitive value holds a single value and is **immutable**. That means the value itself cannot be changed. It can only be replaced by a different value.

```js
let learners = 24;           // Number
let course = "JavaScript";   // String
let enrolled = true;         // Boolean

console.log(learners + 1);   // 25
console.log(course + " 101"); // JavaScript 101
console.log(enrolled);       // true
```

- A **Number** holds whole numbers and decimals, such as `42` or `3.14`.
- A **String** holds text between quotation marks. Using `+` on strings joins them together.
- A **Boolean** is `true` or `false`.

Symbol and BigInt are also primitive types in standard JavaScript, but you will rarely need them at this stage.

<!-- ADDED - needs subject-matter check: Symbol and BigInt are primitive types in standard JavaScript. -->

## Trivial data types: null and undefined

The curriculum calls `null` and `undefined` the **trivial** data types. Both describe "no value", but they mean different things:

- `undefined` means a variable has been declared but not given a value. JavaScript sets it for you.
- `null` means "empty on purpose". You set it yourself.

```js
let a;
let b = null;

console.log(a); // undefined
console.log(b); // null
```

If you see `undefined`, a value has usually not been given yet. If you see `null`, someone chose to leave it empty.

## Summary

- Primitive types (Number, String and Boolean) hold a single value and are immutable.
- `undefined` means no value has been given. `null` means empty on purpose.
- Symbol and BigInt are also primitive types, but you will rarely need them early on.
