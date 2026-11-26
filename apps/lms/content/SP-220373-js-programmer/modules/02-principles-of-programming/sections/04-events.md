---
title: "Events: making a page respond to the user"
module: KM-02
section: KM-02-S04
components:
  - KM-02-KT01-KT0108
estimated_minutes: 7
outcomes:
  - "Explain what an event is."
  - "Name common event types, including onclick, onsubmit, onmouseover and onmouseout."
  - "Read a simple inline event and say when it will run."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.1, p.13 (KM-02-KT01): KT0108"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT01 JavaScript Syntax, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT01 JavaScript Syntax, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0101"
status: draft
audio_script: |
  This section is about making a web page respond to the person using it.
  An event is something that happens on a page, usually caused by the user. Clicking a button is an event. Submitting a form is an event. Moving the mouse over a picture is an event. JavaScript lets you run code when these events happen, and the code that runs is often called an event handler.
  The simplest way to start is with an inline event, where you add an attribute to the HTML element. The name of the attribute is the name of the event, starting with the letters o n.
  The first one to know is onclick. It runs when the user clicks an element. On a phone, a tap counts as a click.
  Then onsubmit, which belongs to a form. It runs when the form is submitted, for example when the user presses the send button.
  Then a pair: onmouseover runs when the mouse pointer moves onto an element, and onmouseout runs when it moves off again.
  HTML5 also gives you many standard events. Three useful ones are onchange, which runs when the value of an input changes, onload, which runs when the page has finished loading, and onkeydown, which runs when a key is pressed.
  When you read an inline event, ask two questions: which element is it on, and which event is it listening for. That tells you exactly when the code will run.
video_outline:
  - "Show a page with a button and a paragraph, with the console open beside it."
  - "Click the button and show the console message appearing. Hover over and away from the paragraph to show onmouseover and onmouseout."
  - "Show a form being submitted and point out which attribute is on which element."
glossary_terms:
  - event
  - event type
  - event handler
  - HTML5 standard events
---
# Events: making a page respond to the user

**After this section you will be able to:**

- Explain what an event is.
- Name common event types, including onclick, onsubmit, onmouseover and onmouseout.
- Read a simple inline event and say when it will run.

## What is an event?

An **event** is something that happens on a web page, usually caused by the person using it. Clicking a button is an event. So is submitting a form, or moving the mouse over a picture.

JavaScript can run code when an event happens. The code that runs is often called an **event handler**. The type of event is its **event type**, such as a click or a submit.

The simplest way to start is with an inline event. You add an attribute to an HTML element, and the attribute name is the event name.

## onclick

`onclick` runs when the user clicks an element. On a phone, a tap counts as a click.

```html
<button onclick="console.log('Button clicked')">Click me</button>
```

Each time the button is clicked, the message appears in the console.

## onsubmit

`onsubmit` belongs to a form. It runs when the form is submitted, for example when the user presses the submit button.

```html
<form onsubmit="console.log('Form submitted'); return false;">
  <input type="text" name="fullName">
  <button type="submit">Send</button>
</form>
```

The `return false` stops the browser from sending the form away, so you can see your message. You will meet `return` properly when you learn about functions.

<!-- ADDED - needs subject-matter check: the use of return false in the onsubmit example. -->

## onmouseover and onmouseout

`onmouseover` runs when the mouse pointer moves onto an element. `onmouseout` runs when it moves off again.

```html
<p onmouseover="console.log('Pointer is over me')"
   onmouseout="console.log('Pointer has left')">
  Move your mouse over this text.
</p>
```

## HTML5 standard events

HTML5 includes many other standard events. Three useful ones are:

| Event | When it runs |
|---|---|
| `onchange` | The value of an input changes |
| `onload` | The page has finished loading |
| `onkeydown` | A key is pressed |

## Reading an event

When you read an inline event, ask two questions: which element is it on, and which event is it listening for? Those two answers tell you exactly when the code will run.

## Summary

- An event is something that happens on a page, such as a click or a form being submitted.
- `onclick`, `onsubmit`, `onmouseover` and `onmouseout` are common event types. HTML5 adds more, such as `onchange`, `onload` and `onkeydown`.
- An inline event is an attribute on an HTML element that holds the code to run.
