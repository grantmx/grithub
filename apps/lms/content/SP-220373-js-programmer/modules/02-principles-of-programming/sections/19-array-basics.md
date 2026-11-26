---
title: "Arrays: elements, length and index"
module: KM-02
section: KM-02-S19
components:
  - KM-02-KT04-KT0401
  - KM-02-KT04-KT0402
  - KM-02-KT04-KT0403
estimated_minutes: 6
outcomes:
  - "Explain what an array is and what it is used for."
  - "Describe elements, length and index."
  - "Access an element using its index."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.4, pp.14-15 (KM-02-KT04): KT0401, KT0402, KT0403"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT04 Arrays, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT04 Arrays, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0401"
status: draft
audio_script: |
  This section introduces arrays, one of the most useful tools in JavaScript.
  An array is a data structure that stores multiple values in a single variable. Instead of creating separate variables for each province, learner or mark, you keep them together in one ordered list. This makes it easy to loop through them, sort them or filter them, which you will do later in the module.
  You create an array with square brackets, and you separate the items with commas. Each item in the array is called an element.
  Every element has an index, which is its position number. The most important thing to remember is that the index starts at zero, not one. So the first element is at index zero, the second at index one, and so on. To get an element, write the array name and the index in square brackets.
  The array also has a length property, which tells you how many elements it holds. Notice the relationship: because indexes start at zero, the last element is always at an index of length minus one. An array with five elements has indexes zero to four.
  If you ask for an index that does not exist, you do not get an error, you get undefined.
  Arrays can hold any type of value, and even mix them.
glossary_terms:
  - array
  - element
  - index
  - length
---
# Arrays: elements, length and index

**After this section you will be able to:**

- Explain what an array is and what it is used for.
- Describe elements, length and index.
- Access an element using its index.

## What is an array?

An **array** is a data structure that stores multiple values in a single variable. Instead of creating a separate variable for every item, you keep the items together in one ordered list. This makes it easy to loop through the items, sort them or filter them.

You create an array with square brackets, and you separate the items with commas.

```js
const provinces = ["Western Cape", "Gauteng", "KwaZulu-Natal"];
```

<!-- ADDED - needs subject-matter check: South African province names used as example data. -->

## Elements and length

Each item in an array is called an **element**. The `.length` property tells you how many elements the array holds.

```js
console.log(provinces.length); // 3
```

## Index

Every element has an **index**, which is its position in the array. **The index starts at 0, not 1.** So the first element is at index `0`, the second at index `1`, and so on.

| Index | Element |
|---|---|
| `0` | `"Western Cape"` |
| `1` | `"Gauteng"` |
| `2` | `"KwaZulu-Natal"` |

To get an element, write the array name followed by the index in square brackets.

```js
console.log(provinces[0]); // Western Cape
console.log(provinces[2]); // KwaZulu-Natal
```

Because indexes start at 0, the last element is always at the index `length - 1`.

```js
console.log(provinces[provinces.length - 1]); // KwaZulu-Natal
```

If you ask for an index that does not exist, you get `undefined`:

```js
console.log(provinces[5]); // undefined
```

<!-- ADDED - needs subject-matter check: asking for an index that does not exist gives undefined, and the last element is at index length - 1. -->

## Summary

- An array stores multiple values in one variable, as an ordered list.
- Each item is an element. `.length` gives the number of elements.
- Each element has an index that starts at `0`. Use `array[index]` to get an element.
