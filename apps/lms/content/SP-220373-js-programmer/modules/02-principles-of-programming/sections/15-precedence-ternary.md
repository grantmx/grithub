---
title: "Statements, expressions, precedence and the ternary operator"
module: KM-02
section: KM-02-S15
components:
  - KM-02-KT08-KT0807
  - KM-02-KT08-KT0809
  - KM-02-KT08-KT0810
estimated_minutes: 8
outcomes:
  - "Explain the difference between a statement and an expression."
  - "Use operator precedence and brackets to predict the result of an expression."
  - "Write a conditional (ternary) expression."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.8, p.16 (KM-02-KT08): KT0807, KT0809, KT0810"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT08 Operators, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT08 Operators, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0801"
status: draft
audio_script: |
  This section is about how JavaScript works out an expression, and a handy shortcut for making a choice.
  First, the difference between a statement and an expression. An expression produces a value. Three plus four is an expression, because it works out to seven. A statement performs an action. Declaring a variable, an if, or a for loop are statements. A useful test is to ask whether it produces a value.
  Second, operator precedence, which is the order in which operators are applied. In two plus three times four, multiplication happens first, so the answer is fourteen, not twenty. This is the same order you know from maths. If you want a different order, use brackets. Two plus three in brackets, times four, gives twenty. When operators have the same precedence, JavaScript works from left to right, so ten minus four minus three is three. For logical operators, AND is worked out before OR.
  Tip: even when you know the rules, add brackets to make your intention obvious to the reader.
  Third, the conditional operator, also called the ternary operator. It is a shortcut for choosing between two values. You write a condition, a question mark, the value if true, a colon, and the value if false. For example, age at least eighteen, question mark, adult, colon, minor. It is the only operator that has three parts, which is why it is called ternary.
glossary_terms:
  - statement
  - expression
  - operator precedence
  - conditional (ternary) operator
---
# Statements, expressions, precedence and the ternary operator

**After this section you will be able to:**

- Explain the difference between a statement and an expression.
- Use operator precedence and brackets to predict the result of an expression.
- Write a conditional (ternary) expression.

## Statements and expressions

An **expression** produces a value. A **statement** performs an action.

- Expressions: `3 + 4` and `x * 2` both work out to a value.
- Statements: `let x = 5`, `if` and `for` each perform an action.

A useful test is to ask: does it produce a value? If yes, it is an expression.

## Operator precedence

**Operator precedence** is the order in which operators are applied.

```js
console.log(2 + 3 * 4);   // 14
console.log((2 + 3) * 4); // 20
```

Multiplication happens before addition, so `2 + 3 * 4` is `2 + 12`, which is `14`. Brackets change the order, so `(2 + 3) * 4` is `5 * 4`, which is `20`.

When operators have the same precedence, JavaScript works from left to right:

```js
console.log(10 - 4 - 3); // 3
```

Here is a rough guide, from highest to lowest:

| Order | Operators |
|---|---|
| 1 | Brackets `( )` |
| 2 | `!` |
| 3 | `*`, `/`, `%` |
| 4 | `+`, `-` |
| 5 | `<`, `>`, `<=`, `>=`, `==`, `===` |
| 6 | `&&` |
| 7 | `\|\|` |
| 8 | Assignment (`=`, `+=` and so on) |

<!-- ADDED - needs subject-matter check: the precedence table. The learner guide gives one example, 2 + 3 * 4. -->

Even when you know these rules, add brackets to make your intention clear to the reader.

## The conditional (ternary) operator

The **conditional operator** is a shortcut for choosing between two values. It is also called the **ternary operator**.

```
condition ? valueIfTrue : valueIfFalse
```

```js
let age = 18;
let status = (age >= 18) ? "adult" : "minor";

console.log(status); // adult
```

It is the only JavaScript operator that works with three operands, which is why it is called ternary.

<!-- ADDED - needs subject-matter check: the ternary operator is the only operator with three operands. -->

## Summary

- An expression produces a value. A statement performs an action.
- Precedence decides which operator is applied first. Use brackets to change or clarify the order.
- `condition ? valueIfTrue : valueIfFalse` is a shortcut for choosing between two values.
