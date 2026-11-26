---
title: "Transforming data with map, filter and reduce"
module: KM-02
section: KM-02-S34
components:
  - KM-02-KT04-KT0412
estimated_minutes: 9
outcomes:
  - "Use map to create a new array by changing every element."
  - "Use filter to create a new array with only the elements that pass a test."
  - "Use reduce to turn an array into a single value."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.4, pp.14-15 (KM-02-KT04): KT0412"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT04 Arrays, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT04 Arrays, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0401"
status: draft
audio_script: |
  This section is about three of the most useful array methods in modern JavaScript: map, filter and reduce. They are used for data transformations, which means turning one set of data into another, and each one takes a function as its argument. That is why we learned arrow functions first.
  Map applies a function to each element and returns a new array of the results. The new array always has the same number of elements as the original. For example, add the delivery fee to every price in a list.
  Filter returns a new array containing only the elements that pass a test. The function you give it must return true or false for each element. For example, keep only the prices above ninety rand.
  Reduce boils the whole array down to a single value. You give it a function with two parameters: an accumulator, which holds the running result, and the current element. You also give it a starting value for the accumulator. On each pass, the function returns the new accumulator. A common use is adding up all the numbers in an array.
  All three leave the original array unchanged, which makes them safe to use.
  You can also chain them. For example, filter first and then map the results.
  A good way to learn is to trace the reduce, writing down the accumulator after each element.
video_outline:
  - "Show an array of numbers as a row of boxes and animate map transforming each box into a new box in a second row."
  - "Animate filter dropping the boxes that fail the test, and reduce collapsing the row into one running total."
  - "Show the original array staying unchanged at the end of each example."
glossary_terms:
  - map
  - filter
  - reduce
  - accumulator
  - data transformation
---
# Transforming data with map, filter and reduce

**After this section you will be able to:**

- Use map to create a new array by changing every element.
- Use filter to create a new array with only the elements that pass a test.
- Use reduce to turn an array into a single value.

## Transforming data

**Data transformations** turn one set of data into another. Three array methods do most of this work: `map`, `filter` and `reduce`. Each one takes a function as its argument, which is why you learned arrow functions first.

All three leave the original array unchanged.

## map

`map()` applies a function to **each element** and returns a **new array** of the results. The new array has the same number of elements as the original.

```js
const prices = [100, 250, 80];

const withDelivery = prices.map(p => p + 30);

console.log(withDelivery); // [130, 280, 110]
```

## filter

`filter()` returns a **new array** with only the elements that **pass a test**. Your function must give `true` or `false` for each element.

```js
const prices = [100, 250, 80];

const expensive = prices.filter(p => p > 90);

console.log(expensive); // [100, 250]
```

## reduce

`reduce()` turns the whole array into a **single value**. Your function has two parameters: the **accumulator**, which holds the running result, and the current element. You also give `reduce` a starting value for the accumulator.

```js
const prices = [100, 250, 80];

const total = prices.reduce((sum, p) => sum + p, 0);

console.log(total); // 430
```

Here `sum` is the accumulator and `0` is the starting value. Tracing it:

| Element `p` | `sum` before | `sum` after |
|---|---|---|
| `100` | `0` | `100` |
| `250` | `100` | `350` |
| `80` | `350` | `430` |

## The original is unchanged

```js
const prices = [100, 250, 80];

prices.map(p => p * 2);

console.log(prices); // [100, 250, 80]
```

## Chaining

Because `filter` and `map` return arrays, you can chain them:

```js
const prices = [100, 250, 80];

const result = prices.filter(p => p > 90).map(p => p * 2);

console.log(result); // [200, 500]
```

<!-- ADDED - needs subject-matter check: the explanation of the accumulator, the trace table, and chaining. The learner guide gives one line for each method. -->

## Summary

- `map` returns a new array with every element changed.
- `filter` returns a new array with only the elements that pass a test.
- `reduce` returns a single value, built up with an accumulator and a starting value.
