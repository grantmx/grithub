---
title: "Nested loops and looping backwards through data"
module: KM-02
section: KM-02-S26
components:
  - KM-02-KT05-KT0510
  - KM-02-KT05-KT0513
estimated_minutes: 7
outcomes:
  - "Explain what a nested loop is and how many times its inner body runs."
  - "Use nested loops to build a grid and to compare two arrays."
  - "Loop backwards through an array."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.5, p.15 (KM-02-KT05): KT0510, KT0513"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT05 Iteration (Loops), Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT05 Iteration (Loops), Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0501"
status: draft
audio_script: |
  This section is about loops inside loops, and about looping backwards through data.
  A nested loop is a loop placed inside another loop. The outer loop controls the big steps, and the inner loop controls the small steps. The key idea is that for every single pass of the outer loop, the inner loop runs completely from start to finish. So if the outer loop runs three times and the inner loop runs two times, the inner body runs three times two, which is six times in total.
  Nested loops are used to compare or combine items. Two examples. First, building a grid or table, where the outer loop is the rows and the inner loop is the columns, like a multiplication table. Second, comparing two arrays: for each element of the first array, loop through the second array to see whether the same value appears.
  Now looping backwards. To go through an array from the end to the start, set the counter to length minus one, keep going while it is at least zero, and subtract one each time.
  You can also combine reverse looping with nested loops for deeper logic. A matrix is an array of arrays. Row by row and item by item, nested loops let you visit every cell, forwards or backwards.
  Always trace a nested loop on paper first, with a column for the outer counter and one for the inner counter.
video_outline:
  - "Show a nested loop with a small grid beside it that fills in cell by cell as the loop runs."
  - "Highlight the outer counter and the inner counter in two different colours as they change."
  - "Run the same loop with the inner loop going backwards."
glossary_terms:
  - nested loop
  - inner loop
  - outer loop
  - matrix
---
# Nested loops and looping backwards through data

**After this section you will be able to:**

- Explain what a nested loop is and how many times its inner body runs.
- Use nested loops to build a grid and to compare two arrays.
- Loop backwards through an array.

## A loop inside a loop

A **nested loop** is a loop placed inside another loop. The **outer loop** controls the big steps and the **inner loop** controls the small steps.

For every single pass of the outer loop, the inner loop runs completely from start to finish.

```js
for (let i = 0; i < 3; i++) {
  for (let j = 0; j < 2; j++) {
    console.log(`i=${i}, j=${j}`);
  }
}
```

Output:

```
i=0, j=0
i=0, j=1
i=1, j=0
i=1, j=1
i=2, j=0
i=2, j=1
```

The outer loop runs 3 times and the inner loop runs 2 times for each of those, so the inner body runs 3 × 2 = 6 times in total.

## Building a grid

The outer loop can be the rows and the inner loop the columns. This builds a small multiplication table.

```js
for (let row = 1; row <= 3; row++) {
  let line = "";
  for (let col = 1; col <= 3; col++) {
    line += row * col + " ";
  }
  console.log(line);
}
```

Output:

```
1 2 3
2 4 6
3 6 9
```

## Comparing two arrays

For each element of the first array, loop through the second array to see whether the same value appears.

```js
const a = ["red", "green", "blue"];
const b = ["blue", "yellow", "red"];

for (const x of a) {
  for (const y of b) {
    if (x === y) {
      console.log("Common: " + x);
    }
  }
}
```

Output: `Common: red` and then `Common: blue`.

## Looping backwards through data

To go through an array from the end to the start, set the counter to `length - 1`, keep going while it is at least `0`, and decrease it.

```js
const items = ["a", "b", "c"];

for (let i = items.length - 1; i >= 0; i--) {
  console.log(items[i]);
}
```

Output: `c`, `b`, `a`, each on its own line.

## Loops in loops, backwards

A **matrix** is an array of arrays, like a table with rows and columns. You can combine nested loops with reverse looping to visit every cell, forwards or backwards.

```js
const grid = [[1, 2], [3, 4]];

for (let r = grid.length - 1; r >= 0; r--) {
  for (let c = 0; c < grid[r].length; c++) {
    console.log(grid[r][c]);
  }
}
```

Output: `3`, `4`, `1`, `2`, each on its own line. The rows are visited from last to first.

<!-- ADDED - needs subject-matter check: the matrix (array of arrays) example. -->

## Summary

- A nested loop is a loop inside a loop. The inner loop runs fully for every pass of the outer loop.
- Use nested loops to build grids and to compare two arrays.
- To loop backwards, start at `length - 1`, continue while `i >= 0`, and use `i--`.
