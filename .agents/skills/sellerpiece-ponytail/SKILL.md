---
name: sellerpiece-ponytail
description: Review SellerPiece implementation choices for reuse, unnecessary dependencies or complexity during a scoped change or review.
license: MIT
---

# Smallest complete implementation

Project adaptation of [Ponytail by DietrichGebert](https://github.com/DietrichGebert/ponytail/tree/4b36f09c2754e7663f93afe1ee8b79b684e59356). This adaptation is scoped to the current task. It includes no plugin hooks or session mode.

Trace the workflow and affected callers. Prefer an existing local helper or component, then an appropriate platform feature, then a small new implementation. Evaluate duplication and dependencies against the behavior they preserve. Keep financial accuracy, validation, authorization, accessibility, observability, recovery and regression assertions. Report any specific simplification and how to prove equivalence, or state why the existing complexity is warranted.
