# Survey Data Check

A free data quality report for survey exports that runs entirely in the browser.

**Live tool:** https://aderovick.github.io/survey-data-check/ · **Tests:** https://aderovick.github.io/survey-data-check/tests/

Drop in a CSV or Excel export from a data-collection platform. In a few seconds you get:

- **duplicates**: exact copies, IDs shared by different records, and forms submitted twice under a new ID;
- **missing-value codes** such as −99 or 999 stored as numbers, and how much they move each mean;
- **text in numeric columns** and **spelling variants** of the same category;
- **unusual values**, using a robust modified z-score (log scale for long-tailed columns);
- **interview length**: end before start, very short (possible speeding) and very long interviews;
- **straightlining** across sets of rating questions;
- **interviewer checks**: each interviewer against the team on length, straightlining, skipped questions and repeated GPS points;
- **interviewer effects**: the intraclass correlation of every numeric question, its design effect, effective sample size and F test;
- **GPS and weights**: impossible coordinates, shared points, invalid weights, and Kish's design effect from weighting;
- **completeness**: empty and mostly empty columns and records, ragged rows and dates in the future.

Every flagged cell can be downloaded with its row number, and the tool writes a Python (pandas) script that applies the mechanical fixes and lists everything else as `REVIEW` comments.

## Privacy

The file is read by JavaScript in the page, on the user's device. The page's Content Security Policy sets `connect-src 'none'`, so the browser refuses any connection the page tries to open, and there is no analytics or tracking. The sample dataset is synthetic.

## How the checks work

Each rule and threshold lives in `RULES` in [`docs/assets/engine.js`](docs/assets/engine.js) and is described on the page under *What it checks*. Columns for the record ID, interviewer, start and end times, interview length, weight and GPS are recognised from their names and can be changed in the report.

| Check | Rule |
| --- | --- |
| Missing-value code | A value from a list of common codes (−9, −99, 98, 999 …) seen at least twice and beyond Q1 − 3 IQR or Q3 + 3 IQR of the other values, or negative in an otherwise non-negative column |
| Unusual value | \|0.6745 (x − median) / MAD\| > 3.5 (Iglewicz and Hoaglin), on the log scale when the column is positive, its octile skewness (Hinkley) is above 0.2 and the log reduces it. Octile skewness uses only the middle three-quarters of the values, so the extremes being tested cannot choose the scale |
| Very short interview | Under a third of the median length |
| Very long interview | Over three times the median and over 120 minutes |
| Straightlining | Same answer to every item of a set of five or more numbered questions on one scale of at most 11 points |
| Interviewer stands out | Median length under half the team's; straightlining over 3× the team rate and 10 points above it; missing answers 10 points above the team and twice its rate; or over 20% of GPS points repeated |
| Interviewer effect | One-way ANOVA intraclass correlation ≥ 0.05 with F-test p < 0.01; design effect 1 + (m − 1) ICC |
| Shared GPS point | The same coordinates recorded for three or more interviews |

## Run it locally

The tool is static HTML and JavaScript with no build step and no dependencies.

```
python -m http.server 8000 --directory docs
```

Then open http://localhost:8000/ for the tool and http://localhost:8000/tests/ for the tests.

## Tests

`docs/tests/` runs 73 checks in the browser against the same modules the tool uses:

- parser edge cases (quotes, line breaks in fields, delimiters, byte-order marks, ragged rows) and an Excel fixture read back cell for cell;
- the F distribution, quantiles and octile skewness against scipy and numpy;
- every count and statistic of the engine on the synthetic survey against [`tools/crosscheck.py`](tools/crosscheck.py), an independent pandas implementation of the same rules;
- recovery of every problem planted in the sample by [`tools/make_sample.py`](tools/make_sample.py);
- a regression test: values typed with an extra digit in a flat column are all found, with no false alarms, rather than pulling the column onto the log scale where they hide.

To rebuild the sample, the Excel fixture and the reference values (Python 3.11+ with the packages in `requirements.txt`):

```
python tools/make_sample.py
python tools/crosscheck.py
```

## Layout

```
docs/                 the website (GitHub Pages serves this folder)
  index.html          the tool
  assets/engine.js    every check, with no page code, so the tests run the same functions
  assets/parse.js     delimited-text parser
  assets/xlsx.js      reader for the first sheet of an .xlsx file
  assets/stats.js     quantiles, octile skewness and the F distribution
  assets/cleaning.js  the pandas cleaning script and the flagged-rows file
  assets/app.js       the page interface
  sample/             the synthetic sample survey
  tests/              browser tests, reference values and fixtures
tools/                sample generator and independent reference implementation
```

## Licence and author

MIT licence. Built by Victor Odhiambo Adero, independent statistician ([ORCID 0009-0004-9707-9954](https://orcid.org/0009-0004-9707-9954)). For a full audit of a dataset, see [aderovick.github.io](https://aderovick.github.io/#contact).
