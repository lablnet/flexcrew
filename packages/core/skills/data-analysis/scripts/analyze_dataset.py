#!/usr/bin/env python3
"""
analyze_dataset.py - Run automated exploratory profiling on CSV/Parquet files and generate summary charts.
"""
import os
import sys
import argparse
import json

def profile_csv(path, out_dir):
    try:
        import pandas as pd
        import matplotlib.pyplot as plt
    except ImportError:
        raise RuntimeError("pandas and matplotlib are required in the VM")

    df = pd.read_parquet(path) if path.lower().endswith(".parquet") else pd.read_csv(path)
    if df.empty:
        raise ValueError("Dataset contains no records")
    summary = {
        "filename": os.path.basename(path),
        "rows": int(df.shape[0]),
        "columns": int(df.shape[1]),
        "column_types": {col: str(dtype) for col, dtype in df.dtypes.items()},
        "missing_values": {col: int(cnt) for col, cnt in df.isnull().sum().items() if cnt > 0}
    }

    os.makedirs(out_dir, exist_ok=True)
    out_json = os.path.join(out_dir, "dataset_profile.json")
    with open(out_json, "w") as f:
        json.dump(summary, f, indent=2)

    # Plot numeric distributions
    numeric_cols = df.select_dtypes(include=["number"]).columns[:4]
    if len(numeric_cols) > 0:
        fig, axes = plt.subplots(1, len(numeric_cols), figsize=(4 * len(numeric_cols), 4))
        if len(numeric_cols) == 1:
            axes = [axes]
        for ax, col in zip(axes, numeric_cols):
            df[col].dropna().hist(ax=ax, bins=20, color="#4F46E5", edgecolor="white")
            ax.set_title(col)
        plt.tight_layout()
        chart_path = os.path.join(out_dir, "distributions.png")
        plt.savefig(chart_path, dpi=150)
        plt.close()
        print(f"[SUCCESS] Exported chart: {chart_path}")

    print(f"[SUCCESS] Exported profile to {out_json}")

def main():
    parser = argparse.ArgumentParser(description="Profile dataset.")
    parser.add_argument("input", help="Path to CSV")
    parser.add_argument("--out_dir", default=os.environ.get("FLEXCREW_OUTPUT_DIR", "."), help="Output directory")
    args = parser.parse_args()
    try:
        profile_csv(args.input, args.out_dir)
    except Exception as error:
        print(f"[ERROR] {error}", file=sys.stderr)
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
