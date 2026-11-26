---
title: "Data types: the eight types in JavaScript"
module: KM-02
section: KM-02-S07
components:
  - KM-02-KT06-KT0601
  - KM-02-KT06-KT0602
estimated_minutes: 6
outcomes:
  - "Explain what a data type is and why JavaScript needs data types."
  - "Name the eight fundamental data types."
  - "Say in one sentence what each type holds."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.6, p.15 (KM-02-KT06): KT0601, KT0602"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT06 JavaScript Data Types, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT06 JavaScript Data Types, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0601"
status: draft
audio_script: |
  This section gives you the big picture of data types in JavaScript.
  A data type classifies the kind of value that a variable holds. It matters because it helps JavaScript decide how operations and comparisons should work. Adding two numbers does arithmetic, but adding two pieces of text joins them together. The same plus sign behaves differently because of the types.
  JavaScript has eight fundamental data types. Let us go through them.
  Number holds numbers, both whole numbers and decimals, like forty-two and three point one four.
  String holds text, written between quotation marks.
  Boolean holds just two values, true or false.
  Undefined is the value a variable has when it has been declared but not given a value yet.
  Null is a value you set on purpose to mean empty, or nothing here.
  Symbol creates a unique value used as an identifier. You will rarely need it at this stage.
  BigInt holds whole numbers that are too large for the normal Number type. Again, you will seldom use it early on.
  And finally Object, which holds a collection of related data stored as key and value pairs.
  In the next two sections we group these types and look closely at how they behave. For now, aim to remember all eight names and what each one is for.
glossary_terms:
  - data type
  - Symbol
  - BigInt
  - Object
---
# Data types: the eight types in JavaScript

**After this section you will be able to:**

- Explain what a data type is and why JavaScript needs data types.
- Name the eight fundamental data types.
- Say in one sentence what each type holds.

## What is a data type?

A **data type** classifies the kind of value a variable holds. It helps JavaScript decide how operations and comparisons should work. For example, adding two numbers does arithmetic, but adding two pieces of text joins them together.

## The eight fundamental data types

JavaScript has eight fundamental data types:

| Type | What it holds | Example |
|---|---|---|
| Number | Whole numbers and decimals | `42`, `3.14` |
| String | Text, written between quotation marks | `"hello"` |
| Boolean | `true` or `false` | `true` |
| Undefined | The value of a variable that has been declared but not given a value | `undefined` |
| Null | A value set on purpose to mean "empty" | `null` |
| Symbol | A unique value used as an identifier | `Symbol("id")` |
| BigInt | Whole numbers too large for the Number type | `123n` |
| Object | A collection of related data stored as key and value pairs | `{ name: "Thandi" }` |

<!-- ADDED - needs subject-matter check: the one-line descriptions of Symbol and BigInt. The sources list the names only. -->

You will rarely need Symbol and BigInt at this stage. Remember that they exist.

## Why the type matters

The same operator can behave differently depending on the types it is given:

```js
console.log(5 + 3);           // 8
console.log("5" + "3");       // 53
```

With numbers, `+` adds. With strings, `+` joins the text together.

A variable can hold a value of any type, and you can give it a new value of a different type later.

```js
let item = 42;
item = "forty-two";

console.log(item); // forty-two
```

<!-- ADDED - needs subject-matter check: a variable can hold values of different types at different times (dynamic typing). -->

## Summary

- A data type is the kind of value a variable holds. It decides how operations work.
- The eight fundamental types are Number, String, Boolean, Undefined, Null, Symbol, BigInt and Object.
- The next sections look at how these types are grouped and how to check a type.
