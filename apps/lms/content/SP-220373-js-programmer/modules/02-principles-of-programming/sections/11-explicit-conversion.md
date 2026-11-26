---
title: "Converting values on purpose"
module: KM-02
section: KM-02-S11
components:
  - KM-02-KT07-KT0703
  - KM-02-KT07-KT0704
  - KM-02-KT07-KT0705
  - KM-02-KT07-KT0706
estimated_minutes: 9
outcomes:
  - "Convert between strings and numbers, and between arrays and strings."
  - "Convert values between primitive types."
  - "Explain how whole numbers and decimals are converted."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.7, p.16 (KM-02-KT07): KT0703, KT0704, KT0705, KT0706"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT07 Type Conversions, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT07 Type Conversions, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0701"
status: draft
audio_script: |
  This section is about converting values on purpose, which we call explicit conversion. You choose the conversion instead of leaving it to JavaScript.
  Start with strings and numbers, because data from forms and files usually arrives as text. To turn text into a number you have three tools. Number converts the whole text, and gives NaN if the text is not a valid number. parseInt reads a whole number from the text. And parseFloat reads a number with decimals. To go the other way, use String or the toString method to turn a number into text.
  Next, arrays and strings. An array is a list. The toString method turns an array into one piece of text with commas. The join method does the same but lets you choose the separator, like a dash. And the split method goes the other way: you give it a separator, and it cuts the text into an array.
  Then conversions between primitive types. Boolean converts a value to true or false. Zero and empty text become false, while most other values become true. String of false gives the text false, and Number of true gives one.
  Finally whole numbers and decimals. Division can produce a decimal, so five divided by two is two point five. To go back to a whole number, Math floor rounds down, Math round rounds to the nearest, and parseInt cuts off the decimals.
  Remember: in JavaScript, whole numbers and decimals are both the Number type.
glossary_terms:
  - explicit conversion
  - Number()
  - parseInt()
  - parseFloat()
  - String()
  - join()
  - split()
---
# Converting values on purpose

**After this section you will be able to:**

- Convert between strings and numbers, and between arrays and strings.
- Convert values between primitive types.
- Explain how whole numbers and decimals are converted.

## Converting values on purpose

Last section, JavaScript converted types for you. With **explicit conversion**, you choose the conversion yourself. This matters because data from forms and files usually arrives as text.

## Strings and numbers

To turn text into a number, you can use `Number()`, `parseInt()` or `parseFloat()`. To turn a number into text, use `String()` or `.toString()`.

```js
console.log(Number("123"));       // 123
console.log(parseInt("42"));      // 42
console.log(parseFloat("3.14"));  // 3.14
console.log(String(123));         // 123
console.log((123).toString());    // 123
```

- `Number()` converts the whole text. If the text is not a valid number, it gives `NaN`.
- `parseInt()` reads a whole number from the text.
- `parseFloat()` reads a number with decimals.

A common problem is adding numbers that arrive as text:

```js
console.log("20" + 5);         // 205
console.log(Number("20") + 5); // 25
```

## Arrays and strings

An **array** is an ordered list of values. You can convert an array to text, and text to an array:

```js
console.log([1, 2, 3].toString()); // 1,2,3
console.log([1, 2, 3].join("-"));  // 1-2-3
console.log("a,b,c".split(","));   // ["a", "b", "c"]
```

- `.toString()` joins the items into one piece of text, separated by commas.
- `.join()` does the same, but you choose the separator.
- `.split()` cuts text into an array. You tell it what to cut at.

## Between primitive types

```js
console.log(Boolean(0));        // false
console.log(Boolean("hello"));  // true
console.log(String(false));     // false
console.log(Number(true));      // 1
```

`Boolean()` gives `false` for `0` and for empty text, and `true` for most other values.

## Whole numbers and decimals

Division can give a decimal. To go back to a whole number, you can round or cut off the decimals:

```js
console.log(5 / 2);             // 2.5
console.log(Math.floor(2.7));   // 2
console.log(Math.round(2.7));   // 3
console.log(parseInt("7.9"));   // 7
```

- `Math.floor()` rounds down.
- `Math.round()` rounds to the nearest whole number.
- `parseInt()` cuts off everything after the decimal point.

<!-- ADDED - needs subject-matter check: in JavaScript, whole numbers and decimals are both the Number type, so converting between them changes the value, not the type. The curriculum element is "Integer to float and vice versa". -->

## Summary

- Use `Number()`, `parseInt()` and `parseFloat()` to turn text into numbers, and `String()` or `.toString()` to turn numbers into text.
- Use `.join()` to turn an array into text, and `.split()` to turn text into an array.
- Use `Boolean()`, `String()` and `Number()` to convert between primitive types.
- Use `Math.floor()`, `Math.round()` or `parseInt()` to turn a decimal into a whole number.
