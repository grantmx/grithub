---
title: "Implicit conversion and coercion"
module: KM-02
section: KM-02-S10
components:
  - KM-02-KT07-KT0701
  - KM-02-KT07-KT0702
  - KM-02-KT08-KT0808
estimated_minutes: 7
outcomes:
  - "Explain what type conversion and type coercion are."
  - "Predict the result when JavaScript converts a value automatically."
  - "Explain why the + operator behaves differently from other arithmetic operators."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.7, p.16 (KM-02-KT07): KT0701, KT0702"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT07 Type Conversions, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT07 Type Conversions, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0701"
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.8, p.16 (KM-02-KT08): KT0808"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT08 Operators, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT08 Operators, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0801"
status: draft
audio_script: |
  This section is about what happens when JavaScript changes the type of a value for you.
  Type conversion is the process of converting a value from one data type to another. It exists so that values can be compared, calculated with or displayed. There are two kinds. Implicit conversion, also called type coercion, happens automatically when you mix types. Explicit conversion is when you do it yourself on purpose, which we cover in the next section.
  Here are the rules to remember. When you use the plus sign and one side is a string, JavaScript turns the other side into text and joins them. So the text five plus the number two gives the text fifty-two, not seven.
  With the other arithmetic operators, minus, times and divide, JavaScript tries to turn both sides into numbers. So the text five times two gives ten, and the text five minus one gives four.
  Booleans become numbers in calculations: true becomes one and false becomes zero. And null becomes zero.
  If JavaScript cannot turn a value into a number, the result is NaN, which stands for not a number.
  The lesson is that the same-looking line of code can behave very differently depending on the types involved. Coercion is convenient but it can surprise you, so you must know the rules.
glossary_terms:
  - type conversion
  - implicit conversion
  - NaN
---
# Implicit conversion and coercion

**After this section you will be able to:**

- Explain what type conversion and type coercion are.
- Predict the result when JavaScript converts a value automatically.
- Explain why the + operator behaves differently from other arithmetic operators.

## What is type conversion?

**Type conversion** is the process of converting a value from one data type to another. It makes sure values can be compared, calculated with or displayed.

There are two kinds:

- **Implicit conversion**, also called **type coercion**, happens automatically when you mix types.
- **Explicit conversion** is when you convert a value yourself on purpose. The next section covers it.

## Coercion in action

```js
console.log("5" + 2);   // 52
console.log("5" * 2);   // 10
console.log(true + 1);  // 2
console.log(null + 1);  // 1
```

What happened in each line?

- `"5" + 2`: one side is a string, so `+` converts the number to text and **joins** them. The result is the string `"52"`.
- `"5" * 2`: `*` only works with numbers, so the string is converted to a number. The result is `10`.
- `true + 1`: `true` becomes `1`, so the result is `2`.
- `null + 1`: `null` becomes `0`, so the result is `1`.

## + is different

The `+` operator does two jobs: it adds numbers and it joins strings. Because of this, it behaves differently from `-`, `*` and `/`.

```js
console.log("5" + 1); // 51
console.log("5" - 1); // 4
```

- If either side of `+` is a string, `+` joins.
- `-`, `*` and `/` try to turn both sides into numbers.

## When conversion fails

If JavaScript cannot turn a value into a number, the result is `NaN`, which means "not a number".

```js
console.log("hello" * 2); // NaN
```

<!-- ADDED - needs subject-matter check: the explanation of NaN. -->

## Summary

- Implicit conversion (type coercion) is JavaScript changing a type for you.
- If either side of `+` is a string, the result is joined text. `-`, `*` and `/` convert to numbers.
- `true` becomes `1`, `false` becomes `0` and `null` becomes `0` in calculations.
