---
title: "Repeating code: iteration and the while loop"
module: KM-02
section: KM-02-S22
components:
  - KM-02-KT05-KT0501
  - KM-02-KT05-KT0502
  - KM-02-KT05-KT0503
estimated_minutes: 7
outcomes:
  - "Explain what iteration and a loop are."
  - "Write a while loop with a starting value, a condition and an update."
  - "Trace a while loop pass by pass."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.5, p.15 (KM-02-KT05): KT0501, KT0502, KT0503"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT05 Iteration (Loops), Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT05 Iteration (Loops), Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0501"
status: draft
audio_script: |
  This section introduces loops, which let a program repeat code without you writing it out many times.
  Iteration is the process of executing a block of code repeatedly. Each single pass through the block is one iteration. A loop is the structure that does the repeating. Loops reduce code duplication and let programs work through collections of data efficiently. Imagine printing the numbers from one to a thousand: you would never write a thousand lines.
  The first loop is while. It repeats a block of code as long as a condition stays true. Before each pass, JavaScript checks the condition. If it is true, it runs the block. If it is false, the loop ends and the program carries on after it.
  A working loop has three parts. A starting value, set before the loop. A condition, checked before every pass. And an update, inside the loop, that moves the value towards the point where the condition becomes false. For example, start i at zero, keep going while i is less than five, and add one to i each time.
  The update matters. If you forget it, the condition stays true forever and the loop never ends. That is called an infinite loop, and it can freeze your browser.
  Tracing is a great skill. Write down the value of the variable on each pass, and you can predict exactly what the loop does.
video_outline:
  - "Show a while loop on screen with a small table beside it that tracks the value of i, the condition and the output for each pass."
  - "Step through the loop one pass at a time and highlight the line that is running."
  - "Remove the update line to show why the loop would never end."
glossary_terms:
  - iteration
  - loop
  - while loop
  - infinite loop
---
# Repeating code: iteration and the while loop

**After this section you will be able to:**

- Explain what iteration and a loop are.
- Write a while loop with a starting value, a condition and an update.
- Trace a while loop pass by pass.

## Why loops?

**Iteration** means executing a block of code repeatedly. Each single pass through the block is one iteration. A **loop** is the structure that does the repeating.

Loops reduce code duplication and let a program work through collections of data. Think about printing the numbers from 1 to 1000. You would never write 1000 lines by hand.

## The while loop

A **while loop** repeats a block of code as long as a condition is `true`.

```js
let i = 0;

while (i < 5) {
  console.log(i);
  i++;
}
```

Output: `0 1 2 3 4`, each on its own line.

A working loop has three parts:

1. **A starting value**, set before the loop: `let i = 0;`
2. **A condition**, checked before every pass: `i < 5`
3. **An update**, inside the loop: `i++` (this adds 1 to `i`)

`i++` is a shortcut for `i = i + 1`.

<!-- ADDED - needs subject-matter check: the ++ shortcut. -->

## Tracing a loop

Tracing means writing down what happens on each pass.

| Pass | `i` before | Condition `i < 5` | Prints | `i` after |
|---|---|---|---|---|
| 1 | 0 | true | 0 | 1 |
| 2 | 1 | true | 1 | 2 |
| 3 | 2 | true | 2 | 3 |
| 4 | 3 | true | 3 | 4 |
| 5 | 4 | true | 4 | 5 |
| (end) | 5 | false | | |

On the sixth check, the condition is `false`, so the loop ends.

## Adding up with a loop

```js
let total = 0;
let count = 1;

while (count <= 5) {
  total += count;
  count++;
}

console.log(total); // 15
```

The loop adds `1 + 2 + 3 + 4 + 5`.

## Infinite loops

If you forget the update, the condition stays `true` forever. This is called an **infinite loop**. It can freeze your browser tab. Always check that something inside the loop moves the condition towards `false`.

<!-- ADDED - needs subject-matter check: the explanation of infinite loops. -->

## Summary

- A loop repeats a block of code. One pass is one iteration.
- A while loop has a starting value, a condition and an update.
- Tracing a loop pass by pass helps you predict what it does.
