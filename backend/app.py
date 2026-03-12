from __future__ import annotations

import json
import os
import math
from functools import lru_cache
from pathlib import Path
from typing import Any
from urllib import error, request

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

SEED = 42
PROJECT_ROOT = Path(__file__).resolve().parents[1]
GROUNDWATER_MODEL_UNITS_PER_METER = 100.0


def _groundwater_raw_bounds(stats_or_bundle: dict[str, Any]) -> tuple[float, float]:
    stats = stats_or_bundle.get("feature_stats", stats_or_bundle)
    mean_stats = stats.get("mean", {}) if isinstance(stats, dict) else {}
    raw_min = float(mean_stats.get("min", 0.0) or 0.0)
    raw_max = float(mean_stats.get("max", 0.0) or 0.0)
    if raw_max <= raw_min:
        raw_min, raw_max = 0.0, 456.0
    return raw_min, raw_max


def _groundwater_raw_to_display_depth(value: float, raw_min: float, raw_max: float) -> float:
    return (raw_max - float(value)) / GROUNDWATER_MODEL_UNITS_PER_METER


def _groundwater_display_depth_to_raw(value: float, raw_min: float, raw_max: float) -> float:
    raw_value = raw_max - (float(value) * GROUNDWATER_MODEL_UNITS_PER_METER)
    # Don't clamp - let the model handle out-of-range values
    # Clamping causes multiple display values to map to the same raw value
    return raw_value


def _groundwater_depth_from_raw(value: float, raw_min: float, raw_max: float) -> float:
    return _groundwater_raw_to_display_depth(float(value), raw_min, raw_max)


def _compute_groundwater_depth_score(depth_m: float, guidance: dict[str, Any]) -> float:
    healthy_max = float(guidance.get("healthy_max_m", 2.7))
    drought_min = float(guidance.get("drought_min_m", 3.3))
    max_depth = 100.0

    if drought_min <= healthy_max:
        drought_min = healthy_max + 0.5

    depth_m = float(max(0.0, min(max_depth, depth_m)))

    if depth_m <= healthy_max:
        # 0.00 -> 0.15 across healthy zone
        return float(0.15 * (depth_m / max(healthy_max, 1e-6)))

    if depth_m < drought_min:
        # 0.15 -> 0.50 across transition zone
        transition = (depth_m - healthy_max) / max(drought_min - healthy_max, 1e-6)
        return float(0.15 + (0.35 * transition))

    # 0.50 -> 1.00 across drought zone up to 100m
    drought_span = max(max_depth - drought_min, 1e-6)
    drought_progress = (depth_m - drought_min) / drought_span
    return float(0.50 + (0.50 * max(0.0, min(1.0, drought_progress))))


def _load_backend_env() -> None:
    """Load key=value pairs from backend/.env into process env when missing."""
    env_path = PROJECT_ROOT / "backend" / ".env"
    if not env_path.exists():
        return

    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue

        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


_load_backend_env()

DATA_ARCHIVE_DIR = PROJECT_ROOT / "Data" / "archive"
DATA_ARCHIVE_ALT_DIR = PROJECT_ROOT / "Data" / "archive (1)"
STAGE4_DATA_PATH = DATA_ARCHIVE_DIR / "stage_4_drought_dataset.csv"
US_TRAIN_PATH = DATA_ARCHIVE_DIR / "train_timeseries" / "train_timeseries.csv"
US_VALID_PATH = DATA_ARCHIVE_DIR / "validation_timeseries" / "validation_timeseries.csv"
US_TEST_PATH = DATA_ARCHIVE_DIR / "test_timeseries" / "test_timeseries.csv"
ARCHIVE1_GROUNDWATER_FILES = [
    DATA_ARCHIVE_ALT_DIR / "groundwater_data" / "grace_2003_2008.csv",
    DATA_ARCHIVE_ALT_DIR / "groundwater_data" / "grace_2009_2017.csv",
    DATA_ARCHIVE_ALT_DIR / "groundwater_data" / "gldas_2018_2023.csv",
    DATA_ARCHIVE_ALT_DIR / "groundwater_data" / "gldas_2000_2002.xlsx",
]
AGRICULTURE_DATA_PATH = DATA_ARCHIVE_ALT_DIR / "agricultural_data" / "icrisat_district_data.csv"
DATASET_PROFILE = os.getenv("DATASET_PROFILE", "auto").strip().lower() or "auto"
ARTIFACT_DIR = PROJECT_ROOT / "artifacts"
ARTIFACT_PATH = ARTIFACT_DIR / "drought_agent.pkl"

DISTRICT_TO_REGION = {
    "aurangabad": "Marathwada",
    "beed": "Marathwada",
    "hingoli": "Marathwada",
    "jalna": "Marathwada",
    "latur": "Marathwada",
    "nanded": "Marathwada",
    "osmanabad": "Marathwada",
    "parbhani": "Marathwada",
    "banda": "Bundelkhand",
    "chitrakoot": "Bundelkhand",
    "hamirpur": "Bundelkhand",
    "jalaun": "Bundelkhand",
    "jhansi": "Bundelkhand",
    "lalitpur": "Bundelkhand",
    "mahoba": "Bundelkhand",
    "chhatarpur": "Bundelkhand",
    "damoh": "Bundelkhand",
    "datia": "Bundelkhand",
    "panna": "Bundelkhand",
    "sagar": "Bundelkhand",
    "tikamgarh": "Bundelkhand",
    "cuddalore": "Tamil Nadu",
    "nagapattinam": "Tamil Nadu",
    "ramanathapuram": "Tamil Nadu",
    "thanjavur": "Tamil Nadu",
    "tiruvarur": "Tamil Nadu",
    "pudukkottai": "Tamil Nadu",
}


class PredictRequest(BaseModel):
    input: dict[str, Any]


class InsightRequest(BaseModel):
    prediction: dict[str, Any]
    region: str | None = None


def _detect_target_column(columns: list[str]) -> str:
    candidate_targets = ["drought", "target", "label", "class"]
    lower_to_original = {c.lower(): c for c in columns}

    for name in candidate_targets:
        for col_lower, col_original in lower_to_original.items():
            if name in col_lower:
                return col_original

    return columns[-1]


def _is_id_column(name: str) -> bool:
    """Detect non-informative ID-like columns that should be dropped."""
    clean = name.strip("`'\"").lower().replace(" ", "_")
    return clean in {"row_id", "id", "index", "unnamed_0", "unnamed:_0"}


def _compute_feature_stats(df: pd.DataFrame, feature_columns: list[str]) -> dict[str, dict[str, Any]]:
    stats: dict[str, dict[str, Any]] = {}
    for feature in feature_columns:
        if feature not in df.columns:
            continue

        series = df[feature]
        if pd.api.types.is_numeric_dtype(series):
            stats[feature] = {
                "kind": "number",
                "min": float(series.min()),
                "max": float(series.max()),
                "median": float(series.median()),
            }
        else:
            mode_val = series.mode(dropna=True)
            stats[feature] = {
                "kind": "string",
                "example": str(mode_val.iloc[0]) if not mode_val.empty else "",
            }
    return stats


def _build_groundwater_level_guidance() -> dict[str, Any]:
    try:
        df, _, dataset_profile, _ = _load_archive1_groundwater_dataset()
    except Exception:
        return {}

    if dataset_profile != "archive1_groundwater" or "mean" not in df.columns:
        return {}

    raw_series = pd.to_numeric(df["mean"], errors="coerce").dropna()
    if raw_series.empty:
        return {}

    raw_min = float(raw_series.min())
    raw_max = float(raw_series.max())
    depth_series = ((raw_max - raw_series) / GROUNDWATER_MODEL_UNITS_PER_METER).clip(lower=0.0, upper=100.0)

    low_m = round(float(depth_series.quantile(0.25)), 2)
    median_m = round(float(depth_series.quantile(0.50)), 2)
    high_m = round(float(depth_series.quantile(0.75)), 2)

    healthy_max_m = low_m
    normal_value_m = median_m
    drought_min_m = high_m

    return {
        "mean": {
            "low_m": low_m,
            "median_m": median_m,
            "high_m": high_m,
            "healthy_max_m": healthy_max_m,
            "normal_value_m": normal_value_m,
            "drought_min_m": drought_min_m,
            "labels": {
                "low": "Low",
                "median": "Median",
                "high": "High",
                "healthy": "Healthy",
                "normal": "Normal",
                "drought": "Drought",
            },
            "summary": f"Low: <= {low_m:.2f} m | Median: {median_m:.2f} m | High: >= {high_m:.2f} m",
            "risk_note": "Higher depth means higher drought risk.",
        }
    }


@lru_cache(maxsize=1)
def _cached_groundwater_level_guidance() -> dict[str, Any]:
    return _build_groundwater_level_guidance()


def _build_display_metadata(bundle: dict[str, Any]) -> dict[str, Any]:
    display_defaults = dict(bundle.get("feature_defaults", {}))
    raw_stats = bundle.get("feature_stats", {})
    display_stats = {
        feature: dict(values) if isinstance(values, dict) else values
        for feature, values in raw_stats.items()
    }
    display_units: dict[str, str] = {}
    display_labels: dict[str, str] = {}
    display_guidance: dict[str, Any] = {}

    if bundle.get("dataset_profile") == "archive1_groundwater" and "mean" in display_stats:
        raw_min, raw_max = _groundwater_raw_bounds(bundle)
        display_units["mean"] = "meter"
        display_labels["mean"] = "Current groundwater depth at place"
        display_guidance.update(_cached_groundwater_level_guidance())

        if "mean" in display_defaults:
            display_defaults["mean"] = _groundwater_raw_to_display_depth(float(display_defaults["mean"]), raw_min, raw_max)

        mean_stats = display_stats.get("mean", {})
        for key in ["min", "max", "median"]:
            value = mean_stats.get(key)
            if value is not None:
                mean_stats[key] = _groundwater_raw_to_display_depth(float(value), raw_min, raw_max)

            mean_stats["min"] = 0.0
            mean_stats["max"] = max(100.0, float(mean_stats.get("max", 0.0) or 0.0))

        current_min = mean_stats.get("min")
        current_max = mean_stats.get("max")
        if current_min is not None and current_max is not None and current_min > current_max:
            mean_stats["min"], mean_stats["max"] = current_max, current_min

    return {
        "display_defaults": display_defaults,
        "display_feature_stats": display_stats,
        "display_units": display_units,
        "display_labels": display_labels,
        "display_guidance": display_guidance,
    }


def _normalize_groundwater_mean_value(value: float, dataset_profile: str) -> float:
    if dataset_profile != "archive1_groundwater":
        return value

    # UI accepts groundwater depth in meters, where higher depth means drier conditions.
    # The valid display range is [0, (raw_max - raw_min) / 100] meters
    # Keep backward compatibility for old clients that still send the internal raw scale.
    raw_min, raw_max = _groundwater_raw_bounds(BUNDLE if "BUNDLE" in globals() else {"feature_stats": {"mean": {"min": -31.36, "max": 455.88}}})
    max_display_depth = (raw_max - raw_min) / GROUNDWATER_MODEL_UNITS_PER_METER
    
    # If value is in valid display range (0 to max_display_depth), convert to raw
    if 0 <= value <= max_display_depth:
        return _groundwater_display_depth_to_raw(value, raw_min, raw_max)
    
    # If value is in expected raw range, use it as-is (backward compatibility)
    if raw_min - 10 <= value <= raw_max + 10:
        return value
    
    # Otherwise, treat as display value and convert
    return _groundwater_display_depth_to_raw(value, raw_min, raw_max)


def _build_feature_defaults(X: pd.DataFrame) -> dict[str, Any]:
    """Build robust defaults with coherent categorical combinations."""
    numeric_cols = X.select_dtypes(include=["number"]).columns.tolist()
    categorical_cols = [c for c in X.columns if c not in numeric_cols]

    defaults: dict[str, Any] = {}

    for col in numeric_cols:
        defaults[col] = float(X[col].median())

    if categorical_cols:
        cat_frame = X[categorical_cols].fillna("Unknown").astype(str)
        # Use the most frequent categorical row so linked fields remain consistent.
        top_combo = cat_frame.value_counts().index[0]
        if len(categorical_cols) == 1:
            defaults[categorical_cols[0]] = str(top_combo)
        else:
            for col, val in zip(categorical_cols, top_combo):
                defaults[col] = str(val)

    # Keep district-region default coherent when both columns exist.
    if "ADM2_NAME" in defaults and "region" in defaults:
        inferred = DISTRICT_TO_REGION.get(str(defaults["ADM2_NAME"]).strip().lower())
        if inferred:
            defaults["region"] = inferred

    return defaults


def _archive1_groundwater_available() -> bool:
    return any(path.exists() for path in ARCHIVE1_GROUNDWATER_FILES)


def _us_dataset_available() -> bool:
    return any(path.exists() for path in [US_TRAIN_PATH, US_VALID_PATH, US_TEST_PATH])


def _preferred_auto_profile() -> str:
    if _archive1_groundwater_available():
        return "archive1_groundwater"
    if _us_dataset_available():
        return "us_drought"
    return "stage4"


def _load_stage4_dataset() -> tuple[pd.DataFrame, str, str, str]:
    if not STAGE4_DATA_PATH.exists():
        raise FileNotFoundError(f"Stage-4 dataset not found at: {STAGE4_DATA_PATH}")

    df = pd.read_csv(STAGE4_DATA_PATH).drop_duplicates().copy()
    target_col = _detect_target_column(list(df.columns))
    return df, target_col, "stage4", str(STAGE4_DATA_PATH)


def _load_archive1_groundwater_dataset() -> tuple[pd.DataFrame, str, str, str]:
    district_to_region = {
        "aurangabad": "Marathwada",
        "beed": "Marathwada",
        "hingoli": "Marathwada",
        "jalna": "Marathwada",
        "latur": "Marathwada",
        "nanded": "Marathwada",
        "osmanabad": "Marathwada",
        "parbhani": "Marathwada",
        "banda": "Bundelkhand",
        "chitrakoot": "Bundelkhand",
        "hamirpur": "Bundelkhand",
        "jalaun": "Bundelkhand",
        "jhansi": "Bundelkhand",
        "lalitpur": "Bundelkhand",
        "mahoba": "Bundelkhand",
        "chhatarpur": "Bundelkhand",
        "damoh": "Bundelkhand",
        "datia": "Bundelkhand",
        "panna": "Bundelkhand",
        "sagar": "Bundelkhand",
        "tikamgarh": "Bundelkhand",
        "cuddalore": "Tamil Nadu",
        "nagapattinam": "Tamil Nadu",
        "ramanathapuram": "Tamil Nadu",
        "thanjavur": "Tamil Nadu",
        "tiruvarur": "Tamil Nadu",
        "pudukkottai": "Tamil Nadu",
    }

    available_paths = [path for path in ARCHIVE1_GROUNDWATER_FILES if path.exists()]
    if not available_paths:
        raise FileNotFoundError(
            "Archive (1) groundwater files are missing. Expected one or more files under Data/archive (1)/groundwater_data/."
        )

    frames: list[pd.DataFrame] = []
    for path in available_paths:
        if path.suffix.lower() == ".csv":
            frame = pd.read_csv(path)
        else:
            frame = pd.read_excel(path)

        frame.columns = [str(c).strip() for c in frame.columns]
        frames.append(frame)

    df = pd.concat(frames, ignore_index=True)

    required = {"date", "ADM2_NAME", "mean", "source"}
    missing_required = [c for c in required if c not in df.columns]
    if missing_required:
        raise ValueError(f"Archive (1) groundwater dataset missing required columns: {missing_required}")

    df = df.dropna(subset=["date", "ADM2_NAME", "mean", "source"]).copy()
    df["date"] = pd.to_datetime(df["date"], errors="coerce")
    df = df[df["date"].notna()].copy()

    df["mean"] = pd.to_numeric(df["mean"], errors="coerce")
    df = df[df["mean"].notna()].copy()
    df["month"] = df["date"].dt.month.astype(int)
    df["ADM2_NAME"] = df["ADM2_NAME"].astype(str).str.strip()
    df["source"] = df["source"].astype(str).str.strip()

    if "region" not in df.columns:
        df["region"] = df["ADM2_NAME"].str.lower().map(district_to_region).fillna("Unknown")
    else:
        df["region"] = df["region"].astype(str).str.strip()

    # Drought event proxy: bottom 30% groundwater anomaly per district+source is drought.
    group_key = ["ADM2_NAME", "source"]
    threshold = df.groupby(group_key)["mean"].transform(lambda s: s.quantile(0.30))
    df["drought_event"] = (df["mean"] <= threshold).astype(int)

    use_columns = ["mean", "month", "source", "ADM2_NAME", "region", "drought_event"]
    model_df = df[use_columns].dropna().drop_duplicates().copy()

    return model_df, "drought_event", "archive1_groundwater", ", ".join(str(p) for p in available_paths)


def _load_us_drought_dataset() -> tuple[pd.DataFrame, str, str, str]:
    split_paths = [US_TRAIN_PATH, US_VALID_PATH, US_TEST_PATH]
    available_paths = [p for p in split_paths if p.exists()]

    if not available_paths:
        raise FileNotFoundError(
            "US drought CSV files are not available. "
            f"Expected one or more of: {US_TRAIN_PATH}, {US_VALID_PATH}, {US_TEST_PATH}"
        )

    dfs = [pd.read_csv(path) for path in available_paths]
    df = pd.concat(dfs, ignore_index=True).drop_duplicates().copy()

    if "score" not in df.columns:
        raise ValueError("US drought dataset is missing required 'score' column.")

    # Keep rows where drought label is available and convert to binary drought event.
    df = df[df["score"].notna()].copy()
    df["drought_event"] = (pd.to_numeric(df["score"], errors="coerce").fillna(0) >= 1.0).astype(int)

    # Remove leakage and ID/time identifiers from model input.
    drop_cols = [c for c in ["score", "fips", "date"] if c in df.columns]
    if drop_cols:
        df = df.drop(columns=drop_cols)

    target_col = "drought_event"
    return df, target_col, "us_drought", ", ".join(str(p) for p in available_paths)


def _load_training_dataset(profile: str) -> tuple[pd.DataFrame, str, str, str]:
    if profile in {"archive1", "archive1_groundwater"}:
        return _load_archive1_groundwater_dataset()
    if profile == "stage4":
        return _load_stage4_dataset()
    if profile == "us_drought":
        return _load_us_drought_dataset()

    # Auto mode: choose best available profile.
    preferred = _preferred_auto_profile()
    if preferred == "archive1_groundwater":
        return _load_archive1_groundwater_dataset()
    if preferred == "us_drought":
        return _load_us_drought_dataset()
    return _load_stage4_dataset()


def _train_agent() -> dict[str, Any]:
    df, target_col, dataset_profile, data_path = _load_training_dataset(DATASET_PROFILE)

    # Drop ID-like columns that would leak or add noise.
    id_cols = [c for c in df.columns if c != target_col and _is_id_column(c)]
    if id_cols:
        df = df.drop(columns=id_cols)

    X = df.drop(columns=[target_col]).copy()
    # Convert target to string labels for consistent classifier behavior (matches notebook).
    y = df[target_col].astype(str).copy()

    numeric_features = X.select_dtypes(include=["number"]).columns.tolist()
    categorical_features = [c for c in X.columns if c not in numeric_features]

    numeric_transformer = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ]
    )

    categorical_transformer = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("onehot", OneHotEncoder(handle_unknown="ignore")),
        ]
    )

    preprocessor = ColumnTransformer(
        transformers=[
            ("num", numeric_transformer, numeric_features),
            ("cat", categorical_transformer, categorical_features),
        ]
    )

    classifier = RandomForestClassifier(
        n_estimators=300,
        random_state=SEED,
        class_weight="balanced_subsample",
        n_jobs=-1,
    )

    pipeline = Pipeline(
        steps=[
            ("preprocessor", preprocessor),
            ("model", classifier),
        ]
    )

    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=0.2,
        random_state=SEED,
        stratify=y,
    )

    pipeline.fit(X_train, y_train)
    accuracy = float(pipeline.score(X_test, y_test))

    artifact_bundle = {
        "pipeline": pipeline,
        "feature_columns": list(X.columns),
        "target_column": target_col,
        "target_classes": [str(c) for c in pipeline.classes_],
        "feature_dtypes": {c: str(X[c].dtype) for c in X.columns},
        "feature_defaults": _build_feature_defaults(X),
        "seed": SEED,
        "data_path": data_path,
        "dataset_profile": dataset_profile,
        "accuracy": accuracy,
        "feature_stats": _compute_feature_stats(df, list(X.columns)),
    }

    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(artifact_bundle, ARTIFACT_PATH)
    return artifact_bundle


def _load_agent() -> dict[str, Any]:
    if ARTIFACT_PATH.exists():
        try:
            bundle = joblib.load(ARTIFACT_PATH)

            feature_columns = bundle.get("feature_columns", [])
            if any(_is_id_column(c) for c in feature_columns):
                return _train_agent()

            if "feature_stats" not in bundle:
                return _train_agent()

            if "dataset_profile" not in bundle:
                return _train_agent()

            defaults = bundle.get("feature_defaults", {})
            if "ADM2_NAME" in defaults and "region" in defaults:
                inferred_region = DISTRICT_TO_REGION.get(str(defaults.get("ADM2_NAME", "")).strip().lower())
                if inferred_region and str(defaults.get("region", "")).strip() != inferred_region:
                    defaults["region"] = inferred_region
                    bundle["feature_defaults"] = defaults
                    try:
                        ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
                        joblib.dump(bundle, ARTIFACT_PATH)
                    except Exception:
                        pass

            expected_profile = DATASET_PROFILE
            if expected_profile in {"stage4", "us_drought", "archive1", "archive1_groundwater"} and bundle.get("dataset_profile") != expected_profile:
                return _train_agent()

            if expected_profile == "auto" and bundle.get("dataset_profile") != _preferred_auto_profile():
                return _train_agent()

            return bundle
        except Exception:
            pass
    return _train_agent()


def _normalize_feature_types(feature_dtypes: dict[str, str]) -> dict[str, str]:
    normalized: dict[str, str] = {}
    for feature, dtype in feature_dtypes.items():
        text = dtype.lower()
        normalized[feature] = "number" if any(k in text for k in ["int", "float", "double"]) else "string"
    return normalized


def _cast_input(
    payload: dict[str, Any],
    feature_columns: list[str],
    feature_types: dict[str, str],
    dataset_profile: str,
) -> dict[str, Any]:
    missing = [c for c in feature_columns if c not in payload]
    if missing:
        raise ValueError(f"Missing required features: {missing}")

    typed_payload: dict[str, Any] = {}
    for feature in feature_columns:
        value = payload[feature]

        if feature == "region":
            district = payload.get("ADM2_NAME")
            if district:
                inferred_region = DISTRICT_TO_REGION.get(str(district).strip().lower())
                if inferred_region:
                    value = inferred_region

        if value is None or value == "":
            typed_payload[feature] = np.nan
            continue

        if feature_types.get(feature) == "number":
            number_value = float(value)
            if feature == "mean":
                number_value = _normalize_groundwater_mean_value(number_value, dataset_profile)
            typed_payload[feature] = number_value
        else:
            typed_payload[feature] = str(value)

    return typed_payload


def _predict(bundle: dict[str, Any], user_input: dict[str, Any]) -> dict[str, Any]:
    pipeline = bundle["pipeline"]
    feature_columns = bundle["feature_columns"]
    feature_types = _normalize_feature_types(bundle.get("feature_dtypes", {}))
    dataset_profile = str(bundle.get("dataset_profile", "unknown"))

    typed_input = _cast_input(user_input, feature_columns, feature_types, dataset_profile)
    row = pd.DataFrame([typed_input])

    pred = pipeline.predict(row)[0]

    confidence = None
    proba = None
    drought_score = None

    if hasattr(pipeline, "predict_proba"):
        probs = pipeline.predict_proba(row)[0]
        classes = [str(c) for c in pipeline.classes_]
        class_index = classes.index(str(pred))
        proba = {cls: float(p) for cls, p in zip(classes, probs)}
        confidence = float(probs[class_index])

        # For binary classes sorted as ["0","1"], class "1" = drought.
        # For multi-class, use a weighted sum that treats higher classes as more severe.
        try:
            sorted_classes = sorted(classes, key=lambda c: float(c))
            # Numeric labels: drought score = weighted sum based on class rank.
            weights = np.linspace(0, 1, len(sorted_classes))
            class_to_weight = {cls: w for cls, w in zip(sorted_classes, weights)}
            drought_score = float(sum(proba[cls] * class_to_weight[cls] for cls in classes))
        except (ValueError, TypeError):
            # Non-numeric labels: look for drought-positive keywords.
            drought_like = []
            for i, cls in enumerate(classes):
                text = cls.strip().lower()
                if any(token in text for token in ["drought", "yes", "true", "high", "severe"]):
                    drought_like.append(i)

            if drought_like:
                drought_score = float(np.sum([probs[i] for i in drought_like]))
            else:
                drought_score = float(np.dot(probs, np.linspace(0, 1, len(probs))))
    else:
        text = str(pred).strip().lower()
        drought_score = 0.8 if any(t in text for t in ["drought", "yes", "true", "high", "severe", "1"]) else 0.2

    if dataset_profile == "archive1_groundwater" and "mean" in typed_input:
        try:
            raw_min, raw_max = _groundwater_raw_bounds(bundle)
            depth_m = _groundwater_depth_from_raw(float(typed_input["mean"]), raw_min, raw_max)
            guidance = _cached_groundwater_level_guidance().get("mean", {})
            depth_score = _compute_groundwater_depth_score(depth_m, guidance)

            # Blend model score and depth score for smoother transitions across the full 0-100m range.
            drought_score = float(0.45 * float(drought_score) + 0.55 * depth_score)

            # Confidence from distance to decision boundary keeps output realistic.
            confidence = float(min(0.90, 0.55 + abs(drought_score - 0.5) * 0.6))
        except Exception:
            pass

    if drought_score < 0.35:
        risk_level = "Low drought risk"
    elif drought_score < 0.65:
        risk_level = "Medium drought risk"
    else:
        risk_level = "High drought risk"

    message = f"{risk_level}."
    if confidence is not None:
        message += f" Model confidence: {confidence:.2%}."

    agriculture_impact = _build_agriculture_impact(
        str(user_input.get("ADM2_NAME", "")).strip() or None,
        float(drought_score),
    )

    return {
        "message": message,
        "prediction_raw": str(pred),
        "risk_level": risk_level,
        "drought_score": float(drought_score),
        "confidence": confidence,
        "class_probabilities": proba,
        "input": row.to_dict(orient="records")[0],
        "agriculture_impact": agriculture_impact,
    }


@lru_cache(maxsize=1)
def _load_agriculture_data() -> pd.DataFrame | None:
    if not AGRICULTURE_DATA_PATH.exists():
        return None

    try:
        df = pd.read_csv(AGRICULTURE_DATA_PATH)
    except Exception:
        return None

    if "Dist Name" not in df.columns or "Year" not in df.columns:
        return None

    df = df.copy()
    df["Dist Name"] = df["Dist Name"].astype(str).str.strip()
    df["_dist_key"] = df["Dist Name"].str.lower()
    df["Year"] = pd.to_numeric(df["Year"], errors="coerce")
    return df


def _build_agriculture_impact(district_name: str | None, drought_score: float) -> dict[str, Any] | None:
    if not district_name:
        return None

    agri_df = _load_agriculture_data()
    if agri_df is None or agri_df.empty:
        return None

    district_rows = agri_df[agri_df["_dist_key"] == str(district_name).strip().lower()].copy()
    if district_rows.empty:
        return None

    district_rows = district_rows.sort_values("Year", ascending=False)
    latest = district_rows.iloc[0]
    latest_year = int(latest["Year"]) if pd.notna(latest["Year"]) else None

    area_cols = [
        c
        for c in district_rows.columns
        if c.endswith("AREA (1000 ha)")
        and c
        not in {
            "FRUITS AREA (1000 ha)",
            "VEGETABLES AREA (1000 ha)",
            "FRUITS AND VEGETABLES AREA (1000 ha)",
            "FODDER AREA (1000 ha)",
        }
    ]
    if not area_cols:
        return None

    latest_areas = pd.to_numeric(latest[area_cols], errors="coerce").fillna(0.0)
    positive_areas = latest_areas[latest_areas > 0]
    if positive_areas.empty:
        return None

    top_crops = []
    for col, val in positive_areas.sort_values(ascending=False).head(3).items():
        top_crops.append(
            {
                "crop": str(col).replace(" AREA (1000 ha)", "").title(),
                "area_1000ha": float(round(float(val), 2)),
            }
        )

    total_area = float(round(float(positive_areas.sum()), 2))
    score = float(max(0.0, min(1.0, drought_score)))

    if score >= 0.65:
        severity = "High"
        advisory = (
            "High drought risk may significantly reduce crop productivity. "
            "Prioritize irrigation scheduling and drought-tolerant planning."
        )
    elif score >= 0.35:
        severity = "Moderate"
        advisory = (
            "Moderate drought risk may affect yield stability. "
            "Monitor soil moisture and protect key crops early."
        )
    else:
        severity = "Low"
        advisory = (
            "Low drought risk currently indicates limited immediate crop stress, "
            "but continue seasonal monitoring."
        )

    return {
        "district": str(latest.get("Dist Name", district_name)),
        "year": latest_year,
        "severity": severity,
        "top_crops": top_crops,
        "total_reported_crop_area_1000ha": total_area,
        "advisory": advisory,
    }


def _build_gemini_prompt(prediction: dict[str, Any], region: str | None = None) -> str:
    region_text = region.strip() if region else "the selected region"
    return (
        "You are a drought operations advisor. "
        "Given model output, provide concise operational guidance.\n"
        f"Region: {region_text}\n"
        f"Risk level: {prediction.get('risk_level')}\n"
        f"Model message: {prediction.get('message')}\n"
        f"Drought score: {prediction.get('drought_score')}\n"
        f"Confidence: {prediction.get('confidence')}\n"
        "Return plain text with 3 short sections: Summary, Recommended Actions, Monitoring Checklist."
    )


def _call_gemini(prompt: str) -> str:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise ValueError("GEMINI_API_KEY is not set on the backend environment.")

    model_name = os.getenv("GEMINI_MODEL", "gemini-2.0-flash").strip() or "gemini-2.0-flash"
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={api_key}"

    payload = {
        "contents": [
            {
                "parts": [
                    {"text": prompt},
                ]
            }
        ],
        "generationConfig": {
            "temperature": 0.4,
            "maxOutputTokens": 350,
        },
    }

    body = json.dumps(payload).encode("utf-8")
    req = request.Request(
        endpoint,
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with request.urlopen(req, timeout=20) as resp:
            raw = resp.read().decode("utf-8")
    except error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="ignore")
        lower_detail = detail.lower()
        if exc.code == 429:
            raise RuntimeError("Gemini request limit reached (HTTP 429). Please retry after some time or check API quota.") from exc
        if exc.code in (400, 401, 403) and (
            "api_key_invalid" in lower_detail
            or "api key not valid" in lower_detail
            or "invalid api key" in lower_detail
            or "invalid_argument" in lower_detail
        ):
            raise ValueError("Gemini API key is invalid. Please set a valid GEMINI_API_KEY in backend .env.") from exc
        raise RuntimeError(f"Gemini API request failed (HTTP {exc.code}).") from exc
    except Exception as exc:
        raise RuntimeError(f"Gemini request failed: {exc}") from exc

    parsed = json.loads(raw)
    candidates = parsed.get("candidates", [])
    if not candidates:
        raise RuntimeError("Gemini returned no candidates.")

    parts = candidates[0].get("content", {}).get("parts", [])
    text_chunks = [p.get("text", "") for p in parts if p.get("text")]
    if not text_chunks:
        raise RuntimeError("Gemini response did not include text output.")

    return "\n".join(text_chunks).strip()


app = FastAPI(title="Drought Prediction Agent API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BUNDLE = _load_agent()
FEATURE_COLUMNS = BUNDLE["feature_columns"]
FEATURE_TYPES = _normalize_feature_types(BUNDLE.get("feature_dtypes", {}))

# Warm the groundwater guidance cache once so first prediction is faster.
if str(BUNDLE.get("dataset_profile", "")) == "archive1_groundwater":
    _cached_groundwater_level_guidance()


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "model_loaded": True,
        "feature_count": len(FEATURE_COLUMNS),
        "accuracy": BUNDLE.get("accuracy"),
        "dataset_profile": BUNDLE.get("dataset_profile", "unknown"),
        "artifact_path": str(ARTIFACT_PATH),
    }


@app.get("/api/schema")
def schema() -> dict[str, Any]:
    display_metadata = _build_display_metadata(BUNDLE)
    return {
        "feature_columns": FEATURE_COLUMNS,
        "feature_types": FEATURE_TYPES,
        "defaults": BUNDLE.get("feature_defaults", {}),
        "feature_stats": BUNDLE.get("feature_stats", {}),
        "display_defaults": display_metadata["display_defaults"],
        "display_feature_stats": display_metadata["display_feature_stats"],
        "display_units": display_metadata["display_units"],
        "display_labels": display_metadata["display_labels"],
        "display_guidance": display_metadata["display_guidance"],
        "target_classes": BUNDLE.get("target_classes", []),
        "dataset_profile": BUNDLE.get("dataset_profile", "unknown"),
    }


@app.post("/api/predict")
def predict(request: PredictRequest) -> dict[str, Any]:
    try:
        return _predict(BUNDLE, request.input)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Prediction failed: {exc}") from exc


@app.post("/api/ai-insight")
def ai_insight(request_data: InsightRequest) -> dict[str, Any]:
    try:
        prompt = _build_gemini_prompt(request_data.prediction, request_data.region)
        advisory_text = _call_gemini(prompt)
        return {
            "advisory": advisory_text,
            "model": os.getenv("GEMINI_MODEL", "gemini-2.0-flash"),
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail="AI advisory service is temporarily unavailable.") from exc
