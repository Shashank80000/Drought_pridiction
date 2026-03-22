from __future__ import annotations

from dataclasses import dataclass
from math import acos, exp, log, pi, sin, sqrt, tan
from typing import Iterable, List, Optional


MONTH_NAMES = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
]


@dataclass
class MonthlyRecord:
	year: int
	month_index: int
	precipitation_mm: float
	mean_temp_c: float

	@property
	def label(self) -> str:
		return f"{MONTH_NAMES[self.month_index]}-{self.year}"


@dataclass
class SpeiRow:
	label: str
	precipitation_mm: float
	mean_temp_c: float
	pet_mm: float
	water_balance_mm: float
	scaled_balance_mm: Optional[float]
	cumulative_probability: Optional[float]
	spei: Optional[float]
	severity: str


def _clamp(value: float, low: float, high: float) -> float:
	return min(max(value, low), high)


def _is_leap_year(year: int) -> bool:
	return year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)


def _days_in_month(year: int, month_index: int) -> int:
	days = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
	if month_index == 1 and _is_leap_year(year):
		return 29
	return days[month_index]


def _mid_month_day_of_year(year: int, month_index: int) -> int:
	running = 0
	for idx in range(month_index):
		running += _days_in_month(year, idx)
	return running + (_days_in_month(year, month_index) // 2)


def _mean_day_length_hours(latitude_deg: float, year: int, month_index: int) -> float:
	lat_rad = (latitude_deg * pi) / 180.0
	j = _mid_month_day_of_year(year, month_index)
	delta = 0.409 * sin((2.0 * pi * j) / 365.0 - 1.39)
	cos_omega = _clamp(-tan(lat_rad) * tan(delta), -1.0, 1.0)
	omega = acos(cos_omega)
	return (24.0 / pi) * omega


def _rolling_sum(values: Iterable[float], window: int) -> List[Optional[float]]:
	source = list(values)
	out: List[Optional[float]] = [None] * len(source)
	running = 0.0
	for i, value in enumerate(source):
		running += value
		if i >= window:
			running -= source[i - window]
		if i >= window - 1:
			out[i] = running
	return out


def _inverse_normal_cdf(p: float) -> float:
	value = _clamp(p, 1e-10, 1.0 - 1e-10)

	a1, a2, a3, a4, a5, a6 = (
		-39.6968302866538,
		220.946098424521,
		-275.928510446969,
		138.357751867269,
		-30.6647980661472,
		2.50662827745924,
	)
	b1, b2, b3, b4, b5 = (
		-54.4760987982241,
		161.585836858041,
		-155.698979859887,
		66.8013118877197,
		-13.2806815528857,
	)
	c1, c2, c3, c4, c5, c6 = (
		-0.00778489400243029,
		-0.322396458041136,
		-2.40075827716184,
		-2.54973253934373,
		4.37466414146497,
		2.93816398269878,
	)
	d1, d2, d3, d4 = (
		0.00778469570904146,
		0.32246712907004,
		2.445134137143,
		3.75440866190742,
	)

	plow = 0.02425
	phigh = 1.0 - plow

	if value < plow:
		q = sqrt(-2.0 * log(value))
		return (
			(((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6)
			/ ((((d1 * q + d2) * q + d3) * q + d4) * q + 1.0)
		)

	if value > phigh:
		q = sqrt(-2.0 * log(1.0 - value))
		return -(
			(((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6)
			/ ((((d1 * q + d2) * q + d3) * q + d4) * q + 1.0)
		)

	q = value - 0.5
	r = q * q
	return (
		(((((a1 * r + a2) * r + a3) * r + a4) * r + a5) * r + a6)
		* q
		/ (((((b1 * r + b2) * r + b3) * r + b4) * r + b5) * r + 1.0)
	)


def _classify_spei(spei: Optional[float]) -> str:
	if spei is None:
		return "Insufficient data"
	if spei <= -2.0:
		return "Extreme drought"
	if spei <= -1.5:
		return "Severe drought"
	if spei <= -1.0:
		return "Moderate drought"
	if spei <= -0.5:
		return "Mild drought"
	if spei < 0.5:
		return "Near normal"
	if spei < 1.0:
		return "Mild wet"
	if spei < 1.5:
		return "Moderately wet"
	if spei < 2.0:
		return "Very wet"
	return "Extremely wet"


def calculate_spei(
	records: List[MonthlyRecord],
	latitude_deg: float,
	timescale_months: int,
) -> tuple[List[SpeiRow], dict[str, float]]:
	if len(records) < 12:
		raise ValueError("At least 12 monthly records are required.")
	if timescale_months not in (3, 6, 12):
		raise ValueError("Timescale must be one of: 3, 6, 12.")

	ordered = sorted(records, key=lambda rec: (rec.year, rec.month_index))

	heat_terms = []
	for rec in ordered:
		t = max(rec.mean_temp_c, 0.0)
		heat_terms.append((t / 5.0) ** 1.514 if t > 0 else 0.0)

	rolling_heat = _rolling_sum(heat_terms, 12)

	pet_series = []
	for idx, rec in enumerate(ordered):
		heat_index = rolling_heat[idx]
		if heat_index is None or heat_index <= 0 or rec.mean_temp_c <= 0:
			pet_series.append(0.0)
			continue

		a = (
			6.75e-7 * (heat_index ** 3)
			- 7.71e-5 * (heat_index ** 2)
			+ 1.792e-2 * heat_index
			+ 0.49239
		)
		l_hours = _mean_day_length_hours(latitude_deg, rec.year, rec.month_index)
		n_days = _days_in_month(rec.year, rec.month_index)
		heat_ratio = (10.0 * rec.mean_temp_c) / heat_index
		pet = 16.0 * (l_hours / 12.0) * (n_days / 30.0) * (heat_ratio ** a)
		pet_series.append(pet)

	water_balance = [
		rec.precipitation_mm - pet_series[i] for i, rec in enumerate(ordered)
	]
	scaled_balance = _rolling_sum(water_balance, timescale_months)

	valid_scaled = [v for v in scaled_balance if v is not None]
	if len(valid_scaled) < max(12, timescale_months * 2):
		raise ValueError("Insufficient data to fit log-logistic distribution.")

	mean_scaled = sum(valid_scaled) / len(valid_scaled)
	variance = sum((v - mean_scaled) ** 2 for v in valid_scaled) / max(len(valid_scaled) - 1, 1)
	sigma = sqrt(max(variance, 1e-9))
	gamma = min(valid_scaled) - 0.01 * sigma - 1e-6

	shifted = [max(v - gamma, 1e-8) for v in valid_scaled]
	logs = [log(v) for v in shifted]
	mu = sum(logs) / len(logs)
	log_variance = sum((v - mu) ** 2 for v in logs) / max(len(logs) - 1, 1)
	s = max(sqrt((3.0 * log_variance) / (pi ** 2)), 1e-6)

	alpha = exp(mu)
	beta = max(1.0 / s, 1e-6)

	rows: List[SpeiRow] = []
	for idx, rec in enumerate(ordered):
		wbk = scaled_balance[idx]
		prob: Optional[float] = None
		spei: Optional[float] = None

		if wbk is not None:
			y = max(wbk - gamma, 1e-8)
			prob = 1.0 / (1.0 + (alpha / y) ** beta)
			spei = _inverse_normal_cdf(prob)

		rows.append(
			SpeiRow(
				label=rec.label,
				precipitation_mm=rec.precipitation_mm,
				mean_temp_c=rec.mean_temp_c,
				pet_mm=pet_series[idx],
				water_balance_mm=water_balance[idx],
				scaled_balance_mm=wbk,
				cumulative_probability=prob,
				spei=spei,
				severity=_classify_spei(spei),
			)
		)

	return rows, {"gamma": gamma, "alpha": alpha, "beta": beta}

