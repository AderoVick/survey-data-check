"""Draw the paper's figures from results/summary_a.csv and results/summary_b.csv.

    python experiments/make_figures.py

Writes docs/figures/fig1_caught.png ... fig4_estimates.png. The published rule is
a dashed grey reference line and the revised rule solid blue in every figure;
text stays in the two ink greys.
"""

from __future__ import annotations

import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import pandas as pd  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))
from summarize import HEAD_K, HEAD_M, RESULTS, ROOT  # noqa: E402

FIGURES = ROOT / "docs" / "figures"
BLUE = "#257de0"
INK, INK2, GRID, AXIS, REF = "#191919", "#666666", "#e7e7e7", "#c2c2c2", "#8a8a8a"
LW = 1.8
STYLE = {"old": {"color": REF, "lw": LW, "ls": (0, (4, 2.5)), "marker": "o", "ms": 3.5},
         "new": {"color": BLUE, "lw": LW, "marker": "o", "ms": 3.5}}
LABEL = {"old": "Published rule", "new": "Revised rule"}

plt.rcParams.update({
    "font.size": 9, "axes.edgecolor": AXIS, "axes.linewidth": .8, "axes.labelcolor": INK2,
    "xtick.color": INK2, "ytick.color": INK2, "text.color": INK, "axes.grid": True, "grid.color": GRID,
    "grid.linewidth": .6, "axes.spines.top": False, "axes.spines.right": False, "legend.frameon": False,
    "legend.fontsize": 8.5, "axes.titlesize": 9.5, "axes.titleweight": "bold", "axes.titlelocation": "left",
    "savefig.dpi": 200, "figure.dpi": 100,
})


def save(fig, name: str) -> None:
    FIGURES.mkdir(parents=True, exist_ok=True)
    fig.savefig(FIGURES / name, bbox_inches="tight", facecolor="white", metadata={"Software": None})
    plt.close(fig)
    print("wrote docs/figures/" + name)


def percent_axis(ax, top: float = 100) -> None:
    ax.set_ylim(-3, top + 3)
    ax.yaxis.set_major_formatter(lambda y, _: f"{y:.0f}%")


def fig_caught(sa: pd.DataFrame) -> None:
    d = sa[(sa.k == HEAD_K) & sa.varied & (sa.share > 0)]
    fig, axes = plt.subplots(1, 4, figsize=(9.6, 2.7), sharey=True)
    for ax, m in zip(axes, (10, 20, 40, 80)):
        for rule in ("old", "new"):
            s = d[(d.m == m) & (d.rule == rule)].sort_values("share")
            ax.plot(100 * s.share, 100 * s.caught, label=LABEL[rule], **STYLE[rule])
        ax.set_title(f"{m} interviews each")
        ax.set_xscale("log")
        ax.set_xticks([10, 25, 50, 100], ["10%", "25%", "50%", "100%"])
        ax.minorticks_off()
        ax.set_xlabel("Interviews made up")
        percent_axis(ax)
    axes[0].set_ylabel("Surveys in which the\nfalsifier was flagged")
    axes[-1].legend(loc="lower right")
    fig.tight_layout(w_pad=1.2)
    save(fig, "fig1_caught.png")


def fig_false_alarms(sa: pd.DataFrame) -> None:
    d = sa[sa.share == 0]
    fig, axes = plt.subplots(2, 3, figsize=(9.6, 4.6), sharex=True, sharey=True)
    for i, (varied, team) in enumerate(((False, "Equal interviewers"), (True, "Varied interviewers"))):
        for j, k in enumerate((6, 12, 24)):
            ax = axes[i, j]
            for rule in ("old", "new"):
                s = d[(d.k == k) & (d.varied == varied) & (d.rule == rule)].sort_values("m")
                ax.plot(s.m, 100 * s.survey_any, label=LABEL[rule], **STYLE[rule])
            ax.set_title(f"{team}, team of {k}")
            ax.set_xscale("log")
            ax.set_xticks([10, 20, 40, 80], ["10", "20", "40", "80"])
            ax.minorticks_off()
            percent_axis(ax)
            if i == 1:
                ax.set_xlabel("Interviews per interviewer")
        axes[i, 0].set_ylabel("Surveys with an honest\ninterviewer flagged")
    axes[0, 0].legend(loc="upper left")
    fig.tight_layout(w_pad=1.2, h_pad=1.4)
    save(fig, "fig2_false_alarms.png")


def fig_icc_flags(sb: pd.DataFrame) -> None:
    d = sb[(sb.k == HEAD_K) & (sb.m == HEAD_M)]
    fig, axes = plt.subplots(1, 3, figsize=(9.6, 2.9), sharey=True)
    for ax, tau in zip(axes, (0, 0.05, 0.1)):
        for rule in ("old", "new"):
            s = d[d.tau == tau].sort_values("rho")
            ax.plot(s.rho, 100 * s[f"{rule}_flag"], label=LABEL[rule], **STYLE[rule])
        ax.set_title("No differences between regions" if tau == 0 else f"Regions hold {tau:.0%} of the variance")
        ax.set_xticks([0, .02, .05, .1], ["0", "0.02", "0.05", "0.10"])
        ax.set_xlabel("True interviewer ICC")
        percent_axis(ax)
    axes[0].set_ylabel("Questions flagged")
    axes[0].legend(loc="upper left")
    fig.tight_layout(w_pad=1.2)
    save(fig, "fig3_icc_flags.png")


def fig_estimates(sb: pd.DataFrame) -> None:
    d = sb[(sb.k == HEAD_K) & (sb.m == HEAD_M)]
    fig, axes = plt.subplots(1, 3, figsize=(9.6, 2.9), sharey=True)
    for ax, tau in zip(axes, (0, 0.05, 0.1)):
        s = d[d.tau == tau].sort_values("rho")
        ax.plot(s.rho, s.truth_within, color=INK, lw=1.0, label="Truth (within regions)")
        ax.plot(s.rho, s.mean_est, label="Ignoring regions (published)", **STYLE["old"])
        ax.plot(s.rho, s.mean_adj, label="Within regions (revised)", **STYLE["new"])
        ax.set_title("No differences between regions" if tau == 0 else f"Regions hold {tau:.0%} of the variance")
        ax.set_xticks([0, .02, .05, .1], ["0", "0.02", "0.05", "0.10"])
        ax.set_xlabel("True interviewer ICC")
        ax.set_ylim(-0.01, 0.2)
    axes[0].set_ylabel("Average estimated ICC")
    axes[0].legend(loc="upper left")
    fig.tight_layout(w_pad=1.2)
    save(fig, "fig4_estimates.png")


def main() -> None:
    sa = pd.read_csv(RESULTS / "summary_a.csv")
    sb = pd.read_csv(RESULTS / "summary_b.csv")
    fig_caught(sa)
    fig_false_alarms(sa)
    fig_icc_flags(sb)
    fig_estimates(sb)


if __name__ == "__main__":
    main()
