---
title: "do...while and for...in loops"
module: KM-02
section: KM-02-S24
components:
  - KM-02-KT05-KT0505
  - KM-02-KT05-KT0506
estimated_minutes: 7
outcomes:
  - "Explain how a do...while loop differs from a while loop."
  - "Write a do...while loop."
  - "Use a for...in loop to go through the keys of an object."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.5, p.15 (KM-02-KT05): KT0505, KT0506"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT05 Iteration (Loops), Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT05 Iteration (Loops), Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0501"
status: draft
audio_script: |
  This section covers two more loops: do while, and for in.
  The do while loop is a close cousin of while, with one important difference. A while loop checks its condition first, so if the condition is false at the start, the block never runs. A do while loop runs the block first and checks the condition afterwards. That means the block always runs at least once. You write the word do, then the block, then while and the condition in brackets, and finish with a semicolon.
  When is that useful? When you must do something at least once, for example showing a menu to a user and then asking whether they want to see it again.
  The for in loop is different, because it is made for objects. An object stores data as pairs, each with a key, which is the name, and a value. The for in loop goes through all the keys of the object, one by one. Inside the loop, you use the key to look up the value, using square brackets.
  Remember that for in gives you the keys, the names, not the values. To get the value, you use the object with the key in square brackets.
  For arrays, you will usually prefer a normal for loop or for of, which the next section covers.
glossary_terms:
  - do...while loop
  - for...in loop
  - key
  - property
---
# do...while and for...in loops

**After this section you will be able to:**

- Explain how a do...while loop differs from a while loop.
- Write a do...while loop.
- Use a for...in loop to go through the keys of an object.

## The do...while loop

A **do...while loop** runs its block first and checks the condition afterwards. This means the block always runs **at least once**.

```js
let i = 0;

do {
  console.log(i);
  i++;
} while (i < 5);
```

Output: `0 1 2 3 4`, each on its own line.

Compare this with a `while` loop when the condition is `false` from the start:

```js
let n = 10;

do {
  console.log("Runs once");
  n++;
} while (n < 5);
```

Here the condition `n < 5` is `false` from the start, but `"Runs once"` is still printed one time. A `while` loop with the same condition would never run.

Notice the semicolon after the `while (...)` at the end of a `do...while`.

## The for...in loop

A **for...in loop** goes through the **keys** of an **object**. An object stores data as **properties**, and each property has a **key** (the name) and a value.

```js
const person = { name: "Thandi", age: 21 };

for (let key in person) {
  console.log(key + ": " + person[key]);
}
```

Output:

```
name: Thandi
age: 21
```

Two things to notice:

- `key` is the **name** of each property, such as `"name"` and `"age"`. It is not the value.
- To get the value, put the key in square brackets after the object: `person[key]`.

<!-- ADDED - needs subject-matter check: the explanation of why square brackets are used with the key. -->

For arrays you will usually prefer a normal `for` loop or a `for...of` loop, which the next section covers.

<!-- ADDED - needs subject-matter check: for arrays, for...of and for are usually preferred over for...in. -->

## Summary

- A `do...while` loop runs its block once before checking the condition, so it always runs at least once.
- A `for...in` loop goes through the keys of an object.
- Use `object[key]` to get the value that belongs to a key.
