---
title: "Global scope and why to limit it"
module: KM-02
section: KM-02-S36
components:
  - KM-02-KT10-KT1003
  - KM-02-KT02-KT0203
estimated_minutes: 6
outcomes:
  - "Explain what a global variable is and where it can be used."
  - "Explain why too many global variables cause problems."
  - "Explain what happens when a local variable has the same name as a global one."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.2, pp.13-14 (KM-02-KT02): KT0203"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT02 JavaScript Variables, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT02 JavaScript Variables, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0201"
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.10, p.17 (KM-02-KT10): KT1003"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT10 Scope, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT10 Scope, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC1001"
status: draft
audio_script: |
  This section is about global scope, which is the opposite of local scope.
  A variable declared outside of any function or block has global scope. A global variable can be used anywhere in the script, including inside functions. That is convenient: you declare it once, and every function can read it.
  But the convenience has a cost. A global variable can be changed from anywhere in the program. When something goes wrong, any part of the code could be the cause, which makes bugs hard to find. Globals also cause name conflicts, when two parts of a program unknowingly use the same name, and they reduce modularity, because functions that rely on globals cannot easily be reused elsewhere.
  Now what happens when a local variable has the same name as a global one? The local variable hides the global inside its own scope. This is called shadowing. Inside the function you see the local value, but outside, the global is unchanged.
  Remember the direction of visibility. Code in an inner scope can see variables from the outer scopes around it, but code in the outer scope cannot see into the inner one.
  The good habit is to keep variables as local as possible, and to pass information into functions through parameters and out through return values, instead of relying on globals.
glossary_terms:
  - global scope
  - global variable
  - shadowing
---
# Global scope and why to limit it

**After this section you will be able to:**

- Explain what a global variable is and where it can be used.
- Explain why too many global variables cause problems.
- Explain what happens when a local variable has the same name as a global one.

## Global scope

A variable declared **outside** of any function or block has **global scope**. A **global variable** can be used anywhere in the script, including inside functions.

```js
let site = "GRIT Hub";

function showSite() {
  console.log(site); // GRIT Hub
}

showSite();
```

Global variables are convenient: you declare them once and every function can read them.

## Why limit global variables?

Global variables can be changed from anywhere in the program.

```js
let count = 0;

function increase() {
  count++;
}

increase();
increase();

console.log(count); // 2
```

Too many global variables cause problems:

- **Bugs are hard to find**, because any part of the code could have changed the value.
- **Name conflicts** happen when two parts of a program use the same name.
- **Less modularity**: functions that rely on globals are harder to reuse elsewhere.

## Shadowing

If a local variable has the same name as a global variable, the local one **hides** the global inside its own scope. This is called **shadowing**.

```js
let level = "global";

function show() {
  let level = "local";
  console.log(level); // local
}

show();
console.log(level);   // global
```

Inside `show()`, you see the local value. Outside, the global value is unchanged.

<!-- ADDED - needs subject-matter check: the term shadowing and the explanation of name conflicts and modularity. The learner guide says only that globals can be modified anywhere and can lead to bugs. -->

## Which scopes can see which variables?

Code in an **inner** scope can see variables from the **outer** scopes around it. Code in an outer scope **cannot** see into an inner scope.

## A good habit

Keep variables as local as possible. Pass information **into** functions with parameters and **out** with `return`, instead of relying on global variables.

## Summary

- A global variable is declared outside any function or block and can be used anywhere.
- Too many global variables cause bugs, name conflicts and less modular code.
- A local variable with the same name as a global one hides it inside its own scope.
