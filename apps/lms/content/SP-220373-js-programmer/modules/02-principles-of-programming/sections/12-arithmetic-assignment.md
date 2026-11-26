---
title: "Arithmetic and assignment operators"
module: KM-02
section: KM-02-S12
components:
  - KM-02-KT08-KT0801
  - KM-02-KT08-KT0802
estimated_minutes: 6
outcomes:
  - "Explain what an operator and an operand are."
  - "Use the arithmetic operators +, -, *, / and %."
  - "Use the assignment operator = and the shortcuts +=, -=, *= and /=."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.8, p.16 (KM-02-KT08): KT0801, KT0802"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT08 Operators, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT08 Operators, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0801"
status: draft
audio_script: |
  This section introduces operators, the symbols that make a program do things with values.
  An operator performs an operation on values, and the values it works on are called operands. In five plus three, the plus sign is the operator and the five and three are the operands. Operators are fundamental for calculations, logic and controlling the flow of a program.
  First, the arithmetic operators. Plus adds. Minus subtracts. The star multiplies. The slash divides, and note that it gives a decimal when needed, so ten divided by four is two point five. And the percent sign gives the remainder after division, so seven percent two is one, because two goes into seven three times with one left over. The remainder is handy for things like packing items into bags and seeing what is left.
  Second, the assignment operator, the single equals sign. It assigns the value on the right to the variable on the left. It does not mean equals in the maths sense, and it does not compare anything. Comparing is done with double or triple equals, which you meet shortly.
  There are also shortcuts that combine arithmetic with assignment. Plus equals adds to the variable and stores the result. So x plus equals five means x becomes x plus five. Minus equals, times equals and divide equals work the same way.
  Try each one in the console and predict the answer first.
glossary_terms:
  - operator
  - operand
  - arithmetic operator
  - assignment operator
  - remainder
---
# Arithmetic and assignment operators

**After this section you will be able to:**

- Explain what an operator and an operand are.
- Use the arithmetic operators +, -, *, / and %.
- Use the assignment operator = and the shortcuts +=, -=, *= and /=.

## Operators and operands

An **operator** is a symbol that performs an operation on values. Operators are fundamental for calculations, logic and controlling a program. The values an operator works on are called **operands**.

In `5 + 3`, the operator is `+` and the operands are `5` and `3`.

## Arithmetic operators

Arithmetic operators perform mathematical operations:

| Operator | Meaning | Example | Result |
|---|---|---|---|
| `+` | add | `5 + 3` | `8` |
| `-` | subtract | `9 - 4` | `5` |
| `*` | multiply | `4 * 2` | `8` |
| `/` | divide | `10 / 4` | `2.5` |
| `%` | remainder | `7 % 2` | `1` |

```js
let sum = 5 + 3;
let remainder = 7 % 2;
let quotient = 10 / 4;

console.log(sum, remainder, quotient); // 8 1 2.5
```

The remainder operator `%` gives what is left over after dividing. Seven divided by two is three with one left over, so `7 % 2` is `1`. It is useful when you pack items into bags and want to know how many are left.

## The assignment operator

The assignment operator `=` assigns the value on its right to the variable on its left.

```js
let x = 10; // = assigns 10 to x
```

It does not mean "equals" as in mathematics, and it does not compare anything. Comparing is done with `==` or `===`, which you will meet in a later section.

## Shortcuts: += -= *= /=

These shortcuts do an arithmetic operation and assign the result in one step.

```js
let x = 10;

x += 5;          // the same as x = x + 5
console.log(x);  // 15

x -= 3;          // the same as x = x - 3
console.log(x);  // 12

x *= 2;          // the same as x = x * 2
console.log(x);  // 24
```

<!-- ADDED - needs subject-matter check: the shortcut operators +=, -=, *= and /=. The curriculum names the assignment operator only. -->

## Summary

- An operator performs an operation on operands.
- Arithmetic operators are `+`, `-`, `*`, `/` and `%` (remainder).
- `=` assigns a value to a variable. `+=`, `-=`, `*=` and `/=` combine an operation with assignment.
