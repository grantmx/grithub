---
title: "Common array methods"
module: KM-02
section: KM-02-S33
components:
  - KM-02-KT04-KT0411
estimated_minutes: 7
outcomes:
  - "Use the common array methods slice, splice, concat, indexOf and includes."
  - "Tell which methods change the original array and which do not."
  - "Choose a suitable method for a simple array task."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.4, pp.14-15 (KM-02-KT04): KT0411"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT04 Arrays, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT04 Arrays, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0401"
status: draft
audio_script: |
  This section collects the array methods you will use most often. You have already met push, pop, shift, unshift and sort. Here are the rest of the common ones: slice, splice, concat, indexOf and includes.
  Slice takes a portion of an array and returns it as a new array. You give it a start index and an end index, and the end is not included. Slice does not change the original.
  Splice is the powerful one. It changes the original array. You give it a start index, how many elements to remove, and then, optionally, new elements to insert in their place. So splice can remove elements, insert elements, or both at once.
  Concat joins two arrays together and returns a new array, leaving both originals unchanged.
  IndexOf searches the array for a value and returns its position, or minus one if it is not found. Includes does a similar job but simply answers true or false, which is clearer when you just need to know whether something is there.
  A useful way to organise these in your head: some methods change the array they are called on, such as push, pop, shift, unshift, sort and splice. Others leave it alone and give you a new result, such as slice and concat.
  Choose slice to copy part of an array, splice to change one, and includes to ask whether something is in it.
glossary_terms:
  - slice
  - splice
  - concat
  - indexOf
  - includes
---
# Common array methods

**After this section you will be able to:**

- Use the common array methods slice, splice, concat, indexOf and includes.
- Tell which methods change the original array and which do not.
- Choose a suitable method for a simple array task.

## More array methods

You have already used `push`, `pop`, `shift`, `unshift` and `sort`. Here are the other common array methods: `slice`, `splice`, `concat`, `indexOf` and `includes`.

## slice

`slice(start, end)` returns a **new array** with a portion of the original. The element at `end` is **not** included. The original is not changed.

```js
const colours = ["red", "green", "blue", "black"];

console.log(colours.slice(1, 3)); // ["green", "blue"]
console.log(colours);             // ["red", "green", "blue", "black"]
```

## splice

`splice(start, deleteCount, ...newItems)` **changes the original array**. It removes `deleteCount` elements from `start`, and can insert new elements in their place.

```js
const colours = ["red", "green", "blue", "black"];

const removed = colours.splice(1, 2);
console.log(removed);  // ["green", "blue"]
console.log(colours);  // ["red", "black"]

colours.splice(1, 0, "white"); // at index 1, remove nothing, insert "white"
console.log(colours);  // ["red", "white", "black"]
```

## concat

`concat()` joins arrays and returns a **new array**. The originals are unchanged.

```js
const joined = [1, 2].concat([3, 4]);

console.log(joined); // [1, 2, 3, 4]
```

## indexOf and includes

`indexOf()` returns the **position** of a value, or `-1` if it is not found. `includes()` returns `true` or `false`.

```js
const colours = ["red", "green", "blue"];

console.log(colours.indexOf("blue"));     // 2
console.log(colours.indexOf("purple"));   // -1
console.log(colours.includes("green"));   // true
console.log(colours.includes("purple"));  // false
```

Use `includes()` when you only need to know whether something is there.

## Which methods change the array?

| Changes the original array | Returns a new result and leaves the original alone |
|---|---|
| `push`, `pop`, `shift`, `unshift`, `splice`, `sort` | `slice`, `concat`, `indexOf`, `includes` |

<!-- ADDED - needs subject-matter check: the table showing which methods change the original array, and the explanation of slice(start, end) and splice(start, deleteCount, ...newItems). The learner guide lists the method names only. -->

## Summary

- `slice` copies part of an array. `splice` changes an array by removing and inserting elements.
- `concat` joins arrays into a new one.
- `indexOf` gives a position or `-1`. `includes` gives `true` or `false`.
