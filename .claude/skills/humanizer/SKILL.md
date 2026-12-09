---
name: humanizer
description: Review a named AutoOps manuscript passage for natural academic language, clarity, and precise phrasing while preserving scientific claims and disclosure.
argument-hint: "[section or passage] [review or apply]"
disable-model-invocation: true
---

# Academic language review

Use the requested section or passage as the scope. If the scope is unclear, ask which section to review. Review is the default. Apply edits to the prose in `manuscript.tex` only when explicitly requested.

1. Identify sentences with a vague subject, redundant phrasing, ambiguous references, inflated claims, an awkward transition, or an unnecessarily indirect verb. Leave clear technical writing as it is.
2. Suggest the smallest useful change. Retain the author's technical meaning, the scope and strength of each claim, and any evidence limitations. Prefer direct language and retain meaningful qualifications.
3. Compare every proposed edit with the source. Preserve experimental design, statistical values and interpretations, technical vocabulary, negative and inconclusive findings, and stated limitations. Flag any ambiguity that would require a scientific decision.
4. Keep author names, affiliations, table contents, bibliography entries, citation keys, math, labels, cross-references, and IEEE formatting intact. Preserve the AI-use acknowledgment verbatim and flag any additional AI assistance for the authors to assess. Avoid invented references or novelty claims.
5. For a review, provide the original passage location, suggested wording, and a short reason. For an applied edit, summarize the changed prose and identify items requiring human review. Leave the PDF, publication state, and Git history to the author.
