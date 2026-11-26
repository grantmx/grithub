---
title: "Composite data types and the typeof operator"
module: KM-02
section: KM-02-S09
components:
  - KM-02-KT06-KT0604
  - KM-02-KT06-KT0606
estimated_minutes: 8
outcomes:
  - "Name the composite data types: object, array and function."
  - "Use the typeof operator to check the type of a value."
  - "Explain two results of typeof that surprise many beginners."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.6, p.15 (KM-02-KT06): KT0604, KT0606"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT06 JavaScript Data Types, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT06 JavaScript Data Types, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0601"
status: draft
audio_script: |
  This section covers the composite data types and the typeof operator.
  Composite data types hold more than one piece of data, or a block of code, rather than a single simple value. The curriculum names three of them.
  An object is a collection of key and value pairs, for example a person with a name and an age.
  An array is an ordered list of values, for example a list of marks.
  A function is a block of code that you can run when you need it. In JavaScript, functions are first-class, which means you can treat them as values: store them in variables, pass them around and return them.
  Now typeof. It is an operator you place in front of a value, and it tells you the type as a lowercase piece of text. Typeof of the text hello gives string. Typeof ten gives number. Typeof true gives boolean. Typeof a function gives function.
  Two results surprise people. First, typeof null gives object. This is a known quirk in JavaScript, not a sign that null is an object. Second, typeof an array also gives object, because it cannot tell an array from an ordinary object. If you need to check for an array, JavaScript has a separate check called Array dot isArray.
  So use typeof to quickly check simple types, and remember its two surprises.
glossary_terms:
  - composite data type
  - array
  - function
  - typeof
---
# Composite data types and the typeof operator

**After this section you will be able to:**

- Name the composite data types: object, array and function.
- Use the typeof operator to check the type of a value.
- Explain two results of typeof that surprise many beginners.

## Composite data types

A **composite** data type holds more than a single simple value, or holds a block of code. The curriculum names three:

- **Object**: a collection of key and value pairs.
- **Array**: an ordered list of values.
- **Function**: a block of code that you can run when you need it. Functions are first-class in JavaScript, so you can store them in variables and pass them around.

```js
const person = { name: "Thandi", age: 21 };  // an object
const marks = [65, 72, 80];                  // an array

function greet() {                           // a function
  return "Hello";
}

console.log(person.name); // Thandi
console.log(marks[1]);    // 72
console.log(greet());     // Hello
```

<!-- ADDED - needs subject-matter check: in standard JavaScript, arrays and functions are special kinds of object. The curriculum lists object, array and function as three composite types. -->

## The typeof operator

The `typeof` operator tells you the type of a value. It gives the answer as lowercase text.

```js
console.log(typeof "hello");        // string
console.log(typeof 10);             // number
console.log(typeof true);           // boolean
console.log(typeof undefined);      // undefined
console.log(typeof function () {}); // function
```

## Two surprising results

`typeof` has two results that surprise many beginners:

```js
console.log(typeof null);      // object
console.log(typeof [1, 2, 3]); // object
```

- `typeof null` gives `"object"`. This is a known quirk of JavaScript. It does not mean that `null` is an object.
- `typeof` cannot tell an array from an ordinary object. To check for an array, JavaScript has `Array.isArray()`:

```js
console.log(Array.isArray([1, 2, 3])); // true
console.log(Array.isArray("hello"));   // false
```

<!-- ADDED - needs subject-matter check: the use of Array.isArray() to check for an array. -->

## Summary

- Composite types are object, array and function.
- `typeof` returns the type of a value as lowercase text.
- `typeof null` and `typeof` an array both give `"object"`.
