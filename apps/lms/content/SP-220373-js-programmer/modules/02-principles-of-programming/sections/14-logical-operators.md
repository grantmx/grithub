---
title: "Logical operators"
module: KM-02
section: KM-02-S14
components:
  - KM-02-KT08-KT0805
estimated_minutes: 6
outcomes:
  - "Use the logical operators && (AND), || (OR) and ! (NOT)."
  - "Predict the result of combining Boolean values."
  - "Combine comparisons with logical operators."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.8, p.16 (KM-02-KT08): KT0805"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT08 Operators, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT08 Operators, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0801"
status: draft
audio_script: |
  This section is about logical operators, which combine or reverse true and false values.
  There are three. The first is AND, written as two ampersands. It gives true only when both sides are true. So true AND true is true, but true AND false is false. Think of a nightclub that needs both an adult and a ticket.
  The second is OR, written as two vertical bars. It gives true when at least one side is true. It only gives false when both sides are false. Think of a discount that applies if you are a student or a pensioner.
  The third is NOT, written as an exclamation mark. It reverses a Boolean. NOT true is false and NOT false is true.
  These become powerful when you combine them with comparisons. For example, age greater than or equal to eighteen AND has ticket. Each comparison gives true or false, and the logical operator combines those answers into one.
  If an expression gets complicated, use brackets to group parts, so that you and the reader are clear about which part is worked out first.
  Notice that the curriculum calls these logical operators, and in later sections you will use them inside if statements to make decisions.
glossary_terms:
  - logical operator
  - AND
  - OR
  - NOT
---
# Logical operators

**After this section you will be able to:**

- Use the logical operators && (AND), || (OR) and ! (NOT).
- Predict the result of combining Boolean values.
- Combine comparisons with logical operators.

## Logical operators

**Logical operators** combine or reverse Boolean values. There are three:

| Operator | Name | Meaning |
|---|---|---|
| `&&` | AND | `true` only if both sides are `true` |
| `\|\|` | OR | `true` if at least one side is `true` |
| `!` | NOT | reverses a Boolean: `true` becomes `false` |

```js
console.log(true && false); // false
console.log(true || false); // true
console.log(!true);         // false
```

## The results at a glance

| Left side | Right side | AND result | OR result |
|---|---|---|---|
| `true` | `true` | `true` | `true` |
| `true` | `false` | `false` | `true` |
| `false` | `true` | `false` | `true` |
| `false` | `false` | `false` | `false` |

## Combining comparisons

Logical operators become useful when you combine comparisons. Each comparison gives `true` or `false`, and the logical operator turns those answers into one.

```js
let age = 20;
let hasTicket = true;

console.log(age >= 18 && hasTicket); // true
console.log(age < 18 || hasTicket);  // true
console.log(!hasTicket);             // false
```

If an expression gets complicated, use brackets to group the parts:

```js
console.log(!(5 > 3)); // false
```

Here `5 > 3` is `true`, and `!` reverses it to `false`.

## Summary

- `&&` (AND) is `true` only when both sides are `true`.
- `||` (OR) is `true` when at least one side is `true`.
- `!` (NOT) reverses a Boolean.
- Use logical operators to combine comparisons, and use brackets to make the order clear.
