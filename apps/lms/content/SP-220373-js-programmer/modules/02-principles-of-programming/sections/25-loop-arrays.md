---
title: "Looping through arrays"
module: KM-02
section: KM-02-S25
components:
  - KM-02-KT05-KT0509
  - KM-02-KT04-KT0410
estimated_minutes: 7
outcomes:
  - "Loop through an array with for, for...of and forEach."
  - "Use a loop to add up or search the values in an array."
  - "Explain why loops and arrays are used together."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.4, pp.14-15 (KM-02-KT04): KT0410"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT04 Arrays, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT04 Arrays, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0401"
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.5, p.15 (KM-02-KT05): KT0509"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT05 Iteration (Loops), Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT05 Iteration (Loops), Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0501"
status: draft
audio_script: |
  This section brings together two things you have learned: arrays and loops. Arrays are often used in loops, in data filtering, form processing and managing lists of dynamic content, and looping is how you process every element.
  There are three common ways to loop through an array.
  The first is a normal for loop. You use the counter as an index, and you stop when the counter reaches the array length. You get both the position and the value, and you have full control, for example to loop backwards.
  The second is for of. This gives you each value directly, without an index. It is shorter and easier to read when you only need the values.
  The third is forEach, a method that belongs to the array. You give it a function, and it runs that function once for each element. You will learn about functions soon, so for now just notice that it exists.
  Why combine arrays and loops? Because you can write the code once and it works for any number of elements, whether the array has three marks or three thousand.
  Typical jobs are adding up values with a running total, and finding the highest value by comparing each element with the best so far. Both use an if statement inside the loop.
glossary_terms:
  - for...of loop
  - forEach
---
# Looping through arrays

**After this section you will be able to:**

- Loop through an array with for, for...of and forEach.
- Use a loop to add up or search the values in an array.
- Explain why loops and arrays are used together.

## Arrays and loops together

Arrays are often used in loops, in data filtering, in form processing and in managing lists of content that changes. A loop lets you process every element, however many there are.

There are three common ways to loop through an array.

## 1. A for loop with an index

Use the counter as the index, and stop when it reaches `.length`.

```js
const marks = [60, 70, 80];
let total = 0;

for (let i = 0; i < marks.length; i++) {
  total += marks[i];
}

console.log(total); // 210
```

This gives you the position and the value, and full control, for example to loop backwards.

## 2. for...of

`for...of` gives you each **value** directly. It is shorter when you do not need the index.

```js
const names = ["Ann", "Ben", "Cara"];

for (const name of names) {
  console.log("Hi " + name);
}
```

Output: `Hi Ann`, `Hi Ben`, `Hi Cara`, each on its own line.

## 3. forEach

`forEach` is a method that belongs to the array. You give it a function, and it runs that function once for each element. You will learn about functions later in this module.

```js
const names = ["Ann", "Ben", "Cara"];

names.forEach(function (name) {
  console.log("Hi " + name);
});
```

<!-- ADDED - needs subject-matter check: the forEach example and the explanation of for...of. The sources name for, for...of and forEach but do not explain them. -->

## Finding the highest value

You can combine a loop with an `if` statement to search an array. Keep a running "best so far" and compare each element with it.

```js
const marks = [55, 82, 70];
let highest = marks[0];

for (const mark of marks) {
  if (mark > highest) {
    highest = mark;
  }
}

console.log(highest); // 82
```

## Which loop should you use?

| Loop | Gives you | Use it when |
|---|---|---|
| `for` | index and value | you need the position, or want to loop backwards |
| `for...of` | each value | you only need the values |
| `forEach` | each value, through a function | you want to run a function on every element |

## Summary

- Arrays and loops work together: write the code once and it works for any number of elements.
- `for` gives you the index, `for...of` gives you each value, and `forEach` runs a function for each element.
- Use a running total to add up values, and a "best so far" variable to find the highest.
