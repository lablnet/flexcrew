# Data Analysis Task Playbook: Exploratory Data Analysis (EDA)

Standard operating procedures for ingesting, auditing, summarizing, and visualizing structured datasets.

## Phases
1. **Data Ingestion & Integrity Check**:
   - Inspect shape, columns, dtypes, null percentages, and duplicates.
   - Flag anomalies: extreme outliers, negative quantities where impossible, inconsistent date formats.
2. **Statistical Profiling**:
   - Compute mean, median, IQR, variance, skewness for numeric fields.
   - Compute cardinality and frequency distributions for categorical fields.
3. **Visualization Generation**:
   - Produce focused figures: Distributions (histograms/KDE), Correlations (heatmaps), Trends (time series).
   - Export charts as 300 DPI PNGs into `$FLEXCREW_OUTPUT_DIR`.
