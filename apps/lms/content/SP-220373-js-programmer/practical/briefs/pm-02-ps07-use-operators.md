---
title: "Practical brief: Use operators"
brief_id: PM-02-PS07-BRIEF
module: PM-02
skill: PM-02-PS07
components:
  - PM-02-PS07-PA0701
  - PM-02-PS07-PA0702
  - PM-02-PS07-PA0703
  - PM-02-PS07-PA0704
  - PM-02-PS07-PA0705
  - PM-02-PS07-PA0706
  - PM-02-PS07-PA0707
  - PM-02-PS07-AK0701
  - PM-02-PS07-IAC0701
related_sections: [KM-02-S12, KM-02-S13, KM-02-S10, KM-02-S11, KM-02-S09]
variants: [A, B, C]
variant_rule: "Assign ONE variant per learner. All variants test the same skills and use the same rubric."
rubric: practical/rubrics/pm-02-ps07-use-operators.md
environment: "A code editor (VS Code) and a place to run JavaScript: the browser console or Node.js"
suggested_time: TODO
delivery: TODO (assessment day or online - to be confirmed by GRIT Hub)
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.7 (PM-02-PS07), pp.32-33: PA0701-PA0707, AK0701, IAC0701"
  - "learner_guide_-_Javascript_Programmer_.docx, PM-02 Scope of Application and PM-02-PS07 summary"
status: draft
---

# Practical brief: Use operators

<!-- ADDED - needs subject-matter check: all scenarios, names, figures and data are fictional examples. -->
<!-- ADDED - needs subject-matter check: PA0705 'Compare objects' is interpreted as comparing two objects with === and then comparing their property values. -->
<!-- ADDED - needs subject-matter check: PA0706 'Test or define a relation between two entities' is interpreted as testing a relation between two values with a comparison. -->
<!-- ADDED - needs subject-matter check: PA0707 'with one key difference' is interpreted as showing how a result changes once a value has been converted. -->

## What you will do

You will write a short JavaScript program that uses operators to solve a small, realistic problem. You will use arithmetic and assignment operators, compare values of the same and different types, compare objects, test a relation between two values, and convert a value from one data type to another.

You will be given one scenario (A, B or C). All three ask for the same skills.

## What you need

- A code editor, such as VS Code.
- A place to run your code: your browser console or Node.js.

## What you must hand in (evidence)

1. Your JavaScript file, named `operators.js`, with your code and comments.
2. The output from running your program. Copy the console output as text (this uses less data than a screenshot).
3. Your short written answers for Task 4, Task 5 and Task 7. Write them as comments in your file, one or two sentences each.

## How to work

- Copy the data block for your scenario into the top of your file. Do not change the data.
- Do the tasks in order. Label every printed result, for example `console.log("Total:", total);`.
- Use clear variable names and add a comment for each task.

---

## Variant A: A spaza shop

Thandi runs a small spaza shop. You are helping her check her bread sales and stock. All amounts are in rand. (Fictional example data.)

```js
const pricePerLoaf = 18.50;   // rand
const loavesSold = 12;
const discount = 10;          // rand off the whole sale
const reorderLevel = 15;
const customerBudget = 200;   // rand
let stock = 40;
```

**Task 1: Arithmetic.** Work out the total sale (price per loaf × loaves sold, minus the discount). Then use the remainder operator to find how many loaves are left over when the loaves sold are packed in bags of 5. Print both results.

**Task 2: Assignment.** Reduce `stock` by the loaves sold using `-=`. Save the result in a new variable called `stockAfterSale` and print it. Then add a delivery of 20 loaves to `stock` using `+=` and print `stock`.

**Task 3: Compare values of the same type.** Print the result of `stockAfterSale <= reorderLevel`. Print the result of `loavesSold > 10`.

**Task 4: Compare values of different types.** The till form gives you the quantity as text:

```js
const enteredQuantity = "12";
```

Print the results of `==`, `===`, `!=` and `!==` when you compare `enteredQuantity` with `loavesSold`. In a comment, explain in one or two sentences why `==` and `===` give different answers.

**Task 5: Compare objects.** Use these objects:

```js
const productA = { name: "Bread", price: 18.50 };
const productB = { name: "Bread", price: 18.50 };
const productC = productA;
```

Print `productA === productB`, `productA === productC` and `productA.price === productB.price`. In a comment, explain why the first result is not the same as the third.

**Task 6: Test a relation.** Print whether the customer can afford the total sale (compare the total with `customerBudget`). Print whether the final `stock` is above `reorderLevel`.

**Task 7: Convert a value.** The price arrives as text:

```js
const priceText = "18.50";
```

Convert it to a number with `Number()` and store it in `priceNumber`. Print `typeof` for both. Then print `priceText + 1`, `priceNumber + 1` and `priceNumber * loavesSold`. In a comment, explain the key difference between the first two results.

---

## Variant B: A minibus taxi

A taxi driver wants to check one trip’s income and seats. All amounts are in rand. (Fictional example data.)

```js
const farePerPassenger = 22;   // rand
const passengers = 14;
const fuelCost = 250;          // rand
const targetIncome = 300;      // rand
let seatsFree = 15;
```

**Task 1: Arithmetic.** Work out the trip income (fare × passengers) and the profit after fuel (income minus fuel cost). Then use the remainder operator to find how many passengers are left over after filling rows of 4. Print all three results.

**Task 2: Assignment.** Reduce `seatsFree` by the number of passengers using `-=`. Save the result in a new variable called `seatsAfterBoarding` and print it. Then add 3 seats (passengers get off) using `+=` and print `seatsFree`.

**Task 3: Compare values of the same type.** Print the result of `seatsFree >= 3`. Print the result of `seatsAfterBoarding >= 3`.

**Task 4: Compare values of different types.** The booking sheet gives you the number of passengers as text:

```js
const enteredPassengers = "14";
```

Print the results of `==`, `===`, `!=` and `!==` when you compare `enteredPassengers` with `passengers`. In a comment, explain in one or two sentences why `==` and `===` give different answers.

**Task 5: Compare objects.** Use these objects:

```js
const tripA = { route: "George to Mossel Bay", fare: 22 };
const tripB = { route: "George to Mossel Bay", fare: 22 };
const tripC = tripA;
```

Print `tripA === tripB`, `tripA === tripC` and `tripA.fare === tripB.fare`. In a comment, explain why the first result is not the same as the third.

**Task 6: Test a relation.** Print whether the income reaches `targetIncome`. Print whether the profit after fuel is at least 100.

**Task 7: Convert a value.** The fare arrives as text:

```js
const fareText = "22";
```

Convert it to a number with `Number()` and store it in `fareNumber`. Print `typeof` for both. Then print `fareText + 1`, `fareNumber + 1` and `fareNumber * passengers`. In a comment, explain the key difference between the first two results.

---

## Variant C: A data bundle

You are building a small checker for a mobile data bundle. All sizes are in megabytes (MB). (Fictional example data.)

```js
const bundleSizeMB = 1024;
const lowDataLimitMB = 200;
let usedMB = 640;
```

**Task 1: Arithmetic.** Work out the data remaining (bundle size minus used) and half of the bundle size. Then use the remainder operator to find what is left when the data remaining is divided by 100. Print all three results.

**Task 2: Assignment.** Add 200 MB for a video using `+=` and print `usedMB`. Then take off 50 MB of credit using `-=` and print `usedMB` again.

**Task 3: Compare values of the same type.** Print the result of `usedMB > bundleSizeMB / 2`. Print the result of `usedMB >= bundleSizeMB`.

**Task 4: Compare values of different types.** The app gives you the usage as text:

```js
const enteredUsage = "790";
```

Print the results of `==`, `===`, `!=` and `!==` when you compare `enteredUsage` with `usedMB`. In a comment, explain in one or two sentences why `==` and `===` give different answers.

**Task 5: Compare objects.** Use these objects:

```js
const bundleA = { name: "Monthly", sizeMB: 1024 };
const bundleB = { name: "Monthly", sizeMB: 1024 };
const bundleC = bundleA;
```

Print `bundleA === bundleB`, `bundleA === bundleC` and `bundleA.sizeMB === bundleB.sizeMB`. In a comment, explain why the first result is not the same as the third.

**Task 6: Test a relation.** Work out the data remaining now and print whether it is at or below `lowDataLimitMB`. Print whether `usedMB` is below `bundleSizeMB`.

**Task 7: Convert a value.** The size arrives as text:

```js
const usageText = "512";
```

Convert it to a number with `Number()` and store it in `usageNumber`. Print `typeof` for both. Then print `usageText + 1`, `usageNumber + 1` and `usageNumber * 2`. In a comment, explain the key difference between the first two results.
