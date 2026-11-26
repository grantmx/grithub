---
title: "Passing arguments: by value and by reference"
module: KM-02
section: KM-02-S37
components:
  - KM-02-KT11-KT1102
estimated_minutes: 8
outcomes:
  - "Explain the difference between passing by value and passing by reference."
  - "Predict whether a function changes the original value it was given."
  - "Explain why changing an object inside a function can change the original."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.11, p.17 (KM-02-KT11): KT1102"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT11 Advanced Functions in JavaScript, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT11 Advanced Functions in JavaScript, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC1101"
status: draft
audio_script: |
  This section answers an important question: when you pass something into a function, can the function change the original?
  The answer depends on the type of value.
  Primitive values, such as numbers, strings and Booleans, are passed by value. The function receives a copy. If it changes its copy, the original outside the function is not affected. So if you pass the number three into a function that sets its parameter to five, the variable outside is still three.
  Objects and arrays are passed by reference. The function receives a reference to the same object, not a separate copy. So if the function changes a property of that object, or adds an item to the array, the change is visible outside the function, because there is only one object.
  A useful picture: a primitive is like a photocopy of a page, and you can scribble on your copy as you like. An object is like a shared document, and any change by anyone shows up for everyone.
  One subtle point. If inside the function you assign a brand new object to the parameter, you have only changed your own reference, and the original is untouched. Strictly speaking, JavaScript passes a copy of the reference, and that is why this happens.
  So when a function changes an object or array you gave it, be aware that you are changing the original.
video_outline:
  - "Draw two variables on screen, one holding a number and one pointing to an object, and show a function receiving them."
  - "Animate the number being copied into the parameter and the object arrow being shared with the parameter."
  - "Show a change inside the function affecting only the shared object, not the copied number."
glossary_terms:
  - pass by value
  - pass by reference
  - reference
---
# Passing arguments: by value and by reference

**After this section you will be able to:**

- Explain the difference between passing by value and passing by reference.
- Predict whether a function changes the original value it was given.
- Explain why changing an object inside a function can change the original.

## Can a function change the original?

When you pass something into a function, can the function change the original? It depends on the type of value.

## Primitive values: passed by value

Numbers, strings and Booleans are passed **by value**. The function receives a **copy**. Changing the copy does not affect the original.

```js
function change(x) {
  x = 5;
}

let a = 3;
change(a);

console.log(a); // 3
```

## Objects and arrays: passed by reference

Objects and arrays are passed **by reference**. The function receives a **reference** to the same object, not a separate copy. Changing the object inside the function changes the original, because there is only one object.

```js
function modify(obj) {
  obj.name = "Updated";
}

let user = { name: "John" };
modify(user);

console.log(user.name); // Updated
```

The same is true for arrays:

```js
function addItem(list) {
  list.push("x");
}

const items = ["a"];
addItem(items);

console.log(items); // ["a", "x"]
```

## A way to picture it

- A primitive is like a **photocopy** of a page. You can scribble on your copy and the original stays clean.
- An object is like a **shared document**. A change by anyone shows up for everyone.

## One subtle point

If you assign a **brand new object** to the parameter inside the function, only your own reference changes. The original is untouched.

```js
function replace(obj) {
  obj = { name: "New" };
}

let user = { name: "John" };
replace(user);

console.log(user.name); // John
```

Strictly speaking, JavaScript passes a copy of the reference. That is why changing a property affects the original, but replacing the whole object does not.

<!-- ADDED - needs subject-matter check: the replace example and the explanation that JavaScript passes a copy of the reference. The learner guide states that objects and arrays are passed by reference. -->

## Summary

- Primitive values are passed by value. The function gets a copy.
- Objects and arrays are passed by reference. Changing them inside a function changes the original.
- Assigning a new object to the parameter does not change the original.
