import { useMemo, useState } from 'react'

const MONTH_NAMES = [
	'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
	'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]

const SAMPLE_DATA = `Month/Year,Precipitation (mm),Mean Temperature (C)
Jan-2024,12,16
Feb-2024,18,18
Mar-2024,24,22
Apr-2024,10,29
May-2024,6,33
Jun-2024,38,34
Jul-2024,92,31
Aug-2024,75,30
Sep-2024,48,29
Oct-2024,22,27
Nov-2024,14,22
Dec-2024,8,18
Jan-2025,9,17
Feb-2025,11,19
Mar-2025,16,24
Apr-2025,7,31
May-2025,4,35
Jun-2025,24,36
Jul-2025,58,33
Aug-2025,52,32
Sep-2025,33,30
Oct-2025,16,28
Nov-2025,10,23
Dec-2025,7,19`

const BASIN_OPTIONS = [
	{ name: 'Indus Basin', latitude: 31.5, region: 'North (Punjab, J&K, Ladakh)' },
	{ name: 'Ganga Basin', latitude: 25.5, region: 'North/East (UP, Bihar, WB)' },
	{ name: 'Brahmaputra Basin', latitude: 26.2, region: 'Northeast (Assam, Arunachal)' },
	{ name: 'Narmada Basin', latitude: 22.5, region: 'Central (MP, Gujarat)' },
	{ name: 'Godavari Basin', latitude: 18.5, region: 'South-Central (MH, Telangana, AP)' },
	{ name: 'Krishna Basin', latitude: 16.2, region: 'South (MH, Karnataka, AP)' },
	{ name: 'Mahanadi Basin', latitude: 20.8, region: 'East (Chhattisgarh, Odisha)' },
	{ name: 'Cauvery Basin', latitude: 11.5, region: 'South (Karnataka, Tamil Nadu)' },
	{ name: 'Tapi Basin', latitude: 21.2, region: 'West (MP, MH, Gujarat)' },
	{ name: 'Luni Basin', latitude: 25.8, region: 'West (Rajasthan)' },
]

const parseMonthYear = (value) => {
	const text = String(value || '').trim()
	if (!text) {
		return null
	}

	const parts = text.replaceAll('/', '-').split('-').map((part) => part.trim()).filter(Boolean)
	if (parts.length !== 2) {
		return null
	}

	const monthPart = parts[0]
	const yearPart = Number(parts[1])
	if (!Number.isInteger(yearPart)) {
		return null
	}

	const monthNumber = Number(monthPart)
	if (Number.isInteger(monthNumber) && monthNumber >= 1 && monthNumber <= 12) {
		return { monthIndex: monthNumber - 1, year: yearPart, label: `${MONTH_NAMES[monthNumber - 1]}-${yearPart}` }
	}

	const monthByName = MONTH_NAMES.findIndex((name) => name.toLowerCase() === monthPart.slice(0, 3).toLowerCase())
	if (monthByName >= 0) {
		return { monthIndex: monthByName, year: yearPart, label: `${MONTH_NAMES[monthByName]}-${yearPart}` }
	}

	return null
}

const degreesToRadians = (degrees) => (degrees * Math.PI) / 180

const clamp = (value, min, max) => Math.min(Math.max(value, min), max)

const daysInMonth = (year, monthIndex) => {
	const days = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
	const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
	if (monthIndex === 1 && leap) {
		return 29
	}
	return days[monthIndex]
}

const dayOfYearMiddle = (year, monthIndex) => {
	let day = 0
	for (let i = 0; i < monthIndex; i += 1) {
		day += daysInMonth(year, i)
	}
	return day + Math.floor(daysInMonth(year, monthIndex) / 2)
}

const meanDayLengthHours = (latitudeDeg, year, monthIndex) => {
	const latRad = degreesToRadians(latitudeDeg)
	const j = dayOfYearMiddle(year, monthIndex)
	const delta = 0.409 * Math.sin((2 * Math.PI * j) / 365 - 1.39)
	const cosOmega = clamp(-Math.tan(latRad) * Math.tan(delta), -1, 1)
	const omega = Math.acos(cosOmega)
	return (24 / Math.PI) * omega
}

const inverseNormalCDF = (p) => {
	const value = clamp(p, 1e-10, 1 - 1e-10)

	const a1 = -39.6968302866538
	const a2 = 220.946098424521
	const a3 = -275.928510446969
	const a4 = 138.357751867269
	const a5 = -30.6647980661472
	const a6 = 2.50662827745924

	const b1 = -54.4760987982241
	const b2 = 161.585836858041
	const b3 = -155.698979859887
	const b4 = 66.8013118877197
	const b5 = -13.2806815528857

	const c1 = -0.00778489400243029
	const c2 = -0.322396458041136
	const c3 = -2.40075827716184
	const c4 = -2.54973253934373
	const c5 = 4.37466414146497
	const c6 = 2.93816398269878

	const d1 = 0.00778469570904146
	const d2 = 0.32246712907004
	const d3 = 2.445134137143
	const d4 = 3.75440866190742

	const plow = 0.02425
	const phigh = 1 - plow

	if (value < plow) {
		const q = Math.sqrt(-2 * Math.log(value))
		return (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
			((((d1 * q + d2) * q + d3) * q + d4) * q + 1)
	}

	if (value > phigh) {
		const q = Math.sqrt(-2 * Math.log(1 - value))
		return -(((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
			((((d1 * q + d2) * q + d3) * q + d4) * q + 1)
	}

	const q = value - 0.5
	const r = q * q
	return (((((a1 * r + a2) * r + a3) * r + a4) * r + a5) * r + a6) * q /
		(((((b1 * r + b2) * r + b3) * r + b4) * r + b5) * r + 1)
}

const rollingSum = (values, windowSize) => {
	const output = new Array(values.length).fill(null)
	let running = 0
	for (let i = 0; i < values.length; i += 1) {
		running += values[i]
		if (i >= windowSize) {
			running -= values[i - windowSize]
		}
		if (i >= windowSize - 1) {
			output[i] = running
		}
	}
	return output
}

const classifySPEI = (value) => {
	if (!Number.isFinite(value)) {
		return 'Insufficient data'
	}
	if (value <= -2.0) {
		return 'Extreme drought'
	}
	if (value <= -1.5) {
		return 'Severe drought'
	}
	if (value <= -1.0) {
		return 'Moderate drought'
	}
	if (value <= -0.5) {
		return 'Mild drought'
	}
	if (value < 0.5) {
		return 'Near normal'
	}
	if (value < 1.0) {
		return 'Mild wet'
	}
	if (value < 1.5) {
		return 'Moderately wet'
	}
	if (value < 2.0) {
		return 'Very wet'
	}
	return 'Extremely wet'
}

const parseCsvRows = (text) => {
	const lines = String(text || '')
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean)

	if (lines.length < 2) {
		return { rows: [], error: 'Please provide header + at least one data row.' }
	}

	const rows = []
	for (let i = 1; i < lines.length; i += 1) {
		const cols = lines[i].split(',').map((part) => part.trim())
		if (cols.length < 3) {
			return { rows: [], error: `Row ${i + 1}: expected 3 columns.` }
		}

		const period = parseMonthYear(cols[0])
		const precip = Number(cols[1])
		const temp = Number(cols[2])

		if (!period) {
			return { rows: [], error: `Row ${i + 1}: invalid Month/Year (${cols[0]}). Use Jan-2025 or 1-2025 format.` }
		}
		if (!Number.isFinite(precip) || precip < 0) {
			return { rows: [], error: `Row ${i + 1}: precipitation must be a non-negative number.` }
		}
		if (!Number.isFinite(temp)) {
			return { rows: [], error: `Row ${i + 1}: mean temperature must be numeric.` }
		}

		rows.push({
			...period,
			precipitation: precip,
			temperature: temp,
		})
	}

	rows.sort((a, b) => {
		if (a.year !== b.year) {
			return a.year - b.year
		}
		return a.monthIndex - b.monthIndex
	})

	return { rows, error: '' }
}

const computeSpei = ({ rows, latitude, timescale }) => {
	if (rows.length < 12) {
		return { error: 'At least 12 monthly rows are required for Thornthwaite PET and SPEI.' }
	}

	// Calculate annual heat index for entire dataset
	const monthlyHeatTerm = rows.map((row) => {
		const t = Math.max(row.temperature, 0)
		return t > 0 ? (t / 5) ** 1.514 : 0
	})
	const annualHeatIndex = monthlyHeatTerm.reduce((sum, val) => sum + val, 0)
	const heatExponent = 6.75e-7 * (annualHeatIndex ** 3) - 7.71e-5 * (annualHeatIndex ** 2) + 1.792e-2 * annualHeatIndex + 0.49239

	const petSeries = rows.map((row, index) => {
		const temp = row.temperature
		if (temp <= 0) {
			return 0
		}

		// Day length correction factor based on latitude and month
		const dayLength = meanDayLengthHours(latitude, row.year, row.monthIndex)
		const daysInMonthVal = daysInMonth(row.year, row.monthIndex)
		
		// Thornthwaite formula: PET = 16 * (L/12) * (N/30) * (10*T/I)^a
		const heatRatio = (10 * temp) / annualHeatIndex
		const pet = 16 * (dayLength / 12) * (daysInMonthVal / 30) * (heatRatio ** heatExponent)
		
		return Math.max(pet, 0)
	})

	const waterBalance = rows.map((row, index) => row.precipitation - petSeries[index])
	const scaledBalance = rollingSum(waterBalance, timescale)

	const validScaled = scaledBalance.filter((value) => Number.isFinite(value))
	if (validScaled.length < Math.max(12, timescale * 2)) {
		return { error: `Need more data for ${timescale}-month SPEI. Add additional monthly rows.` }
	}

	const minValue = Math.min(...validScaled)
	const mean = validScaled.reduce((sum, value) => sum + value, 0) / validScaled.length
	const variance = validScaled.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(validScaled.length - 1, 1)
	const sigma = Math.sqrt(Math.max(variance, 1e-9))
	const gamma = minValue - 0.01 * sigma - 1e-6

	const shifted = validScaled.map((value) => Math.max(value - gamma, 1e-8))
	const logs = shifted.map((value) => Math.log(value))
	const mu = logs.reduce((sum, value) => sum + value, 0) / logs.length
	const logVariance = logs.reduce((sum, value) => sum + (value - mu) ** 2, 0) / Math.max(logs.length - 1, 1)
	const s = Math.max(Math.sqrt((3 * logVariance) / (Math.PI ** 2)), 1e-6)
	const alpha = Math.exp(mu)
	const beta = Math.max(1 / s, 1e-6)

	const resultRows = rows.map((row, index) => {
		const wb = waterBalance[index]
		const wbk = scaledBalance[index]

		if (!Number.isFinite(wbk)) {
			return {
				label: row.label,
				precipitation: row.precipitation,
				temperature: row.temperature,
				pet: petSeries[index],
				waterBalance: wb,
				scaledBalance: null,
				probability: null,
				spei: null,
				severity: 'Insufficient data',
			}
		}

		const y = Math.max(wbk - gamma, 1e-8)
		const p = 1 / (1 + (alpha / y) ** beta)
		const spei = inverseNormalCDF(p)

		return {
			label: row.label,
			precipitation: row.precipitation,
			temperature: row.temperature,
			pet: petSeries[index],
			waterBalance: wb,
			scaledBalance: wbk,
			probability: p,
			spei,
			severity: classifySPEI(spei),
		}
	})

	const latest = [...resultRows].reverse().find((row) => Number.isFinite(row.spei) && Number.isFinite(row.probability))

	return {
		error: '',
		rows: resultRows,
		params: {
			gamma,
			alpha,
			beta,
		},
		latest,
	}
}

function Calculator() {
	const [basin, setBasin] = useState('Indus Basin')
	const [latitude, setLatitude] = useState(31.5)
	const [timescale, setTimescale] = useState(3)
	const [csvText, setCsvText] = useState(SAMPLE_DATA)
	const [trigger, setTrigger] = useState(0)

	const selectedBasin = useMemo(
		() => BASIN_OPTIONS.find((option) => option.name === basin) || null,
		[basin],
	)

	const output = useMemo(() => {
		if (trigger === 0) {
			return { error: '', rows: [], latest: null, params: null }
		}

		const parsed = parseCsvRows(csvText)
		if (parsed.error) {
			return { error: parsed.error, rows: [], latest: null, params: null }
		}

		return computeSpei({
			rows: parsed.rows,
			latitude: Number(latitude),
			timescale: Number(timescale),
		})
	}, [csvText, latitude, timescale, trigger])

	const onCalculate = () => {
		setTrigger((value) => value + 1)
	}

	const onBasinChange = (event) => {
		const selected = BASIN_OPTIONS.find((option) => option.name === event.target.value)
		if (!selected) {
			return
		}

		setBasin(selected.name)
		setLatitude(selected.latitude)
	}

	const latest = output.latest

	// Compute statistics for insights
	const stats = useMemo(() => {
		if (!output.rows || output.rows.length === 0) {
			return null
		}

		const validRows = output.rows.filter((row) => Number.isFinite(row.spei))
		if (validRows.length === 0) {
			return null
		}

		const speiValues = validRows.map((row) => row.spei)
		const petValues = output.rows.map((row) => row.pet)
		const precipValues = output.rows.map((row) => row.precipitation)
		const waterBalance = output.rows.map((row) => row.waterBalance)

		const worstMonth = validRows.reduce((prev, curr) => (curr.spei < prev.spei ? curr : prev))
		const bestMonth = validRows.reduce((prev, curr) => (curr.spei > prev.spei ? curr : prev))
		const avgSpei = speiValues.reduce((a, b) => a + b, 0) / speiValues.length
		const droughtMonths = validRows.filter((row) => row.spei < -1).length
		const wetMonths = validRows.filter((row) => row.spei > 1).length
		const totalPrecip = precipValues.reduce((a, b) => a + b, 0)
		const totalPet = petValues.reduce((a, b) => a + b, 0)

		return {
			worstMonth,
			bestMonth,
			avgSpei,
			droughtMonths,
			wetMonths,
			totalPrecip,
			totalPet,
			rainDeficit: totalPet - totalPrecip,
		}
	}, [output.rows])

	return (
		<section className="panel about-panel">
			<h2>SPEI Hydrology Calculator</h2>
			<p>
				Configure basin, latitude, and timescale. Then paste monthly precipitation and mean temperature data to compute
				water balance, log-logistic cumulative probability, SPEI, and drought severity.
			</p>

			<div className="prediction-form">
				<div className="fields-grid">
					<div className="field-row">
						<label htmlFor="basin">Basin Name</label>
						<select id="basin" value={basin} onChange={onBasinChange}>
							{BASIN_OPTIONS.map((option) => (
								<option key={option.name} value={option.name}>{option.name}</option>
							))}
						</select>
					</div>
					<div className="field-row">
						<label htmlFor="latitude">Latitude (deg)</label>
						<input
							id="latitude"
							type="number"
							step="0.1"
							value={latitude}
							onChange={(event) => setLatitude(event.target.value)}
						/>
					</div>
					<div className="field-row">
						<label htmlFor="timescale">Timescale (months)</label>
						<select id="timescale" value={timescale} onChange={(event) => setTimescale(Number(event.target.value))}>
							<option value={3}>3 months</option>
							<option value={6}>6 months</option>
							<option value={12}>12 months</option>
						</select>
					</div>
					<div className="field-row">
						<label htmlFor="region">Region</label>
						<input
							id="region"
							type="text"
							value={selectedBasin?.region || ''}
							readOnly
						/>
					</div>
				</div>

				<div className="field-row">
					<label htmlFor="csvInput">Monthly Data (Month/Year, Precipitation (mm), Mean Temperature (C))</label>
					<textarea
						id="csvInput"
						className="spei-input"
						value={csvText}
						onChange={(event) => setCsvText(event.target.value)}
						rows={14}
					/>
				</div>

				<button className="btn btn-primary form-submit" type="button" onClick={onCalculate}>
					Calculate SPEI for {basin || 'Selected Basin'}
				</button>
			</div>

			{output.error && <p className="status-line error-line">{output.error}</p>}

			{!output.error && output.rows?.length > 0 && (
				<>
					<div className="result-card">
						<h4>{basin || 'Selected Basin'} SPEI Analysis</h4>
						<p>
							PET Method: Thornthwaite | Timescale: {timescale}-month | Latitude: {latitude}°
						</p>
						{stats && (
							<div className="stats-section">
								<div className="stat-item">
									<strong>Average SPEI:</strong> {stats.avgSpei.toFixed(3)} 
									<span className="stat-hint">
										{stats.avgSpei > 0 ? '(Wet tendency)' : '(Dry tendency)'}
									</span>
								</div>
								<div className="stat-item">
									<strong>Drought Months:</strong> {stats.droughtMonths} out of {output.rows.filter(r => Number.isFinite(r.spei)).length}
								</div>
								<div className="stat-item">
									<strong>Worst Month:</strong> {stats.worstMonth.label} (SPEI: {stats.worstMonth.spei.toFixed(3)}) - {stats.worstMonth.severity}
								</div>
								<div className="stat-item">
									<strong>Best Month:</strong> {stats.bestMonth.label} (SPEI: {stats.bestMonth.spei.toFixed(3)}) - {stats.bestMonth.severity}
								</div>
								<div className="stat-item">
									<strong>Total Rainfall:</strong> {stats.totalPrecip.toFixed(1)} mm | <strong>Total PET:</strong> {stats.totalPet.toFixed(1)} mm
								</div>
								<div className="stat-item">
									<strong>Rain Deficit:</strong> {stats.rainDeficit.toFixed(1)} mm
									<span className="stat-hint">
										{stats.rainDeficit > 0 ? '(More water lost than received - WATER STRESS)' : '(Water surplus)'}
									</span>
								</div>
							</div>
						)}
					</div>

					<div className="table-wrap">
						<table>
							<thead>
								<tr>
									<th>Month</th>
									<th>P (mm)</th>
									<th>Tmean (C)</th>
									<th>PET (mm)</th>
									<th>Water Balance (P - PET)</th>
									<th>{timescale}-month Balance</th>
									<th>Cumulative p</th>
									<th>SPEI</th>
									<th>Drought Severity</th>
								</tr>
							</thead>
							<tbody>
								{output.rows.map((row) => (
									<tr key={row.label}>
										<td>{row.label}</td>
										<td>{row.precipitation.toFixed(2)}</td>
										<td>{row.temperature.toFixed(2)}</td>
										<td>{row.pet.toFixed(2)}</td>
										<td>{row.waterBalance.toFixed(2)}</td>
										<td>{Number.isFinite(row.scaledBalance) ? row.scaledBalance.toFixed(2) : '-'}</td>
										<td>{Number.isFinite(row.probability) ? row.probability.toFixed(4) : '-'}</td>
										<td>{Number.isFinite(row.spei) ? row.spei.toFixed(3) : '-'}</td>
										<td>{row.severity}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>

					{latest && (
						<section className="panel math-panel">
							<h3>Most Recent Month: Detailed Analysis</h3>
							<p><strong>Month:</strong> {latest.label}</p>
							<p>
								<strong>Step 1 - Water Balance:</strong> D = Precipitation - PET = {latest.precipitation.toFixed(2)} - {latest.pet.toFixed(2)} = <strong>{latest.waterBalance.toFixed(2)} mm</strong>
								{latest.waterBalance < 0 && <span style={{ color: '#ff9999' }}> (Negative = Water deficit)</span>}
								{latest.waterBalance > 0 && <span style={{ color: '#99ff99' }}> (Positive = Water surplus)</span>}
							</p>
							<p>
								<strong>Step 2 - Time-Aggregated Balance:</strong> Dk = {timescale}-month sum = <strong>{latest.scaledBalance.toFixed(2)} mm</strong>
							</p>
							<p>
								<strong>Step 3 - Probability Calculation:</strong> Using log-logistic distribution
								<br />p = 1 / (1 + (α / (Dk - γ))^β)
								<br />p = 1 / (1 + ({output.params.alpha.toFixed(4)} / ({latest.scaledBalance.toFixed(2)} - {output.params.gamma.toFixed(4)}))^{output.params.beta.toFixed(4)})
								<br />p = <strong>{latest.probability.toFixed(4)}</strong>
							</p>
							<p>
								<strong>Step 4 - SPEI Value:</strong> SPEI = Φ⁻¹(p) = Φ⁻¹({latest.probability.toFixed(4)}) = <strong>{latest.spei.toFixed(3)}</strong>
							</p>
							<p className="severity-box">
								<strong>Drought Classification:</strong> <strong style={{ fontSize: '1.1em', color: latest.spei < -1.5 ? '#ff6b6b' : latest.spei < -0.5 ? '#ffb366' : '#66bb6a' }}>{latest.severity}</strong>
							</p>
						</section>
					)}

					{stats && (
						<section className="panel interpretation-panel">
							<h3>Interpretation Guide</h3>
							<div className="guide-item">
								<strong>PET (Potential Evapotranspiration):</strong> Maximum water that could evaporate/transpire if water is available
							</div>
							<div className="guide-item">
								<strong>Water Balance = P - PET:</strong> Positive means water surplus, negative means water deficit
							</div>
							<div className="guide-item">
								<strong>SPEI Values:</strong>
								<ul style={{ marginTop: '0.5rem' }}>
									<li>SPEI &gt; 2.0 = Extremely wet</li>
									<li>1.0 to 2.0 = Very/Moderately wet</li>
									<li>-0.5 to 0.5 = Near normal</li>
									<li>-1.0 to -0.5 = Mild drought</li>
									<li>-1.5 to -1.0 = Moderate drought</li>
									<li>-2.0 to -1.5 = Severe drought</li>
									<li>SPEI &lt; -2.0 = Extreme drought</li>
								</ul>
							</div>
							<div className="guide-item">
								<strong>Rain Deficit ({stats.rainDeficit.toFixed(1)} mm):</strong> 
								{stats.rainDeficit > 0 
									? ' The region received less precipitation than water demand (PET), indicating drought vulnerability.' 
									: ' The region has sufficient precipitation relative to water demand.'}
							</div>
						</section>
					)}
				</>
			)}
		</section>
	)
}

export default Calculator
