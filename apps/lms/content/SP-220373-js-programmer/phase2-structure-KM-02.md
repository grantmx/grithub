# Phase 2: Structure proposal for KM-02 Principles of Programming with JavaScript

Status: **draft, awaiting approval** (Gate 2). Credits 9, NQF 4. Source: curriculum 900219-000-00-KM-02 and the Phase 1 coverage map.

## 1. The shape of the module

- **41 sections**, each one idea or skill, 5-9 minutes of reading (about 291 minutes in total, roughly 4.9 hours of reading).
- **All 93 topic elements are covered**, checked by script. `KT0204` (variables) appears in two sections on purpose: one covers naming rules and reserved words, the other covers let, const and var. No other element appears in more than one section.
- Each section ends with one check question drawn from a pool of 5-6, so the module needs about 205-246 section-check questions, plus the assessment bank.
- Reading times assume about 130 words of prose per minute plus time for short code blocks (under about 12 lines each).

## 2. Order: a recommended change from the curriculum

The curriculum lists the topics in this order: syntax, variables, functions, arrays, loops, data types, conversions, operators, conditionals, scope, advanced functions. That order makes learners meet arrays, loops and functions before they know data types, operators or `if`. I propose this order instead:

**syntax → variables → data types and conversion → operators → decisions → arrays (basics) → loops → functions → array methods (map, filter, reduce) → scope → advanced functions**

Three consequences to note:
1. **Arrays are split in two.** Elements, creating and sorting come before loops, while `map`, `filter` and `reduce` come after arrow functions, because they take functions as arguments.
2. **Scope sits after functions.** Local scope is clearest once functions exist, so the KT02 elements for local and global variables are taught in the scope sections.
3. **Nothing is lost.** Sections trace to components and not to positions, so the order can change without breaking traceability. The only costs are that the order no longer matches your guides or the PM-02 order, and that the guides' topic order can't be used as a table of contents. If you prefer the curriculum order, say so and I'll reorder (the forward references would then be flagged).

## 3. Section outline

Full list with component IDs: `modules/02-principles-of-programming/section-outline.csv`. Component codes below are KM-02 topic and element (for example `03:0301` is `KM-02-KT03-KT0301`).

### Syntax and the page

| # | Section | Components | Min | Optional media | Flags |
|---|---|---|---|---|---|
| 01 | JavaScript syntax: values and literals | 01:0101 0102 0103 | 6 | - | 0102 thin in sources |
| 02 | Adding JavaScript to a web page with script tags | 01:0104 | 5 | - | - |
| 03 | Writing tidy code: whitespace, semicolons and comments | 01:0105 0106 0107 | 7 | - | 0105, 0106 thin in sources |
| 04 | Events: making a page respond to the user | 01:0108 | 7 | Video: short screen recording of onclick, onsubmit and onmouseover in action | - |

### Variables

| # | Section | Components | Min | Optional media | Flags |
|---|---|---|---|---|---|
| 05 | Variables: what they are and how to name them | 02:0201 0204 | 6 | Audio: concept summary | - |
| 06 | Declaring variables with let, const and var | 02:0204 | 8 | - | - |

### Data types and conversion

| # | Section | Components | Min | Optional media | Flags |
|---|---|---|---|---|---|
| 07 | Data types: the eight types in JavaScript | 06:0601 0602 | 6 | Audio: concept summary | - |
| 08 | Primitive and trivial data types | 06:0603 0605 | 7 | - | - |
| 09 | Composite data types and the typeof operator | 06:0604 0606 | 8 | - | Curriculum classification needs SME check |
| 10 | Implicit conversion and coercion | 07:0701 0702; 08:0808 | 7 | - | - |
| 11 | Converting values on purpose | 07:0703 0704 0705 0706 | 9 | - | 0706 needs SME ruling (single Number type) |

### Operators

| # | Section | Components | Min | Optional media | Flags |
|---|---|---|---|---|---|
| 12 | Arithmetic and assignment operators | 08:0801 0802 | 6 | - | - |
| 13 | Comparison operators and equality: == versus === | 08:0803 0804 0806 | 8 | - | PILOT candidate |
| 14 | Logical operators | 08:0805 | 6 | - | - |
| 15 | Statements, expressions, precedence and the ternary operator | 08:0807 0809 0810 | 8 | - | - |

### Decisions

| # | Section | Components | Min | Optional media | Flags |
|---|---|---|---|---|---|
| 16 | Making decisions with if, if...else and else if | 09:0901 0902 0903 0904 0910 | 8 | - | 0910 NOT in sources: ADDED |
| 17 | Nested ifs and truthy and falsy values | 09:0905 0908 0909 | 8 | - | - |
| 18 | Switch statements | 09:0911 | 6 | - | 0911 NOT in sources: ADDED |

### Arrays (basics)

| # | Section | Components | Min | Optional media | Flags |
|---|---|---|---|---|---|
| 19 | Arrays: elements, length and index | 04:0401 0402 0403 | 6 | Audio: concept summary | - |
| 20 | Creating arrays and changing their contents | 04:0404 0405 0406 | 8 | - | - |
| 21 | Sorting, copying and destructuring arrays | 04:0407 0408 0409 | 8 | - | - |

### Loops

| # | Section | Components | Min | Optional media | Flags |
|---|---|---|---|---|---|
| 22 | Repeating code: iteration and the while loop | 05:0501 0502 0503 | 7 | Video: step-through of a loop, one pass at a time | 0502 thin in sources |
| 23 | The for loop and counting backwards | 05:0504 0508 | 7 | - | - |
| 24 | do...while and for...in loops | 05:0505 0506 | 7 | - | - |
| 25 | Looping through arrays | 05:0509; 04:0410 | 7 | - | - |
| 26 | Nested loops and looping backwards through data | 05:0510 0513 | 7 | Video: tracing a nested loop | 0513 thin in sources |
| 27 | Controlling loops with break and continue | 05:0507 0511 0512; 09:0906 0907 | 8 | Video: tracing break and continue | 0507 thin in sources; KT09 0906/0907 duplicate loop elements |

### Functions

| # | Section | Components | Min | Optional media | Flags |
|---|---|---|---|---|---|
| 28 | Functions: what they are, declaring and calling | 03:0301 0304 0305 | 7 | - | - |
| 29 | Parameters, arguments, default values and return | 03:0306 0307 0308; 11:1101 | 9 | - | 0308 thin in sources; 0307 and 1101 duplicate |
| 30 | Function declarations versus function expressions | 03:0302 0310 | 6 | - | 0302 and 0310 duplicate |
| 31 | Helper functions and functions calling functions | 03:0303 0309 | 6 | - | 0303, 0309 thin in sources |
| 32 | Arrow functions | 03:0311 0312 | 7 | - | - |

### Array methods

| # | Section | Components | Min | Optional media | Flags |
|---|---|---|---|---|---|
| 33 | Common array methods | 04:0411 | 7 | - | - |
| 34 | Transforming data with map, filter and reduce | 04:0412 | 9 | Video: visual walk-through of map, filter and reduce | - |

### Scope

| # | Section | Components | Min | Optional media | Flags |
|---|---|---|---|---|---|
| 35 | Scope: what it is and local scope | 10:1001 1002; 02:0202 | 7 | Video: diagram of nested scopes | - |
| 36 | Global scope and why to limit it | 10:1003; 02:0203 | 6 | - | - |

### Advanced functions

| # | Section | Components | Min | Optional media | Flags |
|---|---|---|---|---|---|
| 37 | Passing arguments: by value and by reference | 11:1102 | 8 | Video: diagram of copies versus shared objects | 'by reference' wording needs SME check |
| 38 | First-class and higher-order functions | 11:1103 1105 | 8 | - | - |
| 39 | Callback functions | 11:1104 | 7 | - | - |
| 40 | call, apply and bind | 11:1106 1107 | 8 | - | - |
| 41 | Immediately invoked function expressions (IIFE) | 11:1108 | 5 | - | - |

## 4. Where optional media helps most

Every section works as text alone. I would only write media scripts for the sections marked above, where seeing something happen beats reading about it:
- **Video outlines** (screen recording or animation) for sections 04 (events), 22 and 26 (tracing loops), 27 (break and continue), 34 (map, filter, reduce), 35 (nested scopes) and 37 (copy versus shared object).
- **Audio scripts** for the concept-only sections (05, 07, 19) that work well on a commute and need no code on screen.
- Data-light option: the video sections could instead use a step-by-step table showing variable values on each pass. I'd write that into the text anyway.

## 5. Content flagged for added material

- **Fully ADDED, needs subject-matter check:** section 16 (`else if`, KT0910) and section 18 (`switch`, KT0911). The sources only mention them in one line.
- **Thin in sources, will be expanded and marked ADDED:** KT0102, KT0105, KT0106, KT0303, KT0308, KT0309, KT0502, KT0507, KT0513.
- **SME rulings needed before writing:** the integer-to-float element (section 11), the primitive / composite / trivial classification (sections 08-09), and the "by reference" wording (section 37).
- **Duplicates handled:** default parameters (KT0307 and KT1101) are taught once in section 29. Function expressions (KT0302 and KT0310) are taught once in section 30. Break and continue are taught once in section 27, covering both the loop and conditional elements.

## 6. How KM-02 lines up with the practical module PM-02

| PM-02 skill | Taught mainly in KM-02 sections |
|---|---|
| PS01 JavaScript syntax | 01-04 |
| PS02 Declare variables | 05-06, 35-36 |
| PS03 Declare and call functions | 28-32, 41 |
| PS04 Create, remove, update and access arrays | 19-21, 33-34 |
| PS05 Iteration (loops) | 22-27 |
| PS06 Data types and data structures | 07-09 |
| PS07 Use operators | 10-15 |
| PS08 Conditional statements | 16-18 |

## 7. Proposed pilot (Phase 3)

- **Section:** 13, *Comparison operators and equality: == versus ===*. It is well covered in the sources, has a real learner misconception (type coercion), and gives a good test of explanation style, code blocks and question quality.
- **Practical brief:** PM-02-PS07 (Use operators), with its marking rubric, plus 2-3 equivalent variants.
- **Question pool:** 5-6 section-check questions.

## 8. Decisions needed to pass Gate 2

1. Approve the 41-section outline, or tell me which sections to merge, split or drop.
2. Approve the recommended topic order, or keep the curriculum order.
3. Approve the media suggestions (or none for now).
4. Approve the pilot choice (section 13 and PM-02-PS07), or pick another.
5. **Assessment bank size.** How many questions does one KM-02 paper draw, and is the summative per module or per topic? The SP document requires formal summative assessment at the end of each module or topic. I need this to size the bank (at least 3 times the draw, tagged per component, in proportion to the criterion weights of 5% or 10%).