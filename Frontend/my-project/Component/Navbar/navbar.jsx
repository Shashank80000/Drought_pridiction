import { NavLink } from 'react-router-dom'

function Navbar() {
	return (
		<nav className="navbar" aria-label="Main navigation">
			<div className="brand">
				<span className="brand-mark" aria-hidden="true">DP</span>
				<div>
					<strong>DroughtPredict</strong>
					<p>Climate Risk Console</p>
				</div>
			</div>

			<ul className="nav-links">
				<li>
					<NavLink to="/">Home</NavLink>
				</li>
				<li>
					<NavLink to="/about">About</NavLink>
				</li>
				<li>
					<NavLink to="/calculator">Calculator</NavLink>
				</li>
			</ul>

			<button className="btn btn-ghost nav-btn" type="button">Sign In</button>
		</nav>
	)
}

export default Navbar
