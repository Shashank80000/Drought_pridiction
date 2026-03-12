import { useEffect, useState } from 'react'

const regionRows = [
	{ name: 'Rajasthan North', rainfall: '112 mm', temp: '39 C', moisture: '22%', risk: 'Critical' },
	{ name: 'Bundelkhand Belt', rainfall: '148 mm', temp: '37 C', moisture: '28%', risk: 'High' },
	{ name: 'Marathwada Central', rainfall: '161 mm', temp: '35 C', moisture: '34%', risk: 'Moderate' },
	{ name: 'Vidarbha East', rainfall: '184 mm', temp: '33 C', moisture: '39%', risk: 'Watch' },
]

const questionTextMap = {
	RH2M: 'Is the air dry or humid today?',
	QV2M: 'Is the air dry or humid today?',
	T2M_MAX: 'How hot is it in the daytime?',
	T2M_MIN: 'How cool is it at night?',
	WS2M: 'How windy is it?',
	WS10M: 'How windy is it?',
	T2M: 'How warm is it now?',
	ALLSKY_SFC_SW_DWN: 'How strong was sunlight recently?',
	PRECTOTCORR: 'How much rain did your area get recently?',
	PRECTOT: 'How much rain did your area get recently?',
	mean: 'How low is groundwater now?',
	month: 'Which month is this?',
	ADM2_NAME: 'Which district are you in?',
	region: 'Which region are you in?',
	source: 'Pick data type:',
	spei: 'Is the drought index low or high?',
}

const questionPlanByProfile = {
	archive1_groundwater: ['mean', 'month', 'ADM2_NAME'],
	us_drought: ['PRECTOT', 'T2M_MAX', 'QV2M', 'WS10M'],
	stage4: ['PRECTOTCORR', 'T2M_MAX', 'RH2M', 'spei'],
}

const defaultQuestionPlan = ['PRECTOTCORR', 'T2M_MAX', 'RH2M', 'WS2M']

const monthOptions = [
	'January', 'February', 'March', 'April', 'May', 'June',
	'July', 'August', 'September', 'October', 'November', 'December',
]

const sourceOptions = ['GRACE', 'GLDAS_Recent', 'GLDAS']

const regionOptions = [
	'Marathwada',
	'Bundelkhand',
	'Vidarbha',
	'Rajasthan North',
	'Tamil Nadu Delta',
	'Rayalaseema',
	'Telangana Plateau',
	'Karnataka Interior',
	'Gujarat Saurashtra',
	'Madhya Pradesh Central',
]

const districtOptions = [
	'Aurangabad', 'Beed', 'Hingoli', 'Jalna', 'Latur', 'Nanded', 'Osmanabad', 'Parbhani',
	'Banda', 'Chitrakoot', 'Hamirpur', 'Jalaun', 'Jhansi', 'Lalitpur', 'Mahoba',
	'Chhatarpur', 'Damoh', 'Datia', 'Panna', 'Sagar', 'Tikamgarh',
	'Cuddalore', 'Nagapattinam', 'Ramanathapuram', 'Thanjavur', 'Tiruvarur', 'Pudukkottai',
	'Ajmer', 'Bikaner', 'Jodhpur', 'Barmer', 'Jaisalmer',
	'Nagpur', 'Wardha', 'Amravati', 'Yavatmal', 'Chandrapur',
	'Anantapur', 'Kurnool', 'Kadapa', 'Chittoor',
	'Mahbubnagar', 'Nalgonda', 'Karimnagar',
	'Belagavi', 'Ballari', 'Koppal', 'Raichur', 'Vijayapura',
	'Rajkot', 'Jamnagar', 'Surendranagar', 'Bhavnagar',
	'Bhopal', 'Indore', 'Ujjain', 'Sehore', 'Dewas',
]

const districtToRegionMap = {
	aurangabad: 'Marathwada',
	beed: 'Marathwada',
	hingoli: 'Marathwada',
	jalna: 'Marathwada',
	latur: 'Marathwada',
	nanded: 'Marathwada',
	osmanabad: 'Marathwada',
	parbhani: 'Marathwada',
	banda: 'Bundelkhand',
	chitrakoot: 'Bundelkhand',
	hamirpur: 'Bundelkhand',
	jalaun: 'Bundelkhand',
	jhansi: 'Bundelkhand',
	lalitpur: 'Bundelkhand',
	mahoba: 'Bundelkhand',
	chhatarpur: 'Bundelkhand',
	damoh: 'Bundelkhand',
	datia: 'Bundelkhand',
	panna: 'Bundelkhand',
	sagar: 'Bundelkhand',
	tikamgarh: 'Bundelkhand',
	cuddalore: 'Tamil Nadu',
	nagapattinam: 'Tamil Nadu',
	ramanathapuram: 'Tamil Nadu',
	thanjavur: 'Tamil Nadu',
	tiruvarur: 'Tamil Nadu',
	pudukkottai: 'Tamil Nadu',
}

const fallbackSchema = {
	feature_columns: ['mean', 'month', 'source', 'ADM2_NAME', 'region'],
	feature_types: {
		mean: 'number',
		month: 'number',
		source: 'string',
		ADM2_NAME: 'string',
		region: 'string',
	},
	defaults: {
		mean: 213.23,
		month: 7,
		source: 'GLDAS_Recent',
		ADM2_NAME: 'Aurangabad',
		region: 'Marathwada',
	},
	display_defaults: {
		mean: 0,
		month: 7,
		source: 'GLDAS_Recent',
		ADM2_NAME: 'Aurangabad',
		region: 'Marathwada',
	},
	feature_stats: {
		mean: { kind: 'number', min: -31.36, max: 455.88, median: 213.23 },
	},
	display_feature_stats: {
		mean: { kind: 'number', min: 0, max: 100, median: 2.43 },
	},
	display_units: { mean: 'meter' },
	display_labels: { mean: 'Current groundwater depth at place' },
	display_guidance: {
		mean: {
			low_m: 1.68,
			median_m: 2.41,
			high_m: 3.06,
			healthy_max_m: 1.68,
			normal_value_m: 2.41,
			drought_min_m: 3.06,
			summary: 'Low: <= 1.68 m | Median: 2.41 m | High: >= 3.06 m',
			risk_note: 'Higher depth means higher drought risk.',
		},
	},
	dataset_profile: 'archive1_groundwater',
}

const PREDICTION_TIMEOUT_MS = 12000

const creatorName = 'Shashank Pandey'

const featureUnitMap = {
	PRECTOTCORR: 'mm',
	PRECTOT: 'mm',
	T2M_MAX: 'C',
	T2M_MIN: 'C',
	T2M: 'C',
	RH2M: '%',
	QV2M: '%',
	WS2M: 'm/s',
	WS10M: 'm/s',
	spei: 'index',
}

const getFeatureUnit = (feature, sourceValue) => {
	if (feature === 'mean') {
		return 'meter'
	}

	return featureUnitMap[feature] || ''
}

const formatFieldLabel = (name) => name.replaceAll('_', ' ').replace(/\s+/g, ' ').trim()

const formatDefaultValue = (value, type) => {
	if (value === undefined || value === null) {
		return ''
	}

	if (type === 'number') {
		const num = Number(value)
		if (Number.isFinite(num)) {
			return Number(num.toFixed(4)).toString()
		}
	}

	return String(value)
}

const formatProbabilityPercent = (value) => `${(Number(value) * 100).toFixed(1)}%`

const clampNumber = (value, min, max) => {
	if (!Number.isFinite(value)) {
		return min
	}
	return Math.min(Math.max(value, min), max)
}

const getPlaceLabel = (prediction) => {
	if (!prediction?.input) {
		return 'Selected Place'
	}
	return prediction.input.ADM2_NAME || prediction.input.region || 'Selected Place'
}

const buildRiskBars = (prediction) => {
	const probs = prediction?.class_probabilities
	if (!probs || typeof probs !== 'object' || Object.keys(probs).length === 0) {
		const score = Number(prediction?.drought_score)
		if (Number.isFinite(score)) {
			const safeScore = Math.max(0, Math.min(1, score))
			return [
				{ label: '0', probability: Number((1 - safeScore).toFixed(4)) },
				{ label: '1', probability: Number(safeScore.toFixed(4)) },
			]
		}
		return []
	}

	return Object.entries(probs)
		.map(([label, value]) => ({ label, probability: Number(value) }))
		.filter((entry) => Number.isFinite(entry.probability) && entry.probability >= 0)
		.sort((a, b) => {
			const aNum = Number(a.label)
			const bNum = Number(b.label)
			if (Number.isFinite(aNum) && Number.isFinite(bNum)) {
				return aNum - bNum
			}
			return String(a.label).localeCompare(String(b.label))
		})
}

function Home() {
	const [schema, setSchema] = useState(null)
	const [formValues, setFormValues] = useState(() => {
		const initial = {}
		fallbackSchema.feature_columns.forEach((name) => {
			initial[name] = ''
		})
		return initial
	})
	const [questionIndex, setQuestionIndex] = useState(0)
	const [result, setResult] = useState(null)
	const [error, setError] = useState('')
	const [loadingSchema, setLoadingSchema] = useState(true)
	const [predicting, setPredicting] = useState(false)
	const [advisory, setAdvisory] = useState('')
	const [advising, setAdvising] = useState(false)

	useEffect(() => {
		const loadSchema = async () => {
			setLoadingSchema(true)
			setError('')
			const controller = new AbortController()
			const timeoutId = window.setTimeout(() => controller.abort(), 4000)
			try {
				const res = await fetch('/api/schema', { signal: controller.signal })
				if (!res.ok) {
					throw new Error('Failed to load model schema from backend.')
				}

				const payload = await res.json()
				setSchema(payload)

				// Initialize form with EMPTY values for all fields
				// (don't use backend defaults - we want to force user selection)
				const initial = {}
				payload.feature_columns.forEach((name) => {
					initial[name] = ''
				})
				console.log(`✅ Schema loaded. Initialized formValues with empty strings.`)
				console.log(`   feature_columns: ${JSON.stringify(payload.feature_columns)}`)
				console.log(`   dataset_profile: ${payload.dataset_profile}`)
				setFormValues(initial)
				setQuestionIndex(0)
			} catch (loadErr) {
				if (loadErr.name === 'AbortError') {
					setError('Backend schema timed out. Showing fallback input form.')
				} else {
					setError(loadErr.message || 'Unable to connect to AI backend. Showing fallback input form.')
				}
			} finally {
				window.clearTimeout(timeoutId)
				setLoadingSchema(false)
			}
		}
		loadSchema()
	}, [])

	const handleFieldChange = (name, value) => {
		console.log(`🔄 Field changed: ${name} = ${value}`)
		setFormValues((prev) => {
			const next = { ...prev, [name]: value }

			// Avoid asking a separate region question when district already implies region.
			if (name === 'ADM2_NAME' && 'region' in next) {
				const inferredRegion = districtToRegionMap[String(value).trim().toLowerCase()]
				if (inferredRegion) {
					next.region = inferredRegion
				}
			}

			console.log(`✅ Updated formValues:`, next)
			return next
		})
	}

	const activeSchema = schema || fallbackSchema
	const featureColumns = activeSchema.feature_columns ?? []
	const datasetProfile = activeSchema.dataset_profile || 'unknown'
	const plan = questionPlanByProfile[datasetProfile] || defaultQuestionPlan

	// ALWAYS ask for key features from the plan, even if they have defaults
	// This ensures user selections override backend defaults
	const alwaysAskColumns = [
		...plan.filter((feature, index, all) => all.indexOf(feature) === index)
			.filter((feature) => featureColumns.includes(feature)),
		'source',  // Always ask for data source
	]
		.filter((feature, index, all) => all.indexOf(feature) === index) // deduplicate
		.slice(0, 4)

	const requiredAskColumns = featureColumns
		.filter((feature) => {
			const defaultValue = activeSchema.defaults?.[feature]
			if (defaultValue === undefined || defaultValue === null) {
				return true
			}
			if (typeof defaultValue === 'string' && defaultValue.trim() === '') {
				return true
			}
			return false
		})
		.filter((feature, index, all) => all.indexOf(feature) === index)

	// Use alwaysAskColumns first (from plan), then add any other required columns
	const askColumns = [
		...alwaysAskColumns.filter(f => !requiredAskColumns.includes(f)),
		...requiredAskColumns
	].slice(0, 4)
	
	console.log(`📋 Question Plan: 
    - datasetProfile=${datasetProfile}
    - plan=${JSON.stringify(plan)}
    - alwaysAskColumns=${JSON.stringify(alwaysAskColumns)} 
    - requiredAskColumns=${JSON.stringify(requiredAskColumns)}
    - FINAL askColumns=${JSON.stringify(askColumns)}`)
	
	const currentFeature = askColumns[questionIndex]
	const currentFeatureStats = currentFeature ? activeSchema.feature_stats?.[currentFeature] : null

	const currentQuestion = currentFeature
		? `Question ${questionIndex + 1}/${askColumns.length}: ${questionTextMap[currentFeature] || `Enter ${formatFieldLabel(currentFeature)}.`}`
		: ''

	const currentHint = (() => {
		if (!currentFeature || !currentFeatureStats) {
			return ''
		}
		if (currentFeatureStats.kind === 'number') {
			const unitText = getFeatureUnit(currentFeature, formValues.source)
			const unit = unitText ? ` ${unitText}` : ''
			return `Typical range: ${currentFeatureStats.min.toFixed(2)} to ${currentFeatureStats.max.toFixed(2)}${unit} | Median: ${currentFeatureStats.median.toFixed(2)}${unit}`
		}
		return `Example value: ${currentFeatureStats.example || 'N/A'}`
	})()

	const canTypeOwnValue = activeSchema.feature_types?.[currentFeature] === 'number'
		&& currentFeature !== 'month'

	const goNextQuestion = () => {
		setQuestionIndex((prev) => Math.min(prev + 1, Math.max(askColumns.length - 1, 0)))
	}

	const goPrevQuestion = () => {
		setQuestionIndex((prev) => Math.max(prev - 1, 0))
	}

	const selectNumericLevel = (level) => {
		if (!currentFeature || !currentFeatureStats || currentFeatureStats.kind !== 'number') {
			console.warn(`selectNumericLevel failed: feature=${currentFeature}, stats=${!!currentFeatureStats}`)
			return
		}

		const min = Number(currentFeatureStats.min)
		const max = Number(currentFeatureStats.max)
		const mid = Number(currentFeatureStats.median)
		let value = mid
		if (level === 'low') {
			value = min
		} else if (level === 'high') {
			value = max
		}

		const finalValue = Number(value.toFixed(4)).toString()
		console.log(`🎯 selectNumericLevel: ${level} for ${currentFeature} = ${finalValue} (min=${min}, mid=${mid}, max=${max})`)
		handleFieldChange(currentFeature, finalValue)
		goNextQuestion()
	}

	const runPrediction = async () => {
		const schemaToUse = schema || fallbackSchema

		setPredicting(true)
		setError('')
		setAdvisory('')

		// Build complete payload: user answers override defaults, then backend gets all expected fields.
		const typedInput = {}
		
		console.log(`🔵 Building prediction input from ${askColumns.length} asked columns...`)
		console.log(`   Asked columns: ${JSON.stringify(askColumns)}`)
		console.log(`   Current formValues: ${JSON.stringify(formValues)}`)

		schemaToUse.feature_columns.forEach((name) => {
			const userValue = formValues[name]
			const fallbackValue = name === 'mean'
				? (schemaToUse.display_defaults?.[name] ?? schemaToUse.defaults?.[name])
				: schemaToUse.defaults?.[name]
			const rawValue = (userValue !== '' && userValue !== undefined && userValue !== null)
				? userValue
				: fallbackValue

			if (schemaToUse.feature_types?.[name] === 'number') {
				const num = Number(rawValue)
				typedInput[name] = Number.isFinite(num) ? num : null
			} else {
				typedInput[name] = rawValue === undefined || rawValue === null ? null : String(rawValue)
			}
		})
		
		// Auto-infer region from district (ALWAYS add region if we have district)
		if ('ADM2_NAME' in typedInput && typedInput.ADM2_NAME) {
			const inferredRegion = districtToRegionMap[String(typedInput.ADM2_NAME).trim().toLowerCase()]
			if (inferredRegion) {
				typedInput.region = inferredRegion
				console.log(`   🗺️ Auto-inferred region from ${typedInput.ADM2_NAME}: ${inferredRegion}`)
			}
		} else {
			console.warn(`   ⚠️ No ADM2_NAME provided - region cannot be inferred`)
		}

		console.log(`\n📤 === FINAL INPUT TO BACKEND ===`)
		console.log(JSON.stringify({ input: typedInput }, null, 2))
		console.log(`==============================\n`)

		const controller = new AbortController()
		const timeoutId = window.setTimeout(() => controller.abort(), PREDICTION_TIMEOUT_MS)

		try {
			const res = await fetch('/api/predict', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				signal: controller.signal,
				body: JSON.stringify({ input: typedInput }),
			})
			const payload = await res.json()
			console.log(`\n📥 === RESPONSE FROM BACKEND ===`)
			console.log(JSON.stringify(payload, null, 2))
			console.log(`================================\n`)
			
			if (!res.ok) {
				throw new Error(payload.detail || 'Prediction request failed.')
			}
			setResult(payload)
		} catch (predictErr) {
			console.error("❌ Prediction error:", predictErr)
			if (predictErr?.name === 'AbortError') {
				setError('Prediction timed out. Please make sure backend is running on port 8010 and try again.')
			} else {
				setError(predictErr.message || 'Prediction failed. Please try again.')
			}
		} finally {
			window.clearTimeout(timeoutId)
			setPredicting(false)
		}
	}

	const getAiAdvisory = async () => {
		if (!result) {
			return
		}

		setAdvising(true)
		setError('')

		try {
			const res = await fetch('/api/ai-insight', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ prediction: result }),
			})

			const rawText = await res.text()
			let payload = {}
			try {
				payload = rawText ? JSON.parse(rawText) : {}
			} catch {
				payload = {}
			}

			if (!res.ok) {
				throw new Error(payload.detail || 'Unable to generate AI advisory.')
			}

			setAdvisory(payload.advisory || '')
		} catch (adviceErr) {
			const msg = (adviceErr?.message || '').toLowerCase()
			if (msg.includes('api key') || msg.includes('gemini_api_key') || msg.includes('api_key_invalid') || msg.includes('invalid_argument')) {
				setError('AI advisory unavailable. Backend Gemini API key is invalid or missing. Update backend .env and restart backend.')
			} else if (msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('network error')) {
				setError('AI advisory unavailable. Backend server is not reachable. Start backend with npm run dev and try again.')
			} else if (msg.includes('temporarily unavailable')) {
				setError('AI advisory unavailable. Check backend Gemini API key and internet connection, then retry.')
			} else {
				setError('AI advisory unavailable right now. Please try again in a moment.')
			}
		} finally {
			setAdvising(false)
		}
	}

	const riskBars = buildRiskBars(result)
	const graphBars = riskBars.length > 0
		? riskBars
		: [
			{ label: '0', probability: 0 },
			{ label: '1', probability: 0 },
		]
	const isOverconfident = result
		&& result.confidence !== null
		&& result.confidence !== undefined
		&& Number(result.confidence) >= 0.98
	const placeLabel = getPlaceLabel(result)
	const meanDisplayStats = activeSchema.display_feature_stats?.mean || activeSchema.feature_stats?.mean
	const meanDisplayDefault = 0
	const meanDisplayMin = 0
	const meanDisplayMax = Number(meanDisplayStats?.max ?? 5.0)  // Use actual max from data (~4.87m for groundwater), not 100
	const meanGuidance = activeSchema.display_guidance?.mean || { low_m: 1.68, median_m: 2.41, high_m: 3.06, healthy_max_m: 1.68, normal_value_m: 2.41, drought_min_m: 3.06, summary: 'Low: <= 1.68 m | Median: 2.41 m | High: >= 3.06 m', risk_note: 'Higher depth means higher drought risk.' }
	const lowDepth = Number(meanGuidance.low_m ?? meanGuidance.healthy_max_m ?? 1.68)
	const medianDepth = Number(meanGuidance.median_m ?? meanGuidance.normal_value_m ?? 2.41)
	const highDepth = Number(meanGuidance.high_m ?? meanGuidance.drought_min_m ?? 3.06)
	const rawMeanDisplayValue = formValues.mean !== '' && formValues.mean !== undefined
		? Number(formValues.mean)
		: meanDisplayDefault
	const meanDisplayValue = clampNumber(rawMeanDisplayValue, meanDisplayMin, meanDisplayMax)
	const groundwaterBand = meanDisplayValue <= lowDepth
		? 'Low depth (lower drought risk)'
		: meanDisplayValue >= highDepth
		? 'High depth (higher drought risk)'
		: 'Median depth (moderate drought risk)'
	const handleMeanChange = (value) => {
		if (value === '') {
			handleFieldChange('mean', '')
			return
		}

		const parsed = Number(value)
		if (!Number.isFinite(parsed)) {
			return
		}

		handleFieldChange('mean', String(clampNumber(parsed, meanDisplayMin, meanDisplayMax)))
	}

	return (
		<>
			<header id="dashboard" className="hero">
				<p className="kicker">Drought Intelligence Platform</p>
				<h1>Anticipate Water Stress Before It Escalates</h1>
			</header>

			<section id="predictions" className="content-grid">
				<article className="panel form-panel">
					<h3>Prediction Input</h3>
					<p>Fill in the fields below and click Predict.</p>
					<form className="prediction-form">
						{loadingSchema && <p className="status-line">Loading model schema. Fallback inputs are ready.</p>}

						{activeSchema && (
							<div className="flat-form">

								{/* Current groundwater level input */}
								<div className="flat-field">
									<label htmlFor="input-mean">
										{activeSchema.display_labels?.mean || 'Current groundwater depth at place'}
										<span className="field-unit"> ({activeSchema.display_units?.mean || 'meter'})</span>
									</label>
									<p className="question-hint">
										Enter groundwater depth in meters. Higher depth means groundwater is deeper underground and drought risk is higher.
										{meanGuidance.summary}
									</p>
									<div className="mean-presets">
										<button type="button" className="btn btn-ghost preset-btn normal-btn"
											onClick={() => handleMeanChange(String(lowDepth))}>
											{lowDepth.toFixed(2)} m Low
										</button>
										<button type="button" className="btn btn-ghost preset-btn border-btn"
											onClick={() => handleMeanChange(String(medianDepth))}>
											{medianDepth.toFixed(2)} m Median
										</button>
										<button type="button" className="btn btn-ghost preset-btn drought-btn"
											onClick={() => handleMeanChange(String(highDepth))}>
											{highDepth.toFixed(2)} m High
										</button>
									</div>
									<input
										id="input-mean"
										type="range"
										min={meanDisplayMin}
										max={meanDisplayMax}
										step="0.1"
										value={meanDisplayValue}
										onChange={(e) => handleMeanChange(e.target.value)}
										style={{ width: '100%', margin: '0.4rem 0' }}
									/>
									<input
										id="input-mean-num"
										type="number"
										min={meanDisplayMin}
										max={meanDisplayMax}
										step="any"
										value={formValues.mean !== '' && formValues.mean !== undefined ? formValues.mean : meanDisplayDefault}
										onChange={(e) => handleMeanChange(e.target.value)}
										style={{ width: '100%' }}
									/>
									<p className="question-hint" style={{ marginTop: '0.25rem' }}>
										Current groundwater input: <strong>{meanDisplayValue.toFixed(1)} m</strong>
										{` — ${groundwaterBand}`}
									</p>
									<p className="question-hint">Allowed input range: {meanDisplayMin.toFixed(1)} m to {meanDisplayMax.toFixed(1)} m</p>
								</div>

								{/* Month */}
								<div className="flat-field">
									<label htmlFor="input-month">Month</label>
									<select
										id="input-month"
										value={formValues.month || ''}
										onChange={(e) => handleFieldChange('month', e.target.value)}
									>
										<option value="" disabled>Select month</option>
										{monthOptions.map((label, idx) => (
											<option key={label} value={idx + 1}>{label}</option>
										))}
									</select>
								</div>

								{/* District */}
								<div className="flat-field">
									<label htmlFor="input-district">District</label>
									<select
										id="input-district"
										value={formValues.ADM2_NAME || ''}
										onChange={(e) => handleFieldChange('ADM2_NAME', e.target.value)}
									>
										<option value="" disabled>Select district</option>
										{districtOptions.map((opt) => (
											<option key={opt} value={opt}>{opt}</option>
										))}
									</select>
								</div>

								{/* Data source */}
								<div className="flat-field">
									<label htmlFor="input-source">Data Source</label>
									<select
										id="input-source"
										value={formValues.source || ''}
										onChange={(e) => handleFieldChange('source', e.target.value)}
									>
										<option value="" disabled>Select source</option>
										{sourceOptions.map((opt) => (
											<option key={opt} value={opt}>{opt}</option>
										))}
									</select>
								</div>

							</div>
						)}

						<button
							className="btn btn-primary form-submit"
							type="button"
							onClick={runPrediction}
							disabled={predicting}
						>
							{predicting ? 'Predicting...' : 'Predict Drought Stage'}
						</button>

						{error && <p className="status-line error-line">{error}</p>}
						{predicting && (
							<p className="status-line">Running prediction. If this takes more than 10-12 seconds, backend may be unavailable.</p>
						)}
						{!result && !predicting && !error && (
							<p className="status-line">Prediction result will appear here after you click Predict Drought Stage.</p>
						)}

							{result && (() => {
								const riskClass = result.risk_level?.toLowerCase().includes('high')
									? 'risk-high'
									: result.risk_level?.toLowerCase().includes('medium') || result.risk_level?.toLowerCase().includes('moderate')
									? 'risk-moderate'
									: 'risk-low'
								return (
								<div className={`result-card ${riskClass}`} aria-live="polite">
									<h4 className={riskClass}>{result.risk_level}</h4>
								<p>{result.message}</p>
								{isOverconfident && (
									<p className="status-line overconfident-line">
										Model confidence is very high. Cross-check with local conditions before action.
									</p>
								)}
								<div className="result-grid">
									<span>Raw Class: {result.prediction_raw}</span>
									<span>Drought Score: {Number(result.drought_score).toFixed(3)}</span>
									<span>
										Confidence: {result.confidence !== null && result.confidence !== undefined
											? `${(Number(result.confidence) * 100).toFixed(1)}%`
											: 'N/A'}
									</span>
								</div>
								{result.agriculture_impact && (
									<div className="agri-impact" style={{ marginTop: '0.75rem' }}>
										<strong>Agriculture Impact</strong>
										<p>
											{result.agriculture_impact.district}
											{result.agriculture_impact.year ? ` (${result.agriculture_impact.year})` : ''}
											{` - Severity: ${result.agriculture_impact.severity}`}
										</p>
										{Array.isArray(result.agriculture_impact.top_crops) && result.agriculture_impact.top_crops.length > 0 && (
											<p>
												Top crops by area:{' '}
												{result.agriculture_impact.top_crops
													.map((crop) => `${crop.crop} (${Number(crop.area_1000ha).toFixed(2)}k ha)`)
													.join(', ')}
											</p>
										)}
										<p>{result.agriculture_impact.advisory}</p>
									</div>
								)}
								<button className="btn btn-ghost insight-btn" type="button" onClick={getAiAdvisory} disabled={advising}>
									{advising ? 'Generating Advisory...' : 'Generate  Advisory'}
								</button>

								{advisory && <pre className="advisory-box">{advisory}</pre>}
							</div>
						)
					})()
					}
					</form>
				</article>

				<article className="panel map-panel">
					<h3>Risk Graph</h3>
					<p>
						{result
							? `Probability distribution for ${placeLabel}.`
							: 'Run a prediction to view the risk graph for the searched place.'}
					</p>

					<div
						className={`risk-chart ${result ? '' : 'risk-chart-preview'}`.trim()}
						role="img"
						aria-label={result ? `Drought risk graph for ${placeLabel}` : 'Drought risk graph preview'}
					>
						{graphBars.map((bar) => (
							<div key={bar.label} className="risk-row">
								<span className="risk-label">Class {bar.label}</span>
								<div className="risk-track">
									<div
										className="risk-fill"
										style={{ width: `${bar.probability <= 0 ? 0 : Math.max(4, Math.min(100, bar.probability * 100))}%` }}
									/>
								</div>
								<span className="risk-value">{formatProbabilityPercent(bar.probability)}</span>
							</div>
						))}
					</div>

					{!result && (
						<div className="risk-empty" role="status" aria-live="polite">
							No prediction yet. The graph stays at 0% until you run a prediction.
						</div>
					)}
				</article>
			</section>

			<section id="regions" className="panel table-panel">
				<h3>Regional Snapshot</h3>
				<div className="table-wrap">
					<table>
						<thead>
							<tr>
								<th>Region</th>
								<th>Rainfall</th>
								<th>Temperature</th>
								<th>Soil Moisture</th>
								<th>Risk Level</th>
							</tr>
						</thead>
						<tbody>
							{regionRows.map((region) => (
								<tr key={region.name}>
									<td>{region.name}</td>
									<td>{region.rainfall}</td>
									<td>{region.temp}</td>
									<td>{region.moisture}</td>
									<td>
										<span className={`risk-chip risk-${region.risk.toLowerCase()}`}>{region.risk}</span>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</section>

			<footer id="reports" className="footer-note">
				Built by {creatorName}
			</footer>
		</>
	)
}

export default Home
