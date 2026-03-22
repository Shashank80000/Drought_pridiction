import { Navigate, Route, Routes } from 'react-router-dom'
import './App.css'
import Navbar from '../Component/Navbar/navbar.jsx'
import Home from '../Pages/Home/home.jsx'
import About from '../Pages/About/about.jsx'
import Calculator from '../Pages/droughtCalculator/calculator.jsx'

function App() {
  return (
    <div className="app-shell">
      <Navbar />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<About />} />
        <Route path="/calculator" element={<Calculator />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  )
}

export default App
