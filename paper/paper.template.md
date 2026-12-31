---
title: "{{paper_title}}"
author: "Victor Odhiambo Adero"
date: "{{date_text}}"
---

# {{paper_title}}

**Victor Odhiambo Adero** · Independent researcher · ORCID [0009-0004-9707-9954](https://orcid.org/0009-0004-9707-9954)  
Working paper · {{date_text}} · Simulation study with known truth  
{{doi_line}}[The tool]({{base_url}}) · [Code and data]({{repo_url}})

## Abstract

Survey Data Check is a free, open-source tool that checks a survey export in the browser. Two of its checks concern interviewers. One compares each interviewer with the team, to find someone who makes up interviews. The other estimates how much of each question's variation lies between interviewers. Both used fixed rules whose error rates were unknown. I tested them on {{surveys_total}} simulated surveys in which the truth was known. Teams had {{k_list}} interviewers with {{m_list}} interviews each. In some surveys one interviewer made up {{share_list}}% of their interviews. In others, each question had a known interviewer effect, and regions could differ. With the published rule, an interviewer who made up a quarter of their interviews was flagged in {{caught_old_25_min}}% to {{caught_old_25_max}}% of surveys. Because it compared medians, the length check flagged at most {{old_fast_under_half_max}}% of those who made up fewer than half. In surveys without a falsifier, an honest interviewer was flagged in up to {{fa_old_equal_survey_max}}% of surveys in teams of similar interviewers, and up to {{fa_old_varied_survey_max}}% in teams whose honest interviewers differed. When regions differed, up to {{null_old_10_max}}% of questions with no interviewer effect were flagged. I revised both checks. Each interviewer is now compared with the rest of the team, using a binomial test that allows for the number of interviewers and a minimum gap chosen on separate tuning surveys. Interviewer effects are estimated within areas when the file has an area column. On new surveys, the revised rule flagged the same falsifier in {{caught_new_25_min}}% to {{caught_new_25_max}}% of surveys. In teams of similar interviewers it flagged an honest interviewer in at most {{fa_new_equal_survey_max}}% of surveys. In varied teams it flagged them more often when the team was small or the workload large. Questions without an interviewer effect were flagged in at most {{null_new_max_all}}% of cases. All data are synthetic.

**Keywords** · survey data quality, interviewer falsification, curbstoning, interviewer effects, intraclass correlation, paradata, data validation, multiple testing, simulation study

## 1. Introduction

In a face-to-face survey, a supervisor can still act while fieldwork is running. An interviewer who rushes, skips questions or makes up interviews can be retrained, reassigned or rechecked. Every interview they made up can be redone, and that is cheapest before the team leaves the area. Survey organisations therefore combine back-checks, in which a supervisor revisits or recontacts some respondents, with statistical screening of the data that arrive each day (Thissen and Myers 2016; Winker 2016). Screening points the back-checks at the interviewers whose data look least like everyone else's.

Survey Data Check is a free tool for that screening. A user drops a CSV or Excel export into a web page. The checks run in the browser, and the file never leaves the user's device. The report lists duplicates, missing-value codes, unusual values, rushed and overlong interviews, straightlining, impossible GPS points and problems with weights, each with the rows behind it. Two of its checks concern interviewers. The interviewer table compares each interviewer with the team on interview length, straightlining, skipped questions and repeated GPS points. The interviewer-effect check estimates, for each numeric question, the intraclass correlation (ICC) between answers collected by the same interviewer, with its design effect and an F test (Kish 1962).

Both checks used fixed rules chosen by judgment, as such tools often do. A rule of this kind makes two errors. It can miss the interviewer who made up interviews, and it can flag an honest one. A supervisor who acts on its flags pays for both. A falsifier who is missed contaminates the data. An honest interviewer who is flagged loses time and trust, and so does the tool. Neither error rate was known. A real survey cannot measure them, because nobody knows for certain which interviews were made up, or how much of a question's variation the interviewers caused.

This paper measures them with simulated surveys in which the truth is known, run through the tool's own code. I ask four questions:

1. How often does the published interviewer table flag an interviewer who makes up part of their interviews, by the share they make up and the size of the team?
2. How often does it flag honest interviewers, in teams of similar interviewers and in teams where honest interviewers differ?
3. How often does the interviewer-effect check flag questions that have no interviewer effect, and how often does it miss real ones, when interviewers work in different regions?
4. Can simple, explainable changes do better, judged on surveys that played no part in choosing them?

The answer to the last question was yes, with a trade-off described in Section 5. The tool now uses the revised rules. Every number in this paper comes from the code and saved results in the repository.

## 2. Related work

### 2.1 Interviewer falsification

Interviewer falsification covers any intentional departure from the interviewer's instructions, from making up whole interviews to filling in skipped questions or interviewing the wrong person. Detecting it usually combines reinterviews of a sample of respondents with statistical indicators computed from the data (Thissen and Myers 2016; Winker 2016). Made-up data tend to differ from real data in ways that such indicators can pick up. Answers to rating scales show less variation and fewer extreme or inconsistent patterns (Menold and Kemper 2014). Repeated response patterns, such as identical answers across a battery, or near-identical records, suggest simplified or copied data (Blasius and Thiessen 2015; Kuriakose and Robbins 2016). Paradata such as interview length and GPS position can also show interviews that were too short or recorded in the same place. Schwanhäuser, Sakshaug and Kosyakova (2022) compare statistical methods for identifying falsifiers. Straightlining itself can be measured in several ways (Kim et al. 2019). Survey Data Check uses the simplest: the same answer to every item of a battery.

A screening tool reduces these indicators to a flag per interviewer. That step needs a comparison. Each interviewer's rate can be compared with fixed cut-offs, with the team's rate or with the spread of rates across interviewers. It also needs a guard against chance, because a team of 24 interviewers gives 24 chances for one of them to stand out by luck on each indicator.

### 2.2 Interviewer effects

Answers to the same question tend to be more alike within an interviewer's workload than across workloads. Kish (1962) measured this as the intraclass correlation ρ among answers collected by the same interviewer. With m interviews per interviewer, it inflates the variance of a mean by the design effect 1 + (m − 1)ρ (Kish 1962; Groves 1989). Even a small ρ matters with large workloads. With 40 interviews each, ρ = 0.05 nearly triples the variance.

Interviewer effects are hard to separate from area effects. Interviewers usually work in their own areas, and respondents in the same area answer alike for reasons that have nothing to do with the interviewer. Only an interpenetrated design, in which interviewers are assigned at random, separates the two cleanly. O'Muircheartaigh and Campanelli (1998) used such a design to compare the effect of interviewers with that of sample clusters on survey precision. West, Kreuter and Jaenichen (2013) asked how far apparent interviewer effects reflect sampling, measurement error or nonresponse. West and Olson (2010) showed that part of interviewer variance can come from differences in who responds, not in how questions are asked. A tool that computes ICCs from a plain export cannot fix every source of confounding. It can, however, compare interviewers within areas whenever several of them worked in the same area. The one-way analysis-of-variance estimator of ρ and its F test are standard (Searle, Casella and McCulloch 1992; Donner 1986). The nested version compares interviewers only with others in the same area.

## 3. The tool's interviewer checks

### 3.1 The interviewer table

The tool finds the interviewer column from its name and contents. For each interviewer, it computes the median interview length, the share of their eligible respondents who straightlined a battery, the share of answers missing and the share of their GPS points shared with at least two other interviews. Table 1 gives the published rule (the release before this study) and the revised rule.

**Table 1.** The interviewer table's rule, as published and as revised. A rate is an interviewer's count divided by the number it is out of: interviews with a valid length, respondents who answered every item of a battery, answer cells or valid GPS points. In the revised rule, "the rest" means the other interviewers of the team pooled, and *k* is the number of interviewers with data for that check.

{{table_rules_md}}

The published rule compared each interviewer with the whole team, including the interviewer. Its length check used the interviewer's median, and its GPS check used a fixed share. The revised rule uses the same four indicators, with the length check changed to a rate: the share of quick interviews, those under half the team's median length. The tool already flags interviews under a third of the median one by one. The interviewer table adds a pattern across an interviewer's workload. Every check then asks for three things. The gap from the rest of the team must be large: at least {{margin_points}} percentage points and {{ratio_word}} the rest's rate. It must rest on at least three cases. And chance must be an unlikely explanation. A one-sided binomial test of the interviewer's count against the rest's rate must give p below 0.05/*k*, a Bonferroni correction for the *k* interviewers who could have stood out (Dunn 1961). Section 4.4 explains how the margin was chosen.

### 3.2 Interviewer effects

For every numeric question that is not an ID, time, weight or GPS column, the tool computes the one-way analysis-of-variance estimate of the interviewer ICC,

ρ̂ = (MSB − MSW) / (MSB + (n₀ − 1) MSW),

where MSB and MSW are the mean squares between and within interviewers and n₀ is the usual average group size for unequal groups (Searle, Casella and McCulloch 1992). It reports the F test of MSB/MSW, the design effect 1 + (m − 1) max(0, ρ̂) with m the average workload, and the effective sample size. The published rule flags a question when ρ̂ ≥ 0.05 and p < 0.01. Its report warned that part of the ICC may reflect differences between areas, but it could do nothing about them.

The revised check adds an area column to the columns the tool recognises by name (region, district, cluster, village, enumeration area and similar). The user can also choose it by hand. When one is present, the tool estimates the ICC within areas, from a nested analysis of variance. Interviewers are compared only with others in the same area, and areas with a single interviewer add nothing to the between-interviewer mean square. The estimate is the share of the within-area variation that lies between interviewers. The same thresholds apply, now to the within-area ICC and its F test. When every interviewer worked in an area of their own, the two effects cannot be separated. The report says so and keeps the unadjusted ICC. The area column is still checked like any other answer, for spelling variants and missing values.

## 4. Study design

### 4.1 Simulated surveys

Both studies generate surveys as CSV text and pass them through the tool's own parser and analysis engine, the same JavaScript files that the web page runs, in a headless browser. Nothing in the generator imports the engine. Every survey has its own seed, so every result can be reproduced. Table 2 lists the generator's settings, read from the code.

**Table 2.** Settings of the survey generator (experiments/sim/generate.js). Interviewers work three to a region in both studies.

{{table_generator_md}}

*Study A, the interviewer table.* A team of *k* = {{k_list}} interviewers each completes *m* = {{m_list}} interviews. In a team of *equal* interviewers, every honest interviewer has the same expected interview length, straightlining rate and missing rate. Differences between them are chance alone. In a *varied* team, each honest interviewer has their own pace and their own straightlining and missing rates, drawn once per survey. About a third of them work more than 15% faster or slower than the typical pace, and about one in twelve has at least twice the typical straightlining rate. In surveys with a falsifier, interviewer E01 makes up {{share_list}}% of their interviews, rounded to whole interviews. With 10 interviews, a quarter is 3 interviews and a tenth is 1, which cannot reach any check's three-case minimum on its own. A made-up interview is short, often straightlined, often recorded at one of two fixed GPS points, and has fewer missing answers than a real one. Each combination of team size, workload, team type and share made up (none, or one of the four) is a cell. Study A has {{cells_a}} cells with {{reps_a}} surveys each, {{surveys_a}} surveys in all.

*Study B, interviewer effects.* Each survey has 20 continuous questions. For each question, the answer of respondent *i*, interviewed by interviewer *j* in region *r*, is 50 + 10(√τ a<sub>r</sub> + √ρ b<sub>j</sub> + √(1 − τ − ρ) e<sub>i</sub>), with independent standard normal terms. The true interviewer ICC ρ is 0, 0.01, 0.02, 0.05 or 0.10, four questions at each level. The regional share of variance τ is 0, 0.05 or 0.10 for the whole survey. A τ of 0.10 means that a tenth of a question's variance lies between regions, a modest value for many survey questions. Every question has a known interviewer effect of its own. The within-area ICC that the revised check estimates is ρ/(1 − τ). Study B crosses team size and workload with the three values of τ, giving {{cells_b}} cells with {{reps_b}} surveys each: {{surveys_b}} surveys and {{questions_b}} questions in all.

### 4.2 Measures

For the interviewer table, a *catch* is a survey in which the falsifier was flagged on any check. A *false alarm* is an honest interviewer flagged on any check. False alarms are reported in two ways. The per-interviewer rate is the share of honest interviewers flagged. The per-survey rate is the share of surveys with no falsifier in which at least one honest interviewer was flagged. A supervisor sees the per-survey rate: it is the chance that the report sends them after someone who did nothing wrong. For interviewer effects, the measures are the share of questions flagged at each true ICC, and the mean estimated ICC against the truth. Both rules are scored on the same simulated surveys. The published rule is recomputed by a copy of the published release's code (experiments/sim/study.js) from the per-interviewer summaries that the engine reports. The revision did not change how those summaries are computed. To check this copy, {{pubcheck_surveys}} surveys of study A were also run through the published engine itself (experiments/check_published.py). The copy gave the same flags as the engine for all {{pubcheck_interviewers}} interviewers, {{pubcheck_flagged}} of whom were flagged. In the main run, re-applying the revised thresholds to the counts and p-values that the engine reports gave the engine's own flags for every interviewer.

Each rate in a cell of study A rests on {{reps_a}} surveys, so its Monte Carlo standard error is at most {{mc_se_a}} percentage points. In study B each rests on {{questions_per_point}} questions, at most {{mc_se_b}} points. Differences of a few points between two cells are within this noise. Where the text compares the two rules on the same surveys, it gives the standard error of the paired difference.

### 4.3 What a falsifier looks like here

The falsifier is easy to describe and fairly blatant. Made-up interviews last about a third as long as real ones. Half are straightlined, and half carry one of two GPS points. Real falsifiers may be subtler, and the study says nothing about falsifiers who copy real interviews or spread their fabrication thinly across many items. What it does show is whether a rule can see a clear signal that is diluted by the falsifier's genuine interviews. That is the usual situation when someone makes up a few interviews a day rather than all of them.

### 4.4 Choosing the revised rule's margin

The revised rule needs a minimum gap from the rest of the team. A small gap catches more falsifiers and flags more honest interviewers. The rest of the revised rule (counting interviews under half the median length, the three-case minimum, and the binomial test with its correction for the size of the team) and the within-area ICC were designed by judgment after pilot runs of 40 surveys per cell. I chose the gap with a selection rule written down before the tuning run. The repository does not record that order, but Table 3 lets a reader apply the rule to the tuning results. The pilots, the tuning run and the main run used separate seeds, so no survey of the main run played a part in any of these choices. A separate tuning run of study A ({{tune_surveys}} surveys, {{tune_reps}} per cell, with seeds that the main run never uses) scored six variants. Each variant set a margin of 10, 15 or 20 percentage points and a ratio of 2 or 3 to the rest of the team's rate. Among the variants that flagged an honest interviewer in no more surveys than the published rule, for equal and for varied teams separately, the one that most often caught a falsifier who made up a quarter of their interviews was to be chosen. Table 3 shows the tuning results.

**Table 3.** The tuning run: six variants of the revised rule and the published rule, scored on {{tune_surveys}} surveys that are not part of the main study. False alarms are the share of surveys without a falsifier in which an honest interviewer was flagged. Catches are the share of surveys in which the falsifier was flagged. Both are averaged over the cells. The chosen variant is marked.

{{table_tuning_md}}

Margins of 10 points flagged honest interviewers in more varied-team surveys than the published rule ({{tune_v0_fa_varied}}% against {{tune_pub_fa_varied}}%). Margins of 20 points stayed well within both limits but caught a quarter-time falsifier less often. The margin of {{margin_points}} points met both limits and caught that falsifier in {{tune_new_caught_quarter}}% of tuning surveys, against {{tune_pub_caught_quarter}}% for the published rule. The two ratios gave identical results at that margin, so the smaller ratio of 2 was kept. The chosen variant met the varied-team limit narrowly: its rate was {{tune_diff_varied}} percentage points below the published rule's, with a standard error of {{tune_diff_varied_se}} for the paired difference. On other tuning seeds it might have failed that limit, and the 20-point margin, which caught a quarter-time falsifier in {{tune_v4_caught_quarter}}% of tuning surveys, would then have been chosen. The engine was then set to this variant. The main run below uses fresh surveys.

### 4.5 Software

The engine is the tool's own docs/assets/engine.js. Its numbers are tested against an independent Python implementation of the same rules (tools/crosscheck.py, written with pandas and SciPy) on a sample survey with planted problems. The {{browser_tests}} browser tests check the counts exactly and the statistics to within 10⁻⁷ (an absolute error for values below one, such as p-values and ICCs, and a relative error above), including the binomial tails, the F tests and the within-area ICCs. The simulation runs the engine in a headless Chromium browser (Microsoft Edge here, Chrome in continuous integration). Python summarises the saved records and draws the figures.

## 5. Results

### 5.1 Catching a falsifier

Figure 1 and Table 4 show how often each rule flagged the falsifier. Both rules flagged an interviewer who made up all their interviews in every survey of every cell. The published rule caught one who made up half of them in {{caught_old_50_min}}% to {{caught_old_50_max}}% of surveys, and one who made up a quarter in {{caught_old_25_min}}% to {{caught_old_25_max}}%. The length check contributed almost nothing to these catches: it flagged at most {{old_fast_under_half_max}}% of falsifiers who made up less than half their interviews, and at most {{old_fast_half_max}}% of those who made up half. An interviewer's median length does not fall below half the team's median until more than half of their interviews are short. Below that, the published rule relied on straightlining and GPS, whose fixed thresholds a quarter-time falsifier's diluted rates often failed to reach.

![Four panels, one per workload from 10 to 80 interviews per interviewer, in a varied team of {{head_k}}. Each shows the share of surveys in which the falsifier was flagged against the share of interviews they made up, from 10% to 100%. With {{head_m}} interviews each, the revised rule flags a falsifier who made up a quarter of their interviews in {{caught_new_25_head}}% of surveys and the published rule in {{caught_old_25_head}}%. Both flag every falsifier who made up all their interviews](../docs/figures/fig1_caught.png)

*Figure 1. Share of surveys in which the interviewer who made up interviews was flagged, by the share they made up and their workload, in a varied team of {{head_k}} interviewers ({{reps_a}} surveys per point).*

**Table 4.** Share of surveys (%) in which the falsifier was flagged, published rule / revised rule, by share of interviews made up and workload. Teams of {{head_k}}; equal and varied teams.

{{table_caught_md}}

The revised rule caught the quarter-time falsifier in {{caught_new_25_min}}% to {{caught_new_25_max}}% of surveys. The lowest rates were at a workload of ten, where a quarter is three interviews. In a varied team of {{head_k}} with {{head_m}} interviews each, it caught them in {{caught_new_25_head}}% of surveys, against {{caught_old_25_head}}% for the published rule. Most of the gain came from the quick-interview check, which caught {{caught_new_25_fast_head}}% of them on its own. A falsifier who made up a tenth of their interviews remained hard to catch: {{caught_new_10_min}}% to {{caught_new_10_max}}% of surveys with the revised rule, and {{caught_old_10_min}}% to {{caught_old_10_max}}% with the published one. With 40 interviews, a tenth is four. Four quick, partly straightlined interviews among 36 real ones are hard to tell from chance.

### 5.2 False alarms

Figure 2 and Table 5 show how often each rule flagged honest interviewers in surveys without a falsifier. In teams of equal interviewers, where differences are chance alone, the published rule flagged an honest interviewer in up to {{fa_old_equal_survey_max}}% of surveys, in a team of {{fa_old_equal_survey_max_k}} with {{fa_old_equal_survey_max_m}} interviews each. All {{fa_old_equal_flags}} of its false alarms in equal teams, over every cell, came from its straightlining check. That check asked for only three straightlined respondents and a rate three times the team's. In a large team with a common straightlining rate of about {{honest_straight_rate}}%, someone often reached it by chance. The revised rule's binomial test allows for the size of the team. It flagged an honest interviewer in at most {{fa_new_equal_survey_max}}% of surveys of equal interviewers.

![Six panels: equal interviewers (top) and varied interviewers (bottom), for teams of 6, 12 and 24. Each shows the share of surveys without a falsifier in which an honest interviewer was flagged, against the workload. In the top row the revised rule stays low while the published rule peaks at {{fa_old_equal_survey_max}}% for a team of {{fa_old_equal_survey_max_k}} at {{fa_old_equal_survey_max_m}} interviews each. In the bottom row both rules flag honest interviewers more often. The revised rule peaks at {{fa_new_varied_survey_max}}% for a team of {{fa_new_varied_survey_max_k}} at {{fa_new_varied_survey_max_m}} interviews each, and at 80 interviews each it lies above the published rule for every team size](../docs/figures/fig2_false_alarms.png)

*Figure 2. Share of surveys without a falsifier in which at least one honest interviewer was flagged, by team type, team size and workload ({{reps_a}} surveys per point).*

**Table 5.** False alarms in surveys without a falsifier: the share of honest interviewers flagged and the share of surveys with at least one flagged (%), published rule / revised rule, by team type and workload, averaged over team sizes.

{{table_false_md}}

Varied teams are a different matter. Here some honest interviewers really are faster, or have more respondents who straightline. The more interviews they do, the more clearly the binomial test sees it. The revised rule flagged an honest interviewer in {{fa_new_varied_survey_head}}% of varied-team surveys of {{head_k}} interviewers with {{head_m}} interviews each ({{fa_old_varied_survey_head}}% for the published rule; revised minus published {{fa_varied_head_diff}} points, standard error {{fa_varied_head_diff_se}}). Over all varied-team cells, the revised rule flagged an honest interviewer in {{fa_new_varied_all}}% of surveys and the published rule in {{fa_old_varied_all}}% (revised minus published {{fa_varied_all_diff}} points, standard error {{fa_varied_all_diff_se}}). Averaged over team sizes, it flagged an honest interviewer in fewer surveys than the published rule at 10 and 20 interviews each, and in more at 40 and 80 (Table 5). At 80 interviews each the figures were {{fa_new_varied_m80}}% and {{fa_old_varied_m80}}%. The pattern also depended on the size of the team. In varied teams of six, the revised rule flagged more honest interviewers at every workload; in teams of 24, it flagged fewer except at 80 interviews each (Figure 2). The revised rule's worst cell was {{fa_new_varied_survey_max}}%, in a team of {{fa_new_varied_survey_max_k}} with {{fa_new_varied_survey_max_m}} interviews each; the published rule's was {{fa_old_varied_survey_max}}%, in a team of {{fa_old_varied_survey_max_k}} with {{fa_old_varied_survey_max_m}}. Of its false alarms in varied teams, {{fa_new_varied_share_fast}}% were for quick interviews and {{fa_new_varied_share_straightlining}}% for straightlining. Per honest interviewer, the rate stayed low: at most {{fa_new_varied_rate_max}}%, against {{fa_old_varied_rate_max}}% for the published rule. These interviewers are not falsifiers, but a supervisor may still want to know about an interviewer whose interviews are often under half the usual length. The report states the rate and the gap from the rest of the team, so the supervisor can judge the size of the difference as well as its existence.

### 5.3 Interviewer effects when regions differ

Figure 3 shows the share of questions flagged as having an interviewer effect, in teams of {{head_k}} with {{head_m}} interviews each. Without regional differences, the two checks behaved much alike. Questions with no interviewer effect were flagged in at most {{null_old_0_max}}% of cases in any cell by the published check, and in at most {{null_new_0_max}}% by the within-area check.

![Three panels for regional shares of variance of 0, 5% and 10%. Each shows the share of questions flagged against the true interviewer ICC from 0 to 0.10. Without regional differences the two lines nearly coincide. With them the published rule's line starts high, at {{null_old_5_head}}% and then {{null_old_10_head}}% of questions with no interviewer effect, while the revised rule's line still starts near zero](../docs/figures/fig3_icc_flags.png)

*Figure 3. Share of questions flagged as having an interviewer effect, by the true interviewer ICC and the share of variance between regions, in teams of {{head_k}} interviewers with {{head_m}} interviews each ({{questions_per_point}} questions per point).*

When regions differed, the published check counted the regional differences as interviewer effects. With a tenth of the variance between regions, it flagged {{null_old_10_head}}% of questions that had no interviewer effect at all in this condition, and up to {{null_old_10_max}}% across team sizes and workloads. With a twentieth, it flagged {{null_old_5_head}}%. These are false findings, and the interviewer design effects that came with them were wrong too. For a question with no interviewer effect, the published estimate implied an average interviewer design effect of {{deff_old_null_10_head}} with a tenth of the variance between regions; the true interviewer design effect was 1. Clustering by region does inflate the variance of a mean, in this design by more than that, but it is part of the sample design. An analysis allows for it through the sample's cluster variable, not through a measure of interviewer effects. The within-area check flagged at most {{null_new_max_all}}% of such questions in any of the {{cells_b}} conditions, each with {{questions_per_point}} questions. With a 1% significance level, a highest rate of this size among {{cells_b}} conditions is what chance alone would give.

**Table 6.** Share of questions flagged (%), published check / within-area check, by true interviewer ICC and regional share of variance. Teams of {{head_k}} interviewers with {{head_m}} interviews each. Rows give the interviewers' share of the total variance, ρ; the within-area check estimates ρ/(1 − τ).

{{table_icc_md}}

The within-area check has a cost. Interviewers are compared only with others in their region, so its F test has fewer degrees of freedom between interviewers: 8 instead of 11 in a team of 12. Without regional differences it flagged a true ICC of 0.10 in {{power_new_0_10_head}}% of cases at this workload, against {{power_old_0_10_head}}% for the published check. The threshold sets another limit. A question is flagged only when the estimated ICC is at least 0.05. When the true ICC is exactly 0.05, an estimate close to the truth falls below the threshold about half the time, so about half of such questions go unflagged however large the survey. Without regional differences, the within-area check's highest rate for them in any cell was {{power_new_0_5_max}}%.

### 5.4 The estimates

Figure 4 compares the average estimated ICC with the truth. Without regional differences, both estimators were close to the truth. The published estimate differed from the true ICC by at most {{bias_est_0_max}} on average in any cell. The largest gap was an underestimate, for a true ICC of {{bias_est_0_max_rho}} in a team of {{bias_est_0_max_k}} with {{bias_est_0_max_m}} interviews each. With only six interviewers, the estimate of a true ICC of 0.10 was a little low at every workload. With regional differences, the published estimate absorbed them. It overstated the interviewer ICC by {{bias_est_5_mean}} on average when regions held 5% of the variance, and by {{bias_est_10_mean}} when they held 10%. The within-area estimate stayed within {{bias_adj_max}} of the true within-area ICC in every cell.

![Three panels for regional shares of variance of 0, 5% and 10%. Each shows the average estimated ICC against the true interviewer ICC. The within-area estimate follows the truth in every panel; the published estimate follows it without regional differences and lies well above it with them](../docs/figures/fig4_estimates.png)

*Figure 4. Average estimated interviewer ICC against the truth, in teams of {{head_k}} interviewers with {{head_m}} interviews each. The black line is the true within-region ICC, ρ/(1 − τ).*

## 6. Discussion

### 6.1 What changed in the tool

The tool now uses the revised rules. The interviewer table compares each interviewer with the rest of the team and shows a new column for quick interviews. An interviewer stands out on a check only when the gap is large and unlikely to be chance for a team of that size. The interviewer-effect check finds an area column by name and lets the user choose one. Its table then shows the ICC within areas, the interviewers' part of the design effect and the effective sample size that follow from it, and the ICC ignoring areas for comparison. When there is no area column, or every interviewer worked in an area of their own, the report says that regional differences may be part of what it shows. On the tool's own sample survey, the revised rules flag the same interviewer as before, for quick interviews, straightlining and repeated GPS points. They still find the interviewer effect planted on the eight rating questions, now within regions.

### 6.2 Using the flags

A flag is a reason to look, not a finding. The study suggests three habits for supervisors. First, read the interviewer table while fieldwork is running. A falsifier who made up a quarter of their interviews was caught in at least {{caught_new_25_m20_min}}% of surveys with 20 or more interviews each, but in only {{caught_new_25_m10_min}}% to {{caught_new_25_m10_max}}% with 10. The study scored each survey once, with every interviewer at the same workload. It did not measure how often a supervisor who looks every day is sent after an honest interviewer; each extra look adds to that chance. Second, treat a flag as a request for a back-check of that interviewer's recent interviews, not as proof. In varied teams, especially small ones or those with large workloads, the revised rule will often point at an honest but fast interviewer, and only a back-check can tell the difference. Third, keep the area column in the export. Without it, an interviewer-effect flag may only mean that the interviewer worked somewhere different. Where it is practical, assign interviewers to areas at random. Only an interpenetrated design separates interviewer effects from area effects cleanly (O'Muircheartaigh and Campanelli 1998).

### 6.3 Why not a fixed threshold?

The published rule's fixed thresholds were the root of both of its problems. A fixed threshold takes no account of how many interviews an interviewer did or how many interviewers were compared. It is too strict for a falsifier whose signal is diluted, and too loose for a large team, where someone always crosses it by chance. The binomial test gives the threshold a size that depends on the workload. The Bonferroni correction makes it depend on the team. The margin keeps a tiny gap from being flagged just because there is a lot of data. Such a rule is still simple enough to explain in one sentence in the report, and its error rates are now known for the conditions studied.

## 7. Limitations

All data are synthetic, and the conclusions hold only for surveys that resemble the generator. The falsifier made up interviews of one kind: short, half straightlined and half recorded at two places. A falsifier who takes care over length, varies answers and walks to each house would evade all four indicators. Only reinterviews or other evidence can catch them. Each survey had at most one falsifier. Several falsifiers in one team would raise the rest of the team's rates and make each harder to see. The honest differences in a varied team were set by judgment. If real teams differ more, the revised rule will flag more honest interviewers than reported here, and fewer if they differ less. The binomial test treats an interviewer's interviews as independent. For missing answers it counts cells, which are not independent within an interview. Its p-values for that check are too small, and the margin does most of the work. The test also treats the rest of the team's rate as known, though it is estimated from the same survey, which makes its p-values somewhat too small in small teams with small workloads; the false-alarm rates reported here include this effect. The Bonferroni correction covers the interviewers in a team, not the four checks, which are combined with "or", and not repeated looks at the same fieldwork.

The interviewer-effect study used normally distributed answers, interviewers nested in regions three at a time, and equal workloads. With fewer interviewers per area, the within-area check has less information; with one per area, it cannot run. Interviewer effects that reflect who an interviewer reaches rather than how they ask (West and Olson 2010), and area differences below the level of the area column, are not removed. The tuning run chose the margin from six variants. A finer search would find a slightly different value. It would be tuned to this generator, and that would not make it more trustworthy.

## 8. Conclusion

A data checker's flags are only as useful as their error rates are known. For Survey Data Check's interviewer checks, a known-truth simulation found that the published rules missed most interviewers who made up a quarter of their interviews, flagged honest interviewers by chance in large teams, and reported regional differences as interviewer effects. Comparing each interviewer with the rest of the team, using a binomial test sized to the team, and estimating interviewer effects within areas fixed most of this. The revised rules were chosen on separate surveys and checked on new ones. They remain screening rules. They tell a supervisor where to look first, and they cannot replace a visit to the respondent.

## Data and code availability

The tool, the simulation code, the saved simulation records and summaries, and the code that builds this paper are at {{repo_url}}, under the MIT licence for code and CC BY 4.0 for the paper, figures and data. `python experiments/run_study.py` re-runs the study in a headless browser. `experiments/summarize.py`, `tune.py`, `make_figures.py`, `build_paper.py` and `build_site.py` rebuild every number, table and figure from the saved records. Continuous integration re-runs the browser tests and the summaries on every change. The tool itself runs at {{base_url}}. All data are synthetic. No real survey was used.

**Use of AI tools.** An AI assistant helped write the code, draw the figures and draft the text. The study design, the interpretation and the final text are the author's responsibility. Every number in the paper is computed by the scripts in the repository from the saved results, and every reference was checked against its Crossref record.

**Funding and competing interests.** None.

## References

Blasius, J. and Thiessen, V. (2015). Should we trust survey data? Assessing response simplification and data fabrication. *Social Science Research*, 52, 479–493. https://doi.org/10.1016/j.ssresearch.2015.03.006

Donner, A. (1986). A review of inference procedures for the intraclass correlation coefficient in the one-way random effects model. *International Statistical Review*, 54(1), 67–82. https://doi.org/10.2307/1403259

Dunn, O. J. (1961). Multiple comparisons among means. *Journal of the American Statistical Association*, 56(293), 52–64. https://doi.org/10.1080/01621459.1961.10482090

Groves, R. M. (1989). *Survey Errors and Survey Costs*. Wiley. https://doi.org/10.1002/0471725277

Kim, Y., Dykema, J., Stevenson, J., Black, P. and Moberg, D. P. (2019). Straightlining: Overview of measurement, comparison of indicators, and effects in mail–web mixed-mode surveys. *Social Science Computer Review*, 37(2), 214–233. https://doi.org/10.1177/0894439317752406

Kish, L. (1962). Studies of interviewer variance for attitudinal variables. *Journal of the American Statistical Association*, 57(297), 92–115. https://doi.org/10.1080/01621459.1962.10482153

Kuriakose, N. and Robbins, M. (2016). Don't get duped: Fraud through duplication in public opinion surveys. *Statistical Journal of the IAOS*, 32(3), 283–291. https://doi.org/10.3233/SJI-160978

Menold, N. and Kemper, C. J. (2014). How do real and falsified data differ? Psychology of survey response as a source of falsification indicators in face-to-face surveys. *International Journal of Public Opinion Research*, 26(1), 41–65. https://doi.org/10.1093/ijpor/edt017

O'Muircheartaigh, C. and Campanelli, P. (1998). The relative impact of interviewer effects and sample design effects on survey precision. *Journal of the Royal Statistical Society: Series A*, 161(1), 63–77. https://doi.org/10.1111/1467-985X.00090

Schwanhäuser, S., Sakshaug, J. W. and Kosyakova, Y. (2022). How to catch a falsifier: Comparison of statistical detection methods for interviewer falsification. *Public Opinion Quarterly*, 86(1), 51–81. https://doi.org/10.1093/poq/nfab066

Searle, S. R., Casella, G. and McCulloch, C. E. (1992). *Variance Components*. Wiley. https://doi.org/10.1002/9780470316856

Thissen, M. R. and Myers, S. K. (2016). Systems and processes for detecting interviewer falsification and assuring data collection quality. *Statistical Journal of the IAOS*, 32(3), 339–347. https://doi.org/10.3233/SJI-150947

West, B. T., Kreuter, F. and Jaenichen, U. (2013). "Interviewer" effects in face-to-face surveys: A function of sampling, measurement error, or nonresponse? *Journal of Official Statistics*, 29(2), 277–297. https://doi.org/10.2478/jos-2013-0023

West, B. T. and Olson, K. (2010). How much of interviewer variance is really nonresponse error variance? *Public Opinion Quarterly*, 74(5), 1004–1026. https://doi.org/10.1093/poq/nfq061

Winker, P. (2016). Assuring the quality of survey data: Incentives, detection and documentation of deviant behavior. *Statistical Journal of the IAOS*, 32(3), 295–303. https://doi.org/10.3233/SJI-161012
