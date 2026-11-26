---
title: "call, apply and bind"
module: KM-02
section: KM-02-S40
components:
  - KM-02-KT11-KT1106
  - KM-02-KT11-KT1107
estimated_minutes: 8
outcomes:
  - "Explain what this means in a function."
  - "Use call() and apply() to run a function with a chosen this value."
  - "Use bind() to create a new function with a fixed this value."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.11, p.17 (KM-02-KT11): KT1106, KT1107"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT11 Advanced Functions in JavaScript, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT11 Advanced Functions in JavaScript, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC1101"
status: draft
audio_script: |
  This section is about three methods that let you control what the word this refers to when a function runs: call, apply and bind.
  First, a short idea. Inside a function, the word this refers to the object the function is working with. If the function reads this dot name, it looks for a name property on that object. By default, which object this refers to depends on how the function is called, and that can be confusing. These three methods let you say it explicitly.
  Call runs the function straight away with a this value that you choose. You pass this first, and then the function's arguments one by one, separated by commas.
  Apply is almost the same. It also runs the function straight away with a this value you choose. The only difference is how you pass the arguments: apply takes them together in an array.
  Bind is different. It does not run the function. It returns a brand new function that has this fixed to the value you gave. You can then call that new function whenever you like, and this will always be the same object.
  So the summary is easy to remember. Call and apply run now, and apply uses an array. Bind makes a new function to run later.
glossary_terms:
  - this
  - call()
  - apply()
  - bind()
---
# call, apply and bind

**After this section you will be able to:**

- Explain what this means in a function.
- Use call() and apply() to run a function with a chosen this value.
- Use bind() to create a new function with a fixed this value.

## What does this mean?

Inside a function, the word **`this`** refers to the object the function is working with. A function that reads `this.name` looks for a `name` property on that object.

<!-- ADDED - needs subject-matter check: the explanation of what this refers to. The learner guide says only that call() and bind() fix a this value. -->

Which object `this` refers to normally depends on how the function is called. The methods `call()`, `apply()` and `bind()` let you choose it.

## call()

`call()` runs the function **straight away**. You give the `this` value first, and then the arguments one by one.

```js
const user = { name: "Thandi" };

function greet(greeting, punctuation) {
  return greeting + ", " + this.name + punctuation;
}

console.log(greet.call(user, "Hello", "!")); // Hello, Thandi!
```

## apply()

`apply()` is almost the same, but the arguments go together in an **array**.

```js
console.log(greet.apply(user, ["Hi", "?"])); // Hi, Thandi?
```

## bind()

`bind()` does **not** run the function. It returns a **new function** with `this` fixed. You can call the new function whenever you like.

```js
const greetThandi = greet.bind(user);

console.log(greetThandi("Hey", ".")); // Hey, Thandi.
```

## Comparing the three

| Method | Runs the function now? | How the arguments are given |
|---|---|---|
| `call()` | Yes | One by one |
| `apply()` | Yes | In an array |
| `bind()` | No, it returns a new function | One by one, when you call the new function |

## Summary

- `this` refers to the object a function is working with.
- `call()` and `apply()` run a function now with a chosen `this`. `apply()` takes its arguments in an array.
- `bind()` returns a new function with `this` fixed.
