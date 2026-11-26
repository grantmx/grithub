---
title: "Comparison operators and equality: == versus ==="
module: KM-02
section: KM-02-S13
components:
  - KM-02-KT08-KT0803
  - KM-02-KT08-KT0804
  - KM-02-KT08-KT0806
estimated_minutes: 8
outcomes:
  - "List the comparison operators and say what kind of value they return."
  - "Explain how null and undefined behave when they are compared."
  - "Explain the difference between == and === and choose the right one."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.8 (KM-02-KT08), p.16: KT0803 Comparison operators, KT0804 Null and undefined, KT0806 Equality operators: == vs. ==="
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT08 Operators, Content Summary: KT0803, KT0804, KT0806"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT08 Operators, Key Teaching Points: == vs === difference"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0801 (operators)"
status: draft
audio_script: |
  In this section you learn how JavaScript asks yes-or-no questions, and why one small difference between two symbols matters so much.
  Start with the idea of a comparison. A comparison operator looks at two values and answers with a Boolean, which is simply true or false. The ones you will use most are greater than, less than, greater than or equal to, and less than or equal to. Programs use these answers to make decisions, for example whether a balance is enough to cover a price.
  Next, equality. JavaScript gives you two kinds. Double equals is called loose equality. If the two values are different types, JavaScript first converts one of them so the types match, and only then compares. That automatic conversion is called type coercion. This is why the text five and the number five count as equal under double equals, and why zero and false count as equal too.
  Triple equals is strict equality. It checks the value and the type, and it converts nothing. So the text five and the number five are not equal under triple equals. The not-equal versions follow the same rule: exclamation mark equals is loose, and exclamation mark double equals is strict.
  So which should you use? Because coercion can surprise you, a good habit is to use triple equals by default and choose double equals only when you want the conversion. Think of a form: whatever a person types arrives as text, and triple equals will tell you that.
  One special case: null and undefined. Undefined is what a variable holds when it has no value yet. Null is a value you set on purpose to mean empty. They are loosely equal to each other, but they are different types, so they are not strictly equal.
  And remember, a single equals sign never compares. It assigns.
  To finish, open your browser console, guess the result of a few comparisons, and check yourself.
glossary_terms:
  - comparison operator
  - Boolean
  - loose equality
  - strict equality
  - type coercion
  - null
  - undefined
---

# Comparison operators and equality: == versus ===

**After this section you will be able to:**

- List the comparison operators and say what kind of value they return.
- Explain how `null` and `undefined` behave when they are compared.
- Explain the difference between `==` and `===` and choose the right one.

## Asking yes-or-no questions in code

Programs make decisions all the time. Is a learner’s score high enough to pass? Does a customer have enough money to pay? To answer questions like these, JavaScript uses **comparison operators**.

A comparison operator compares two values and gives back a **Boolean**. A Boolean is a value that is either `true` or `false`.

## The comparison operators

| Operator | Meaning | Example | Result |
|---|---|---|---|
| `>` | greater than | `5 > 3` | `true` |
| `<` | less than | `5 < 3` | `false` |
| `>=` | greater than or equal to | `10 >= 10` | `true` |
| `<=` | less than or equal to | `10 <= 9` | `false` |
| `===` | strictly equal to | `4 === 4` | `true` |
| `!==` | strictly not equal to | `4 !== 4` | `false` |
| `==` | loosely equal to | `"4" == 4` | `true` |
| `!=` | loosely not equal to | `"4" != 4` | `false` |

<!-- ADDED - needs subject-matter check: the full operator table. The curriculum names "comparison operators" as a group; the sources show only >, <=, == and ===. -->

Here is a comparison in use. The amounts are in rand.

```js
let balance = 120;
let price = 99;

console.log(balance >= price); // true
console.log(balance < price);  // false
```

<!-- ADDED - needs subject-matter check: rand example (South African context). -->

Be careful with one symbol. A single `=` does not compare anything. It **assigns** a value to a variable. To compare, you need `==` or `===`.

<!-- ADDED - needs subject-matter check: warning about = versus ==. -->

## Two kinds of equality: == and ===

JavaScript has two ways to ask whether two values are equal.

- `==` is **loose equality**. It compares the values *after* converting them to the same type, if they are different. This automatic conversion is called **type coercion**.
- `===` is **strict equality**. It compares the value *and* the type. Nothing is converted.

```js
console.log("5" == 5);  // true  (the text "5" is converted to a number first)
console.log("5" === 5); // false (one is text and the other is a number)
```

Here is a second example. With `==`, JavaScript converts `false` to the number `0` before it compares.

```js
console.log(0 == false);  // true
console.log(0 === false); // false
```

<!-- ADDED - needs subject-matter check: the 0 == false example. -->

The "not equal" operators work the same way. `!=` is the loose version and `!==` is the strict version.

### Which one should you use?

Because `==` can give surprising answers, most developers use `===` unless they really want type coercion.

Think about a form on a web page. The value a person types in comes back as text, even when it looks like a number.

```js
let age = "18";           // text, as it comes from a form

console.log(age == 18);   // true
console.log(age === 18);  // false
```

If your program must tell the difference between text and a number, `===` shows it. `==` hides it.

<!-- ADDED - needs subject-matter check: the age example and the advice to use === by default. -->

## null and undefined

Two special values often turn up in comparisons.

- `undefined` is what a variable holds when it has been declared but not given a value.
- `null` is a value you set on purpose to mean "empty".

Compare them and you get a good example of the two kinds of equality:

```js
console.log(null == undefined);  // true  (loosely equal)
console.log(null === undefined); // false (different types)
```

They are loosely equal to each other, but they are different types, so they are not strictly equal. Neither one is loosely equal to `0`, an empty string or `false`.

<!-- ADDED - needs subject-matter check: the last sentence about 0, an empty string and false. -->

## Try it yourself

Open your browser’s console (on most computers, press F12 and choose the Console tab). For each line below, write down your guess first, then type it in and check.

```js
"7" == 7
"7" === 7
null == undefined
10 <= 9
```

## Summary

- A comparison operator compares two values and returns `true` or `false`.
- `==` converts the types first and then compares. `===` compares the value and the type, with no conversion.
- `null == undefined` is `true`, but `null === undefined` is `false`.
- Use `===` by default, and use `==` only when you want type coercion.
