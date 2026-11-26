---
title: "Switch statements"
module: KM-02
section: KM-02-S18
components:
  - KM-02-KT09-KT0911
estimated_minutes: 6
outcomes:
  - "Explain when a switch statement is a good choice."
  - "Write a switch statement with case, break and default."
  - "Explain what happens when break is left out."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.9, pp.16-17 (KM-02-KT09): KT0911"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT09 Conditional Statements for Control Flow, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT09 Conditional Statements for Control Flow, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0901"
status: draft
audio_script: |
  This section is about the switch statement, which is a tidy way to choose between many fixed values.
  Imagine you have a day number and you want the day name. You could write a long chain of else if statements, but a switch is clearer. You write the word switch followed by the value you want to check, in brackets. Inside curly braces you write a series of cases. Each case has a value to match and the code to run if it matches.
  JavaScript compares the value with each case in turn, using strict equality. That means the type must match as well as the value, so the text five does not match a case written as the number five.
  The break keyword is very important. When a case matches, JavaScript runs its code, and break tells it to leave the switch. If you forget break, JavaScript carries on and runs the code of the next case as well, and the next, until it finds a break or the end. We call this fall-through, and it is a common cause of bugs.
  Finally, the default case. It runs when no case matches, a bit like the final else in an if chain. It is good practice to include one.
  Use a switch when you are comparing one value against several fixed options, and use if when you need ranges or complex conditions.
glossary_terms:
  - switch statement
  - case
  - default
  - fall-through
---
# Switch statements

**After this section you will be able to:**

- Explain when a switch statement is a good choice.
- Write a switch statement with case, break and default.
- Explain what happens when break is left out.

<!-- ADDED - needs subject-matter check: this whole section. The curriculum lists "Switch statement" (KT0911), but neither the learner guide nor the facilitator guide teaches it. -->

## Choosing between many values

A **switch statement** compares one value against a list of possible matches, called **cases**. It is a tidy alternative to a long chain of `else if` statements when you are checking one value against several fixed options.

```js
let day = 3;
let name;

switch (day) {
  case 1:
    name = "Monday";
    break;
  case 2:
    name = "Tuesday";
    break;
  case 3:
    name = "Wednesday";
    break;
  default:
    name = "Another day";
}

console.log(name); // Wednesday
```

Here is how it works:

- `switch (day)` is the value to check.
- Each `case` is a value to match, followed by a colon and the code to run.
- JavaScript compares `day` with each case in turn, using strict equality (`===`). So the type must match as well as the value.
- `default` runs when no case matches. It works like the final `else` in an `if` chain.

## break

The `break` keyword leaves the switch. Without it, JavaScript carries on and runs the code of the next case too. This is called **fall-through**.

```js
let level = 2;

switch (level) {
  case 1:
    console.log("Level 1");
  case 2:
    console.log("Level 2");
  case 3:
    console.log("Level 3");
}
```

Output:

```
Level 2
Level 3
```

Both lines are printed, because there is no `break` after case 2. Fall-through is a common cause of bugs, so add a `break` at the end of each case unless you really want it.

## switch or if?

- Use `switch` when you compare **one value** against several **fixed options**.
- Use `if` when you need ranges (such as `score >= 50`) or complex conditions.

## Summary

- A `switch` compares one value with several `case` values using strict equality.
- `break` ends a case. Without it, JavaScript falls through to the next case.
- `default` runs when no case matches.
