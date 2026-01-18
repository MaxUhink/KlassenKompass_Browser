import { Routes, Route } from 'react-router-dom'
import { useState, createContext, useContext } from 'react'
import Layout from './components/Layout'
import Home from './pages/Home'
import Classes from './pages/Classes'
import ClassDetail from './pages/ClassDetail'
import SeatingPlan from './pages/SeatingPlan'
import Groups from './pages/Groups'
import RandomSelection from './pages/RandomSelection'
import Timer from './pages/Timer'
import Settings from './pages/Settings'

interface AppContextType {
  selectedClassId: number | null
  setSelectedClassId: (id: number | null) => void
}

const AppContext = createContext<AppContextType | null>(null)

export function useAppContext() {
  const context = useContext(AppContext)
  if (!context) {
    throw new Error('useAppContext must be used within AppProvider')
  }
  return context
}

function App() {
  const [selectedClassId, setSelectedClassId] = useState<number | null>(() => {
    const saved = localStorage.getItem('klassenkompass-selected-class')
    return saved ? parseInt(saved, 10) : null
  })

  const handleSetSelectedClassId = (id: number | null) => {
    setSelectedClassId(id)
    if (id) {
      localStorage.setItem('klassenkompass-selected-class', id.toString())
    } else {
      localStorage.removeItem('klassenkompass-selected-class')
    }
  }

  return (
    <AppContext.Provider value={{ selectedClassId, setSelectedClassId: handleSetSelectedClassId }}>
      <Layout>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/classes" element={<Classes />} />
          <Route path="/classes/:id" element={<ClassDetail />} />
          <Route path="/seating" element={<SeatingPlan />} />
          <Route path="/groups" element={<Groups />} />
          <Route path="/random" element={<RandomSelection />} />
          <Route path="/timer" element={<Timer />} />
          <Route path="/settings" element={<Settings />} />
        </Routes>
      </Layout>
    </AppContext.Provider>
  )
}

export default App
