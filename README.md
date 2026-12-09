# Beyond Action Matching: Auditing LLM Remediation Metrics and Execution Failures in a SQLite Testbed

**Authors** Reina Mercy Ravi, Sathika Begum M, and Sankari S.

This manuscript compares action-name agreement, execution admission, and independently verified recovery for LLM-generated infrastructure remediation plans. It combines a historical plan audit with an isolated SQLite testbed to examine target binding, transition values, and dependency order.

**Source revision** Author-approved three-author revision of the 7 December 2026 ICISS manuscript. The PDF was rebuilt from the LaTeX sources in this branch.

**Publication status** Author-posted manuscript prepared for ICISS 2027. Conference submission, acceptance, and publication status are unconfirmed.

The current application is on the [main branch](https://github.com/reinamercy/AutoOps/tree/main).

## View or clone the paper

[View or download the submission candidate](./AutoOps_Research_Paper.pdf). On GitHub, use **Download raw file** to save the original.

Clone the paper branch on its own:

```bash
git clone --single-branch --branch paper https://github.com/reinamercy/AutoOps.git AutoOps-Paper
cd AutoOps-Paper
```

## Open the LaTeX project

In VS Code, choose **File → Open Folder** and select the checkout root. Open `manuscript.tex`. The citations are in `references.bib` and all four table inputs are in `tables/`. The LaTeX Workshop extension is optional.

## Build the PDF locally

Use a LaTeX distribution with pdfLaTeX and BibTeX. The project was checked with TeX Live 2026. Install the distribution's `ieeetran`, `cite`, `amsmath`, `booktabs`, `tools` (for `array`), and `hyperref` packages if needed. The installed IEEEtran package supplies both the class and the bibliography style. [IEEEtran on CTAN](https://ctan.org/pkg/ieeetran)

From the checkout root, run:

```bash
pdflatex -no-shell-escape -halt-on-error -interaction=nonstopmode -file-line-error manuscript.tex
bibtex manuscript
pdflatex -no-shell-escape -halt-on-error -interaction=nonstopmode -file-line-error manuscript.tex
pdflatex -no-shell-escape -halt-on-error -interaction=nonstopmode -file-line-error manuscript.tex
```

Open `manuscript.pdf` and check the tables, references, page breaks, and AI-use acknowledgment. The generated PDF is ignored by Git. After the authors approve a new release, copy that build to `AutoOps_Research_Paper.pdf` and commit it explicitly with its matching sources. Keep the baseline PDF in Git history.

## Open the project in Overleaf

When the manuscript is cleared for upload to your Overleaf project, create a ZIP of the LaTeX inputs from the checkout root:

```bash
git archive --format=zip -o ../AutoOps-Overleaf.zip HEAD manuscript.tex references.bib tables
```

In Overleaf, choose **New Project → Upload Project**, upload the ZIP, set the main document to `manuscript.tex`, and select **pdfLaTeX** as the compiler. Then recompile. [Overleaf project upload](https://docs.overleaf.com/managing-projects-and-files/uploading-a-project)

## Review prose with Claude Code

Start Claude Code from the project root with `claude`. At its prompt, try:

```text
/humanizer Introduction review
```

The project skill suggests wording changes by default. To apply changes to a section, request that explicitly with a prompt such as `/humanizer Introduction apply`. Review the suggestions for factual accuracy and check whether additional assistance needs disclosure. The skill applies the existing humanizer workflow to academic prose. [Claude Code project skills](https://code.claude.com/docs/en/skills) · [Humanizer upstream](https://github.com/blader/humanizer)

Review the diff before committing:

```bash
git diff --check
git diff -- manuscript.tex references.bib tables
```

Compare methods, numbers, technical terms, statistical interpretations, limits, citations, table contents, author details, and the AI-use acknowledgment with the baseline. Compile again and inspect the resulting PDF.
