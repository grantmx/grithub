---
title: "Creating arrays and changing their contents"
module: KM-02
section: KM-02-S20
components:
  - KM-02-KT04-KT0404
  - KM-02-KT04-KT0405
  - KM-02-KT04-KT0406
estimated_minutes: 8
outcomes:
  - "Create an array in more than one way."
  - "Add items to and remove items from an array."
  - "Change an element by its index."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.4, pp.14-15 (KM-02-KT04): KT0404, KT0405, KT0406"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT04 Arrays, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT04 Arrays, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0401"
status: draft
audio_script: |
  This section is about creating arrays and changing what is inside them.
  There are several ways to create an array. The most common is to assign an array value to a variable, using square brackets. You can also use the array constructor, which is the word new followed by Array and the items in brackets. And there are other ways, such as using the split method to cut a piece of text into an array.
  Once you have an array you can access elements by index, add them and remove them. Four methods do most of the work. Push adds an element to the end. Unshift adds an element to the start. Pop removes the last element and gives it back to you. Shift removes the first element and gives it back to you. A simple way to remember: push and pop work at the end, unshift and shift work at the start.
  To change an existing element, assign a new value using its index. Writing colours with the index one in square brackets, equals yellow, replaces the second element.
  One surprise you may notice: we declare arrays with const, yet we can still add and remove items. That is because const stops you from reassigning the variable to a different array, but it does not stop you changing what is inside the array.
  Try each method in the console and watch how the array changes.
glossary_terms:
  - push
  - pop
  - shift
  - unshift
  - array constructor
---
# Creating arrays and changing their contents

**After this section you will be able to:**

- Create an array in more than one way.
- Add items to and remove items from an array.
- Change an element by its index.

## Creating arrays

There are several ways to create an array.

```js
// 1. Assign an array value to a variable
const colours = ["red", "green", "blue"];

// 2. Use the array constructor
const fruits = new Array("apple", "banana", "cherry");

// 3. Other ways, such as splitting text
const letters = "a,b,c".split(",");

console.log(fruits);  // ["apple", "banana", "cherry"]
console.log(letters); // ["a", "b", "c"]
```

## Adding and removing elements

Four methods do most of the work:

| Method | What it does |
|---|---|
| `push()` | Adds an element to the **end** |
| `unshift()` | Adds an element to the **start** |
| `pop()` | Removes the **last** element and gives it back |
| `shift()` | Removes the **first** element and gives it back |

```js
const colours = ["red", "green"];

colours.push("blue");
console.log(colours);          // ["red", "green", "blue"]

colours.unshift("black");
console.log(colours);          // ["black", "red", "green", "blue"]

const removed = colours.pop();
console.log(removed);          // blue
console.log(colours);          // ["black", "red", "green"]

colours.shift();
console.log(colours);          // ["red", "green"]
```

A simple way to remember: `push` and `pop` work at the end, `unshift` and `shift` work at the start.

## Changing an element

To change an element, assign a new value using its index.

```js
const colours = ["red", "green", "blue"];

colours[1] = "yellow";
console.log(colours); // ["red", "yellow", "blue"]
```

## A note about const

These examples use `const`, yet the arrays still change. That is because `const` stops you from reassigning the variable to a different array. It does not stop you from changing what is inside the array.

<!-- ADDED - needs subject-matter check: const stops reassignment but not changes to the contents of an array. -->

## Summary

- Create an array with square brackets, with `new Array()` or with methods such as `.split()`.
- `push` and `unshift` add elements to the end and start. `pop` and `shift` remove from the end and start.
- Assign to an index, such as `colours[1] = "yellow"`, to change an element.
