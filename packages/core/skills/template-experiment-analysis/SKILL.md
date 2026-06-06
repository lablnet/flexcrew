---
name: template-experiment-analysis
description: Structure an A/B test or scientific experiment analysis report with hypothesis formulation, sample size power, statistical significance, and launch decisions.
agents: [cowork, research]
---

# Experiment & A/B Testing Analysis Skill

Author rigorous, statistically sound experiment evaluations and product launch decision memos.

## Standard Experiment Report Structure

```markdown
# EXPERIMENT ANALYSIS: [Experiment Name / ID]

**Author:** [Product Manager / Data Scientist]  
**Dates Active:** [YYYY-MM-DD to YYYY-MM-DD]  
**Target Metric:** [Primary Metric: e.g., Checkout Conversion Rate]  
**Decision:** [Ship / Do Not Ship / Inconclusive]  

---

## 1. Executive Summary & Launch Recommendation
- **Decision**: Ship to 100% of traffic.
- **Observed Lift**: +4.8% relative lift on Checkout Conversion ($p = 0.008$).
- **Annualized Business Impact**: Estimated +$1.4M ARR incremental revenue.

---

## 2. Hypothesis & Experimental Design
- **Null Hypothesis ($H_0$)**: Redesigned 1-click checkout does not change conversion rate.
- **Alternative Hypothesis ($H_1$)**: Redesigned 1-click checkout increases conversion rate by $\ge 3\%$.
- **Sample Size & Power**: 120,000 visitors per variant (80% statistical power at $lpha = 0.05$).

---

## 3. Statistical Results & Guardrail Metrics

| Metric | Control (A) | Variant (B) | Relative Delta | Confidence Interval (95%) | P-Value | Stat Sig? |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **Primary: Conversion** | 3.24% | 3.40% | **+4.9%** | [+1.4%, +8.4%] | $p = 0.007$ | **YES** |
| **Secondary: AOV** | $48.20 | $48.55 | +0.7% | [-0.8%, +2.2%] | $p = 0.380$ | NO |
| **Guardrail: Refunds** | 1.10% | 1.12% | +1.8% | [-4.2%, +7.8%] | $p = 0.612$ | SAFE |
| **Guardrail: Latency** | 180ms | 182ms | +1.1% | [-2.0%, +4.2%] | $p = 0.490$ | SAFE |

---

## 4. Segment Breakdown & Novelty Effects
- Analysis by platform (iOS vs Android vs Web).
- Day-by-day cumulative lift tracking to detect novelty decay.

---

## 5. Rollout Plan & Post-Launch Monitoring
- Phased rollout schedule (25% -> 50% -> 100%).
- Real-time monitoring metrics and automatic rollback triggers.
```
