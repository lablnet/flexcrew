---
name: data-science
description: >
  Plan, analyze, visualize, and model structured data with reproducible Python
  workflows. Use for data cleaning, exploratory data analysis, statistical
  inference, predictive modeling, model evaluation, experiments, forecasting,
  and communicating findings. Prefer transparent assumptions, validated inputs,
  leakage-safe evaluation, and actionable outputs.
agents: [cowork, coding, finance]
---

# Data Science Skill

A standalone, independently authored instruction guide for data-science tasks.

## Purpose

Use this skill to turn messy datasets or analytical questions into trustworthy,
reproducible results. It covers:

- Dataset inspection, quality auditing, and cleaning
- Exploratory data analysis (EDA) and visualization
- Statistical estimation, hypothesis tests, and experiments
- Regression, classification, clustering, and anomaly detection
- Time-series analysis and forecasting
- Feature engineering, selection, and leakage prevention
- Model validation, diagnostics, calibration, and interpretation
- Reproducible notebooks, scripts, reports, and handoff artifacts

**Core principle:** A plausible-looking chart or high validation score is not
proof that an analysis is correct. Check the data-generating process, source
quality, assumptions, and evaluation design.

## When to Use

Use for requests such as:

- "Analyze this CSV and explain the biggest trends."
- "Clean these transactions and identify duplicates and missing values."
- "Does version B increase conversion compared with version A?"
- "Predict customer churn and explain which signals matter."
- "Forecast weekly sales for the next quarter."
- "Find natural segments in these customer records."
- "Build an interactive dashboard or publish a reproducible report."

Do **not** automatically use predictive modeling for a descriptive question.
Start with the simplest analysis that directly answers the decision.

## 1. Intake and Problem Framing

Before coding, identify:

1. **Decision:** What action or question will this analysis inform?
2. **Unit of analysis:** Row represents a user, order, session, day, etc.
3. **Outcome:** Target variable, metric, or desired deliverable.
4. **Data provenance:** Source, time window, sampling, filters, and ownership.
5. **Constraints:** Deadline, runtime, compute, privacy, interpretability.
6. **Success criteria:** Relevant business metric and technical metric.

If information is missing, proceed with explicit, conservative assumptions
where reasonable; ask for clarification only when the ambiguity blocks a
meaningful result.

### Typical deliverables

| Task | Primary deliverable | Supporting evidence |
|---|---|---|
| EDA | Findings and visualizations | Data quality audit, summary tables |
| Cleaning | Validated cleaned data | Transformation log, row-count checks |
| Experiment | Effect estimate and uncertainty | Design, sample size, diagnostics |
| Predictive model | Model artifact and evaluation | Split method, baseline, error analysis |
| Forecast | Forecast with uncertainty | Backtests, seasonal diagnostics |
| Segmentation | Interpretable segments | Stability and segment profiles |

## 2. Environment and Reproducibility

Recommended Python stack (use only packages needed for the task):

- **Core:** Python 3.10+, `pandas`, `numpy`, `scipy`
- **Visualization:** `matplotlib`, optionally `plotly`
- **Statistics:** `statsmodels`, `scipy.stats`
- **Machine learning:** `scikit-learn`
- **Tabular boosting, if justified:** `xgboost`, `lightgbm`, or `catboost`
- **Data validation, optional:** `pandera` or `great_expectations`
- **Large data, optional:** `polars`, `duckdb`, `pyarrow`
- **Notebooks, optional:** `jupyterlab`, `nbconvert`
- **Experiment tracking, optional:** `mlflow`

Example setup:

```bash
python -m venv .venv
source .venv/bin/activate                 # Windows: .venv\Scripts\activate
python -m pip install --upgrade pip
python -m pip install pandas numpy scipy matplotlib scikit-learn statsmodels
python -m pip freeze > requirements-lock.txt
```

Record the runtime, package versions, random seeds, input file hashes, and
important dataset versions for handoff. Do not install heavyweight dependencies
without a clear reason.

### Suggested project structure

```text
data-science-project/
├── README.md
├── data/
│   ├── raw/                 # original inputs, immutable
│   ├── interim/
│   └── processed/
├── notebooks/               # exploration only
├── src/
│   ├── load.py
│   ├── validate.py
│   ├── features.py
│   ├── train.py
│   └── evaluate.py
├── tests/
├── reports/
│   └── figures/
├── models/
├── requirements-lock.txt
└── config.yaml
```

Keep raw data unchanged. Put reusable logic in scripts/functions, not exclusively
in notebook cells.

## 3. Data Ingestion and Initial Audit

1. Determine file format, encoding, size, schema, and primary keys.
2. Inspect a sample **and** representative slices (not just the first rows).
3. Check row counts, uniqueness, null rates, dtypes, value ranges, and
   unexpected categories.
4. Examine time coverage, sampling bias, joins, and missing populations.
5. Identify private/sensitive columns and minimize exposure.

```python
import pandas as pd

path = "data/raw/records.csv"
df = pd.read_csv(path)

print("shape:", df.shape)
print("columns:", list(df.columns))
print("types:\n", df.dtypes)
print("null fraction:\n", df.isna().mean().sort_values(ascending=False))
print("duplicate rows:", df.duplicated().sum())
print("summary:\n", df.describe(include="all").transpose())
```

**Checks to consider:**

- Duplicate natural IDs or duplicate event keys
- Invalid date parsing, inconsistent time zones, and daylight-saving issues
- Numeric data stored as text or with mixed currencies/units
- Invalid ranges and impossible temporal ordering
- Category spelling variants and unknown/other buckets
- Join cardinality explosions and unmatched IDs
- Selection bias and incomplete period coverage

Do not silently coerce invalid values to `NaN` or discard rows; quantify and
report the effect of every nontrivial transformation.

## 4. Cleaning and Transformations

Use a reproducible transformation pipeline:

1. Preserve raw input and define expected schema.
2. Normalize column names and parse types with explicit errors handling.
3. Resolve duplicates based on the business key and a documented priority rule.
4. Flag invalid records instead of automatically deleting them.
5. Handle missingness according to its cause and downstream task.
6. Validate invariants after every critical transformation.
7. Save transformed data in a stable format such as Parquet when appropriate.

Example:

```python
import pandas as pd

orders = pd.read_csv("data/raw/orders.csv")
original_count = len(orders)

orders["order_ts"] = pd.to_datetime(orders["order_ts"], utc=True, errors="coerce")
orders["amount"] = pd.to_numeric(orders["amount"], errors="coerce")

invalid = orders[orders["order_ts"].isna() | orders["amount"].isna()].copy()
valid = orders.drop(index=invalid.index).copy()

assert len(valid) + len(invalid) == original_count
print({"input": original_count, "valid": len(valid), "invalid": len(invalid)})
```

**Missing values:** Analyze whether missingness is structural, plausibly random,
or related to the target. Fit imputers on training data only when modeling.
Never use target-derived fields to fill predictors.

**Outliers:** Distinguish data errors from legitimate rare observations. Avoid
removing legitimate large orders, users, or events merely because they are far
from the mean. Use robust summaries and domain-specific bounds.

## 5. Exploratory Data Analysis (EDA)

Build an EDA narrative, not a chart dump:

1. **Volume:** total rows, distinct entities, trend over time.
2. **Distribution:** numeric ranges, skew, zero inflation, categorical mix.
3. **Relationships:** cross-tabs, correlations, grouped outcomes.
4. **Time:** seasonality, structural breaks, cohorts, missing periods.
5. **Segments:** meaningful slices, support sizes, potential confounders.
6. **Quality:** anomalies and caveats that affect interpretation.

Recommended figures:

- Histogram or ECDF for distribution
- Box/violin plot for group variation
- Line chart for trends with time intervals and sample counts
- Scatter plot for continuous relationships
- Heatmap for a small, interpretable matrix
- Bar chart for ranked categories with clear denominators

Do not use a pie chart for many tiny categories. Label axes, units, periods,
metric definitions, and aggregation. Avoid misleading truncation or dual axes.
Treat correlation as association, not causation.

## 6. Statistical Analysis and Experiments

### Choose the estimand first

Specify the quantity to estimate (difference in mean, conversion rate lift,
relative risk, odds ratio, slope, etc.) before choosing a statistical test.

### Common choices

| Scenario | Possible method | Important checks |
|---|---|---|
| Two independent means | Welch's t-test / bootstrap CI | Independence, shape, outliers |
| Two conversion rates | Difference in proportions / logistic regression | Denominators, independence |
| Paired observations | Paired t-test / paired bootstrap | Matching and pairing |
| Several groups | ANOVA / regression | Model residuals, multiplicity |
| Continuous association | Regression / correlation | Confounding, nonlinearities |
| Time-to-event | Kaplan–Meier / Cox model | Censoring, hazard assumptions |
| Randomized experiment | ITT effect + confidence interval | Randomization, sample ratio mismatch |

Report:

- Point estimate, **confidence interval**, and units
- Exact sample sizes and denominator definitions
- Test/model assumptions and diagnostics
- Practical significance, not just a p-value
- Multiplicity corrections when many comparisons are screened
- Limitations and threats to causal interpretation

### A/B testing checklist

- Predefine primary metric, guardrails, duration, and analysis method.
- Verify randomization unit (user versus session) and exposure assignment.
- Check sample-ratio mismatch and instrumentation consistency.
- Avoid repeated uncorrected peeking at p-values.
- Handle clustered observations and seasonality if applicable.
- Distinguish intention-to-treat from per-protocol analyses.
- State whether the observed effect is statistically and practically useful.

## 7. Predictive Modeling Workflow

1. Define when the prediction is made and what information is available then.
2. Select a leakage-safe split (random, grouped, chronological, or rolling).
3. Establish naive and simple baselines before complex models.
4. Fit preprocessing **only on training folds**.
5. Choose metrics that represent real costs and class balance.
6. Tune using cross-validation or a dedicated validation set.
7. Evaluate once on a final untouched test set.
8. Perform slice-based error analysis, calibration, and robustness checks.
9. Save the full preprocessing-plus-model pipeline and model metadata.

### Common pitfalls

- **Target leakage:** including post-outcome variables in features
- **Entity leakage:** the same customer or patient in train and test when
  generalizing to new entities
- **Temporal leakage:** future values used to predict earlier events
- **Preprocessing leakage:** scaling/encoding/imputation fit before the split
- **Selection bias:** evaluation data not representative of deployment
- **Metric mismatch:** optimizing accuracy for a rare-event classification task

### Example: leakage-safe tabular classification

```python
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

# Replace with the real dataset and target definition.
X = df.drop(columns=["target"])
y = df["target"]

numeric = X.select_dtypes(include="number").columns.tolist()
categorical = X.select_dtypes(exclude="number").columns.tolist()

numeric_pipe = Pipeline([
    ("impute", SimpleImputer(strategy="median")),
    ("scale", StandardScaler()),
])
categorical_pipe = Pipeline([
    ("impute", SimpleImputer(strategy="most_frequent")),
    ("encode", OneHotEncoder(handle_unknown="ignore")),
])
preprocess = ColumnTransformer([
    ("num", numeric_pipe, numeric),
    ("cat", categorical_pipe, categorical),
])
model = Pipeline([
    ("preprocess", preprocess),
    ("classifier", LogisticRegression(max_iter=2000)),
])

X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.2, stratify=y, random_state=42
)
model.fit(X_train, y_train)
prob = model.predict_proba(X_test)[:, 1]
print("ROC AUC:", roc_auc_score(y_test, prob))
print(classification_report(y_test, model.predict(X_test)))
```

**Important:** The example uses a random stratified split only for independent,
non-temporal observations. For time-series, repeat entities, or grouped data,
select an appropriate chronological/grouped splitter instead.

### Metric selection

- **Regression:** MAE, RMSE, residuals, interval coverage, domain cost.
- **Classification:** precision, recall, F1, PR-AUC, ROC-AUC, log loss,
  calibration; choose based on prevalence and consequences.
- **Ranking/retrieval:** recall@K, precision@K, NDCG, MRR; check query groups.
- **Clustering:** stability, segment interpretability, silhouette (when valid).
- **Forecasting:** MAE, WAPE/MASE where appropriate, prediction-interval
  coverage, and performance by horizon.

Avoid claiming one metric alone proves generalization.

## 8. Time-Series and Forecasting

1. Ensure dates are properly parsed, ordered, and at the intended frequency.
2. Identify gaps, missing periods, holidays, events, and changes in definitions.
3. Plot trend and seasonality; test simple seasonal-naive baselines.
4. Build lagged/rolling features using **past-only** observations.
5. Backtest with rolling-origin or expanding-window validation.
6. Match forecast horizon to the decision; report uncertainty and assumptions.
7. Examine performance by horizon and across seasonal regimes.

Never shuffle time-series observations into random train/test subsets for
forecasting. Avoid assuming that holiday, price, or other future covariates are
known unless they will actually be available at prediction time.

## 9. Model Explanation, Fairness, and Safety

- Compare feature importance with simple baselines and known domain knowledge.
- Distinguish *predictive association* from a causal influence.
- Use permutation importance or SHAP only when suitable; inspect correlated
  predictors and stability of explanations.
- Inspect group-level error rates when appropriate and legally permissible.
- Protect sensitive information; minimize collection and exposure.
- Explain uncertainty, bias, and the conditions where a model may fail.
- In high-stakes settings (health, legal, employment, lending), treat results as
  decision support requiring appropriate expert review, not definitive advice.

## 10. Quality Assurance and Testing

Minimum checks before delivery:

- [ ] Data source and time window documented
- [ ] Row counts reconciled after filters, joins, and cleaning
- [ ] Unit and currency conversions verified
- [ ] Date/time logic and missing intervals checked
- [ ] Category and label definitions documented
- [ ] Train/test or experiment separation validated
- [ ] Baseline comparisons included when modeling
- [ ] Charts have titles, labels, and honest scales
- [ ] Numerical statements match tables and calculations
- [ ] Findings distinguish facts, assumptions, and hypotheses
- [ ] Code reruns in a clean environment (or blockers documented)
- [ ] Private information removed from public-facing outputs

Example integrity tests:

```python
assert df.columns.is_unique
assert len(df) > 0
assert not df.duplicated(subset=["record_id"]).any()  # only when record_id is unique by design
assert df["amount"].ge(0).all()                  # only when negative amounts are invalid
```

Adjust assertions to actual business rules; never blindly apply generic
constraints such as `amount >= 0` to datasets containing legitimate refunds.

## 11. Communication and Reporting

Use this order for a concise stakeholder-facing report:

1. **Question and decision context**
2. **Executive summary** (3–5 evidence-based findings)
3. **Data and methodology** (source, periods, sample, exclusions)
4. **Key findings** (annotated tables/charts)
5. **Uncertainty and limitations**
6. **Recommendations** (what to do and why)
7. **Reproducibility appendix** (code, dependencies, definitions)

When a hypothesis is unsupported, say so explicitly. Never fabricate source
data, model accuracy, sample sizes, statistical significance, or citations.
If only illustrative data is available, label all outputs clearly as examples.

## 12. Handoff Artifacts

Produce only outputs that serve the task. Common deliverables:

- Cleaned CSV/Parquet dataset with data dictionary
- `.ipynb` exploration notebook and/or maintainable `.py` scripts
- Charts as `.png`/`.svg` and explanatory report as `.md`, `.docx`, or `.pdf`
- Model pipeline artifact (with package versions and intended input schema)
- Evaluation summary, error cases, and model card
- README with commands to reproduce the results

### Example README checklist

```text
Goal:
Data source and extraction date:
Input schema and expected row granularity:
Environment and installation:
How to run:
Output files:
Evaluation method:
Known limitations:
Privacy/security considerations:
```

## 13. Workflow for Requests with Attached Files

1. Inspect the provided files before assuming their structure or contents.
2. State the data source, file names, row count, and schema actually observed.
3. Select relevant checks/analyses according to the user's question.
4. Run computations and inspect generated charts and numerical outputs.
5. Verify final files exist before linking or delivering them.
6. Provide a concise summary of findings and clearly labeled caveats.

If the runtime cannot read a file, explain the blocker rather than inventing
results. If external verification is required, cite appropriate sources.

## 14. Decision Rules

- **Small, tabular dataset:** start with pandas and scikit-learn.
- **SQL-centric or larger-than-memory data:** push filtering/aggregation into
  SQL/DuckDB/Polars where feasible.
- **Causal question:** prefer sound experiment/quasi-experimental designs over
  predictive feature-importance narratives.
- **Highly imbalanced outcomes:** inspect PR-based metrics and threshold costs.
- **Temporal predictions:** enforce chronological validation.
- **Interpretable requirements:** prefer a transparent baseline and explain
  trade-offs before adopting more complex approaches.
- **No real data:** offer a clearly labeled reproducible template or synthetic
  example, not fictional findings presented as observed results.
