---
title: "The for loop and counting backwards"
module: KM-02
section: KM-02-S23
components:
  - KM-02-KT05-KT0504
  - KM-02-KT05-KT0508
estimated_minutes: 7
outcomes:
  - "Write a for loop and explain its three parts."
  - "Explain how a for loop compares with a while loop."
  - "Write a for loop that counts backwards."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.5, p.15 (KM-02-KT05): KT0504, KT0508"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT05 Iteration (Loops), Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT05 Iteration (Loops), Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0501"
status: draft
audio_script: |
  This section is about the for loop, the loop you will use most often when you know how many times to repeat something.
  A for loop packs the three parts of a loop into a single line, written inside brackets and separated by semicolons. First, the starting value, for example let i equals zero. Second, the condition, for example i less than five. Third, the update, for example i plus plus. Then comes the block of code inside curly braces.
  JavaScript does these in order. It runs the starting step once. It checks the condition. If true, it runs the block, then the update, then checks the condition again. It keeps going until the condition is false.
  A for loop does the same job as a while loop, but it keeps everything about the counting in one place, which makes it easier to read. That is why it is the usual choice for counting.
  The variable that counts is often called a counter, and i is the traditional name.
  Now counting backwards. Instead of starting low and adding, start at the high number, check that the counter is still at least the end value, and decrease the counter each time with i minus minus. So to count down from five to one, start at five, continue while i is at least one, and subtract one each time.
  Always check where the counter starts, where it stops and how it changes.
glossary_terms:
  - for loop
  - counter
  - decrement
---
# The for loop and counting backwards

**After this section you will be able to:**

- Write a for loop and explain its three parts.
- Explain how a for loop compares with a while loop.
- Write a for loop that counts backwards.

## The for loop

A **for loop** puts the three parts of a loop on one line, inside brackets and separated by semicolons:

```
for (starting value; condition; update) {
  // code to repeat
}
```

```js
for (let i = 0; i < 5; i++) {
  console.log(i);
}
```

Output: `0 1 2 3 4`, each on its own line.

JavaScript works through it in this order:

1. Run the starting step once: `let i = 0`.
2. Check the condition: `i < 5`. If it is `false`, stop.
3. Run the block of code.
4. Run the update: `i++`. Then go back to step 2.

The variable that counts is called a **counter**. The name `i` is the traditional choice.

## for or while?

A for loop does the same job as a while loop, but it keeps everything about the counting in one place. That makes it easier to read, so it is the usual choice when you know how many times to repeat.

```js
let result = "";

for (let i = 0; i < 5; i++) {
  result += i + " ";
}

console.log(result); // 0 1 2 3 4
```

## Counting backwards

To count backwards, start at the high number, keep going while the counter is at least the end value, and **decrease** the counter with `i--`.

```js
let result = "";

for (let i = 5; i >= 1; i--) {
  result += i + " ";
}

console.log(result); // 5 4 3 2 1
```

`i--` is a shortcut for `i = i - 1`.

<!-- ADDED - needs subject-matter check: the -- shortcut. -->

## Check your loop

Before you run a loop, ask three questions:

- Where does the counter **start**?
- Where does it **stop**? (Look at the condition, and whether it uses `<` or `<=`.)
- How does it **change** each time?

## Summary

- A for loop has a starting value, a condition and an update on one line.
- It does the same job as a while loop, but it is easier to read when counting.
- To count backwards, start high, use `>=` in the condition and decrease with `i--`.
