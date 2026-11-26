---
title: "Marking rubric: Use operators"
rubric_id: PM-02-PS07-RUBRIC
brief: practical/briefs/pm-02-ps07-use-operators.md
module: PM-02
skill: PM-02-PS07
applies_to_variants: [A, B, C]
components:
  - PM-02-PS07-PA0701
  - PM-02-PS07-PA0702
  - PM-02-PS07-PA0703
  - PM-02-PS07-PA0704
  - PM-02-PS07-PA0705
  - PM-02-PS07-PA0706
  - PM-02-PS07-PA0707
  - PM-02-PS07-IAC0701
total_marks: 32
pass_mark: TODO (set by GRIT Hub; the SP document gives 75% for the FISA, the assessor guide and other guides say 70%)
status: draft
approvals:
  assessor: "pending"
  moderator: "pending"
source_refs:
  - "SPCurrJavaScriptProgrammer460.pdf, section 2.2.7 (PM-02-PS07), pp.32-33: PA0701-PA0707, IAC0701"
  - "SP_Doc_JavaScript_Skills_Programme_4_60.pdf, section 13 (rubric to include assessor notes on questions asked and answers given)"
---

# Marking rubric: Use operators

**Status: draft. This rubric must be approved by an assessor and then a moderator before use.**

The same criteria apply to Variants A, B and C. Mark each criterion from 0 to 4 using the descriptors below, then use the expected results for the learner’s variant to check correctness.

## Scoring

| # | Criterion (curriculum activity) | 4 | 3 | 2 | 1 | 0 |
|---|---|---|---|---|---|---|
| 1 | Arithmetic operators (PA0701) | All results correct, including the remainder, and labelled | All correct, one label missing | Most correct, or the remainder is missing | One result correct | Not attempted or none correct |
| 2 | Assignment operators (PA0702) | `-=` and `+=` used correctly, the variable saved after the first change, all values correct | Correct, one value or the saved variable is wrong | Only one assignment operator used correctly | Assignment attempted, values wrong | Not attempted |
| 3 | Compare values of the same type (PA0703) | Both comparisons correct and printed as Booleans | One comparison correct | Both attempted, with the wrong operator or the wrong values | Attempted, no usable result | Not attempted |
| 4 | Compare values of different types (PA0704) | All four results correct and the explanation is correct | All four results correct, the explanation is incomplete | Two or three results correct | One result correct, or only the explanation | Not attempted |
| 5 | Compare objects (PA0705) | All three results correct and the explanation says objects are compared by reference, not by content | All three results correct, the explanation is incomplete | Two results correct | One result correct | Not attempted |
| 6 | Test a relation (PA0706) | Both relations are tested with the correct operator and the correct result | One correct | Both attempted, wrong values or operator | Attempted, no usable result | Not attempted |
| 7 | Convert a value (PA0707) | `Number()` used, `typeof` shown for both, all three results correct, the explanation of the difference is correct | All results correct, the explanation is incomplete | Conversion works but results are incomplete | Conversion attempted, not working | Not attempted |
| 8 | Expected results achieved (IAC0701) | Program runs with no errors, output labelled, comments and clear names throughout | Runs, minor labelling or naming problems | Runs only after small fixes by the assessor, or has a few comments | Runs with errors | Does not run |

**Total: 32 marks.** Pass mark: TODO.

## Expected results

Use the table for the learner’s variant. Any equivalent correct output is accepted.

### Variant A: A spaza shop

| Task | Expected result |
|---|---|
| 1 | Total sale `212`. Left over `2` |
| 2 | `stockAfterSale` is `28`. After the delivery, `stock` is `48` |
| 3 | `false` (28 <= 15), then `true` (12 > 10) |
| 4 | `==` `true`, `===` `false`, `!=` `false`, `!==` `true` |
| 5 | `false`, `true`, `true` |
| 6 | `false` (212 is more than 200), then `true` (48 is above 15) |
| 7 | `string`, `number`. `priceText + 1` is `"18.501"`. `priceNumber + 1` is `19.5`. `priceNumber * loavesSold` is `222` |

### Variant B: A minibus taxi

| Task | Expected result |
|---|---|
| 1 | Income `308`. Profit after fuel `58`. Left over `2` |
| 2 | `seatsAfterBoarding` is `1`. After passengers get off, `seatsFree` is `4` |
| 3 | `true` (4 >= 3), then `false` (1 >= 3) |
| 4 | `==` `true`, `===` `false`, `!=` `false`, `!==` `true` |
| 5 | `false`, `true`, `true` |
| 6 | `true` (308 >= 300), then `false` (58 >= 100) |
| 7 | `string`, `number`. `fareText + 1` is `"221"`. `fareNumber + 1` is `23`. `fareNumber * passengers` is `308` |

### Variant C: A data bundle

| Task | Expected result |
|---|---|
| 1 | Remaining `384`. Half the bundle `512`. Left over `84` |
| 2 | After the video `usedMB` is `840`. After the credit it is `790` |
| 3 | `true` (790 > 512), then `false` (790 >= 1024) |
| 4 | `==` `true`, `===` `false`, `!=` `false`, `!==` `true` |
| 5 | `false`, `true`, `true` |
| 6 | `false` (234 is above 200), then `true` (790 < 1024) |
| 7 | `string`, `number`. `usageText + 1` is `"5121"`. `usageNumber + 1` is `513`. `usageNumber * 2` is `1024` |

All expected results were checked by running the reference solution in Node.js.

## Acceptable explanations (for criteria 4, 5 and 7)

- **Task 4:** `==` converts the text to a number before comparing, so the values match. `===` also checks the type, and text is not the same type as a number.
- **Task 5:** `===` on objects checks whether both names point to the same object, not whether the contents match. `productA` and `productB` are two separate objects, so the result is `false`. `productC` points to the same object as `productA`, so it is `true`. Comparing the property values compares the contents.
- **Task 7:** `+` joins text when one side is text, so the text version gives a joined string. With a number, `+` adds.

<!-- ADDED - needs subject-matter check: the object-comparison explanation (the sources do not cover comparing objects). -->

## Assessor notes: questions and answers

Ask at least two of these while the learner works or afterwards. Record the question, a summary of the answer, and whether it was acceptable.

| Question | Acceptable answer includes | Answer summary | Acceptable? (Y/N) |
|---|---|---|---|
| Why did `==` and `===` give different results for your text value? | `==` converts the type first, `===` does not | | |
| What would happen if you used `=` instead of `===` in a comparison? | It assigns a value instead of comparing | | |
| When would you choose `==` over `===`? | Only when you want type coercion on purpose | | |

## Notes for the assessor and moderator

- No compulsory (*) sections apply to this practical, because no health or safety risk is involved.
- Do not give the learner the expected results.
- Record any problems with the brief for the review report.

## Open items (TODO)

- Pass mark, suggested time, and where the practical is completed.
- Subject-matter ruling on the interpretations of PA0705, PA0706 and PA0707 (see the brief).
- Assessor and moderator approval.

## Sign-off

| Role | Name | Signature | Date |
|---|---|---|---|
| Assessor | | | |
| Moderator | | | |
