# Tabular Outlier & Anomaly Detection Standards

## 1. Interquartile Range (IQR) Method
- First Quartile ($Q_1$): 25th percentile.
- Third Quartile ($Q_3$): 75th percentile.
- Interquartile Range: $\text{IQR} = Q_3 - Q_1$.
- Outlier Bounds:
  - Lower Bound: $Q_1 - 1.5 \times \text{IQR}$
  - Upper Bound: $Q_3 + 1.5 \times \text{IQR}$

## 2. Z-Score Method (For Normal Distributions)
- $Z = \frac{X - \mu}{\sigma}$
- Any data point with $|Z| > 3.0$ is flagged as an outlier (less than 0.3% probability in a normal distribution).
