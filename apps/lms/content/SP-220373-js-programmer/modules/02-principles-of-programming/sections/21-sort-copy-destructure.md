---
title: "Sorting, copying and destructuring arrays"
module: KM-02
section: KM-02-S21
components:
  - KM-02-KT04-KT0407
  - KM-02-KT04-KT0408
  - KM-02-KT04-KT0409
estimated_minutes: 8
outcomes:
  - "Sort an array alphabetically and numerically."
  - "Copy an array so that changes to the copy do not affect the original."
  - "Extract values from an array with destructuring."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.4, pp.14-15 (KM-02-KT04): KT0407, KT0408, KT0409"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT04 Arrays, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT04 Arrays, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0401"
status: draft
audio_script: |
  This section covers three useful things you can do with an array: sort it, copy it and unpack it.
  First, sorting. The sort method arranges the elements, and by default it sorts alphabetically, treating the items as text. That works well for names. But it surprises people with numbers: sorting ten, nine and one gives one, ten, nine, because as text, ten comes before nine. For numbers you give sort a small comparison function. The pattern a minus b sorts from smallest to largest, and b minus a sorts from largest to smallest. You will learn how functions like this work in a later section, so for now just copy the pattern. Also remember that sort changes the original array.
  Second, copying. You can copy an array with the slice method or the spread operator, which is three dots in front of the array name. Why does this matter? If you just write one variable equals another, you do not make a copy. Both names point to the same array, so a change through one shows up in the other. A real copy is independent.
  Third, destructuring. It lets you pull values out of an array into separate variables in one line. You write the variable names in square brackets on the left, and each one receives the matching element.
  Try each in the console and watch how the arrays change.
glossary_terms:
  - sort
  - spread operator
  - slice
  - destructuring
---
# Sorting, copying and destructuring arrays

**After this section you will be able to:**

- Sort an array alphabetically and numerically.
- Copy an array so that changes to the copy do not affect the original.
- Extract values from an array with destructuring.

## Sorting an array

The `.sort()` method arranges the elements of an array. By default it sorts alphabetically, as if the items were text.

```js
const names = ["Sipho", "Anele", "Thandi"];

names.sort();
console.log(names); // ["Anele", "Sipho", "Thandi"]
```

That default causes a surprise with numbers. As text, `"10"` comes before `"9"`:

```js
const numbers = [10, 9, 1];

numbers.sort();
console.log(numbers); // [1, 10, 9]
```

To sort numbers, give `.sort()` a comparison function:

```js
const numbers = [10, 9, 1];

numbers.sort((a, b) => a - b);
console.log(numbers); // [1, 9, 10]
```

This is an arrow function. You will learn how to write these in section 32, so for now just copy the pattern. `(a, b) => a - b` sorts from smallest to largest, and `(a, b) => b - a` sorts from largest to smallest.

`.sort()` changes the original array.

<!-- ADDED - needs subject-matter check: the default sort order of numbers, and that sort() changes the original array. -->

## Copying an array

You can copy an array with `.slice()` or with the **spread operator** (`...`):

```js
const colours = ["red", "green", "blue"];

const copy = [...colours];
copy.push("black");

console.log(colours); // ["red", "green", "blue"]
console.log(copy);    // ["red", "green", "blue", "black"]
```

The original is unchanged, because a copy is independent.

Writing `const same = colours;` does **not** make a copy. Both names point to the same array, so a change through one name shows up in the other:

```js
const colours = ["red", "green", "blue"];

const same = colours;
same.push("white");

console.log(colours); // ["red", "green", "blue", "white"]
```

<!-- ADDED - needs subject-matter check: assigning an array to another variable does not copy it. -->

## Destructuring

**Destructuring** pulls values out of an array into separate variables in one line. The variable names go in square brackets on the left, and each one receives the matching element.

```js
const colours = ["red", "green", "blue"];
const [first, second] = colours;

console.log(first);  // red
console.log(second); // green
```

## Summary

- `.sort()` sorts alphabetically by default. Use `(a, b) => a - b` for numbers.
- Copy an array with `.slice()` or `[...array]`. Writing `b = a` does not copy it.
- Destructuring, such as `const [first, second] = array;`, pulls values out into variables.
