---
title: "Adding JavaScript to a web page with script tags"
module: KM-02
section: KM-02-S02
components:
  - KM-02-KT01-KT0104
estimated_minutes: 5
outcomes:
  - "Explain what a script tag does."
  - "Add JavaScript to a page inline and from an external file."
  - "Choose between inline and external JavaScript for a simple task."
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.1, p.13 (KM-02-KT01): KT0104"
  - "learner_guide_-_Javascript_Programmer_.docx, KM-02-KT01 JavaScript Syntax, Content Summary"
  - "Facilitator_Guide__Skills_Programme-_JavaScript_Programmer__.docx, KM-02-KT01 JavaScript Syntax, Key Teaching Points"
  - "ASSESSOR_S_GUIDE__Skills_Programme-_JavaScript_Programmer__.docx, KM-02 IAC0101"
status: draft
audio_script: |
  This section is about how JavaScript gets into a web page.
  A web page is written in HTML, which describes the structure of the page. JavaScript is added to that page using the script tag. The browser reads the page from the top, and when it reaches a script tag it runs the JavaScript inside or linked from it.
  There are two ways to do this. The first is inline. You write your JavaScript between the opening and closing script tags, right inside the HTML file. This is quick, and it is fine for very small tests.
  The second way is an external file. You keep your JavaScript in its own file, with the dot js ending, and you point to it using the src attribute on the script tag. An attribute is an extra piece of information inside an HTML tag, and src tells the browser where the file is. You still need the closing script tag, even though there is nothing between the tags.
  Why use an external file? Your HTML stays clean, the code is kept in one place, and several pages can share the same file. That is why most real projects use external files.
  One practical tip. Put the script tag near the bottom of the body, so the page content has already been loaded when your code runs.
  To see output, open the page in your browser, then open the console, usually with the F12 key.
glossary_terms:
  - script tag
  - inline script
  - external file
  - attribute
---
# Adding JavaScript to a web page with script tags

**After this section you will be able to:**

- Explain what a script tag does.
- Add JavaScript to a page inline and from an external file.
- Choose between inline and external JavaScript for a simple task.

## How JavaScript gets onto a page

A web page is written in HTML, which describes the structure of the page. JavaScript is added to that page with the **script tag**. When the browser reaches a script tag, it runs the JavaScript.

There are two ways to use it: **inline** and from an **external file**.

## Inline JavaScript

With an inline script, you write your code between the opening and closing script tags, inside the HTML file:

```html
<script>
  console.log("Hello from inside the page");
</script>
```

This is quick, and it is fine for small tests.

## External JavaScript

With an external script, your code lives in its own file, for example `app.js`. The file contains only JavaScript, with no script tags. You link to it from the HTML page using the `src` attribute:

```html
<script src="app.js"></script>
```

An **attribute** is extra information inside an HTML tag. Here, `src` tells the browser where to find the file. The closing `</script>` tag is still needed, even though nothing is written between the tags.

External files keep your HTML tidy and keep your JavaScript in one place. Several pages can also use the same file.

<!-- ADDED - needs subject-matter check: the reasons for choosing an external file, and that the file name should end in .js. -->

## A complete example

```html
<!DOCTYPE html>
<html>
  <body>
    <h1>My first page</h1>
    <script src="app.js"></script>
  </body>
</html>
```

The script tag is placed at the bottom of the body, so the page content has loaded before the code runs.

<!-- ADDED - needs subject-matter check: placing the script tag at the bottom of the body. -->

To see the output, open the page in your browser and open the console. On most computers you press F12 and choose the Console tab.

## Summary

- The script tag adds JavaScript to an HTML page.
- Inline scripts are written between the tags. External scripts live in their own file and are linked with `src`.
- Most projects use external files, so the code is kept in one place and can be reused.
