# Survey Data Check

A free data quality report for survey exports that runs entirely in the browser.

**Live tool:** https://aderovick.github.io/survey-data-check/ · **Tests:** https://aderovick.github.io/survey-data-check/tests/ · **Working paper:** [HTML](https://aderovick.github.io/survey-data-check/paper.html), [PDF](https://aderovick.github.io/survey-data-check/paper.pdf), [two-page brief](https://aderovick.github.io/survey-data-check/brief.html)

Drop in a CSV or Excel export from a data-collection platform. In a few seconds you get:

- **duplicates**: exact copies, IDs shared by different records, and forms submitted twice under a new ID;
- **missing-value codes** such as −99 or 999 stored as numbers, and how much they move each mean;
- **text in numeric columns** and **spelling variants** of the same category;
- **unusual values**, using a robust modified z-score (log scale for long-tailed columns);
- **interview length**: end before start, very short (possible speeding) and very long interviews;
- **straightlining** across sets of rating questions;
- **interviewer checks**: each interviewer against the rest of the team on quick interviews, straightlining, skipped questions and repeated GPS points, with a binomial test sized to the team;
- **interviewer effects**: the intraclass correlation of every numeric question, its design effect, effective sample size and F test, within areas when the file has an area column;
- **GPS and weights**: impossible coordinates, shared points, invalid weights, and Kish's design effect from weighting;
- **completeness**: empty and mostly empty columns and records, ragged rows and dates in the future.

Every flagged cell can be downloaded with its row number, and the tool writes a Python (pandas) script that applies the mechanical fixes and lists everything else as `REVIEW` comments.

## Privacy

The file is read by JavaScript in the page, on the user's device. The page's Content Security Policy sets `connect-src 'none'`, so the browser refuses any connection the page tries to open, and there is no analytics or tracking. The sample dataset is synthetic.

## How the checks work

Each rule and threshold lives in `RULES` in [`docs/assets/engine.js`](docs/assets/engine.js) and is described on the page under *What it checks*. Columns for the record ID, interviewer, area, start and end times, interview length, weight and GPS are recognised from their names and can be changed in the report.

| Check | Rule |
| --- | --- |
| Missing-value code | A value from a list of common codes (−9, −99, 98, 999 …) seen at least twice and beyond Q1 − 3 IQR or Q3 + 3 IQR of the other values, or negative in an otherwise non-negative column |
| Unusual value | \|0.6745 (x − median) / MAD\| > 3.5 (Iglewicz and Hoaglin), on the log scale when the column is positive, its octile skewness (Hinkley) is above 0.2 and the log reduces it. Octile skewness uses only the middle three-quarters of the values, so the extremes being tested cannot choose the scale |
| Very short interview | Under a third of the median length |
| Very long interview | Over three times the median and over 120 minutes |
| Straightlining | Same answer to every item of a set of five or more numbered questions on one scale of at most 11 points |
| Interviewer stands out | On any of four rates (quick interviews under half the median length, straightlining, missing answers, shared GPS points): at least 3 cases, at least 15 points above the rest of the team and twice its rate, and a one-sided binomial test against the rest of the team with p < 0.05 / (number of interviewers) |
| Interviewer effect | One-way ANOVA intraclass correlation ≥ 0.05 with F-test p < 0.01; within areas (nested ANOVA) when an area column is present; design effect 1 + (m − 1) ICC |
| Shared GPS point | The same coordinates recorded for three or more interviews |

## Run it locally

The tool is static HTML and JavaScript with no build step and no dependencies.

```
python -m http.server 8000 --directory docs
```

Then open http://localhost:8000/ for the tool and http://localhost:8000/tests/ for the tests.

## Tests

`docs/tests/` runs 84 checks in the browser against the same modules the tool uses (`python experiments/run_tests.py` runs them headless):

- parser edge cases (quotes, line breaks in fields, delimiters, byte-order marks, ragged rows) and an Excel fixture read back cell for cell;
- the F and binomial distributions, quantiles and octile skewness against scipy and numpy;
- every count and statistic of the engine on the synthetic survey against [`tools/crosscheck.py`](tools/crosscheck.py), an independent pandas implementation of the same rules, including the interviewer tests and the within-area ICCs;
- interviewer effects within areas, and the warnings when areas cannot be separated;
- recovery of every problem planted in the sample by [`tools/make_sample.py`](tools/make_sample.py);
- a regression test: values typed with an extra digit in a flat column are all found, with no false alarms, rather than pulling the column onto the log scale where they hide.

To rebuild the sample, the Excel fixture and the reference values (Python 3.11+ with the packages in `requirements.txt`):

```
python tools/make_sample.py
python tools/crosscheck.py
```

## Research

The working paper [*Catching falsifiers without flagging honest interviewers?*](https://aderovick.github.io/survey-data-check/paper.html) tests the interviewer checks against simulated surveys whose truth is known, and led to the current rules.

<!-- key-results:start -->
A known-truth simulation ran this tool's own engine on 57,000 synthetic surveys, in teams of 6, 12 or 24 interviewers with 10, 20, 40 or 80 interviews each, and on 18,000 more to tune the revised rule. In some surveys one interviewer made up part of their interviews; in others each question had a known interviewer effect and regions could differ.

| | Published rule | Revised rule |
|---|---:|---:|
| Falsifier who made up a quarter of their interviews flagged (team of 12, 40 interviews each, varied team) | 29% | 96% |
| … range over all team sizes, workloads and team types | 8–47% | 36–100% |
| Surveys with an honest interviewer flagged, equal teams (worst cell) | 58% | 8% |
| Surveys with an honest interviewer flagged, varied teams (worst cell) | 69% | 46% |
| Questions with no interviewer effect flagged when regions hold 10% of the variance (team of 12, 40 each) | 59.7% | 0.1% |

* **The old length check rarely caught partial fabrication.** It could flag an interviewer only if at least half their interviews lasted less than half the team's median time. It flagged at most 1.8% of those who made up fewer than half their interviews.
* **Fixed cut-offs flagged honest interviewers by chance in large teams.** With 24 interviewers, someone often crossed the published straightlining cut-off by luck. The revised rule's binomial test, corrected for the size of the team, removed most of these flags.
* **Regional differences looked like interviewer effects.** With a tenth of the variance between regions, the published check flagged 59.7% of questions that had no interviewer effect at all. Comparing interviewers within areas brought this down to 0.1%.
* **The trade-off.** In teams where honest interviewers really differ, the revised rule flags more of them than the published rule in small teams and at large workloads (20% of surveys against 14% at 80 interviews each, averaged over team sizes), mostly for quick interviews. A flag is a reason for a back-check, not a finding.

The tool now uses the revised rules. All data are synthetic.
<!-- key-results:end -->

### Reproduce the study

The simulation runs the tool's own engine in a headless Chromium browser (Edge, Chrome or Chromium; set `BROWSER` to point at one elsewhere). With Python 3.11+:

```
python -m pip install -r requirements-dev.txt
python experiments/run_study.py --tune   # tuning run for the revised rule (about 10 minutes)
python experiments/tune.py               # applies the selection rule; checks the engine uses it
python experiments/run_study.py          # main study (about 40 minutes)
python experiments/check_published.py    # the study's copy of the published rule against the published engine
python experiments/run_tests.py          # the browser tests, saved for the paper
python experiments/summarize.py
python experiments/make_figures.py
python experiments/build_paper.py        # paper/paper.md and the README block above
python experiments/build_site.py         # docs/paper.html, docs/brief.html, docs/paper.pdf
python experiments/build_deposit.py      # deposit/zenodo.json and the upload bundle
```

The saved records are in `results/`, so the summaries, figures and paper rebuild without re-running the simulation. Continuous integration checks that they do, and that the paper's claims still hold.

## Cite the paper

Adero, V. O. (2026). *Catching falsifiers without flagging honest interviewers? A known-truth test of the interviewer checks in a browser-based survey data checker*. Preprint, version 2.0.0. Zenodo. [https://doi.org/10.5281/zenodo.25845049](https://doi.org/10.5281/zenodo.25845049)

[Download BibTeX](https://aderovick.github.io/survey-data-check/CITATION.bib) · [Paper and reproducibility files on Zenodo](https://zenodo.org/records/25845049)

## Layout

```
docs/                 the website (GitHub Pages serves this folder)
  index.html          the tool
  assets/engine.js    every check, with no page code, so the tests run the same functions
  assets/parse.js     delimited-text parser
  assets/xlsx.js      reader for the first sheet of an .xlsx file
  assets/stats.js     quantiles, octile skewness, the F distribution and binomial tails
  assets/cleaning.js  the pandas cleaning script and the flagged-rows file
  assets/app.js       the page interface
  sample/             the synthetic sample survey
  tests/              browser tests, reference values and fixtures
  paper.html, brief.html, paper.pdf, figures/   the working paper
tools/                sample generator and independent reference implementation
experiments/          the simulation study: generator and runner (sim/), summaries, figures, paper build
paper/                the paper's template and the generated paper.md
results/              simulation records, summaries and the numbers the paper quotes
site/                 templates for the paper, brief and research pages
```

## Licence and author

Code: MIT licence. Paper, figures and data (including the simulation results): CC BY 4.0. Built by Victor Odhiambo Adero, independent statistician ([ORCID 0009-0004-9707-9954](https://orcid.org/0009-0004-9707-9954)). For a full audit of a dataset, see [aderovick.github.io](https://aderovick.github.io/#contact).
