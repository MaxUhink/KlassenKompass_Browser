import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Student } from '../db'
import { useAppContext } from '../App'
import {
  Shuffle,
  Trash2,
  Download,
  RotateCcw,
  AlertCircle,
  User,
  History,
  Sparkles
} from 'lucide-react'
import ExportModal from '../components/ExportModal'

export default function RandomSelection() {
  const { t } = useTranslation()
  const { selectedClassId } = useAppContext()

  const [hint, setHint] = useState('')
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null)
  const [isAnimating, setIsAnimating] = useState(false)
  const [considerHistory, setConsiderHistory] = useState(true)
  const [showExportModal, setShowExportModal] = useState(false)

  const students = useLiveQuery(
    () => selectedClassId ? db.students.where('classId').equals(selectedClassId).sortBy('number') : [],
    [selectedClassId]
  )

  const selectionHistory = useLiveQuery(
    () => selectedClassId ? db.selectionEntries.where('classId').equals(selectedClassId).reverse().sortBy('createdAt') : [],
    [selectedClassId]
  )

  const getStudentById = (id: number) => students?.find(s => s.id === id)

  const selectRandomStudent = async () => {
    if (!students || students.length === 0 || !selectedClassId) return

    setIsAnimating(true)
    setSelectedStudent(null)

    // Calculate weights
    const weights = students.map(student => {
      let weight = student.selectionWeight

      if (considerHistory && selectionHistory) {
        // Reduce weight based on recent selections
        const recentSelections = selectionHistory
          .filter(e => e.studentId === student.id)
          .slice(0, 5)

        weight *= Math.pow(0.7, recentSelections.length)
      }

      return { student, weight }
    })

    // Weighted random selection
    const totalWeight = weights.reduce((sum, w) => sum + w.weight, 0)
    let random = Math.random() * totalWeight
    let selected: Student | null = null

    for (const { student, weight } of weights) {
      random -= weight
      if (random <= 0) {
        selected = student
        break
      }
    }

    if (!selected) {
      selected = students[Math.floor(Math.random() * students.length)]
    }

    // Animate through students
    const animationDuration = 2000
    const intervalTime = 100
    const iterations = animationDuration / intervalTime

    let i = 0
    const interval = setInterval(() => {
      const randomIndex = Math.floor(Math.random() * students.length)
      setSelectedStudent(students[randomIndex])
      i++

      if (i >= iterations) {
        clearInterval(interval)
        setSelectedStudent(selected)
        setIsAnimating(false)

        // Save to history
        const protocolNumber = (selectionHistory?.length || 0) + 1
        db.selectionEntries.add({
          classId: selectedClassId,
          studentId: selected!.id!,
          hint: hint.trim() || '-',
          protocolNumber,
          createdAt: new Date()
        })
      }
    }, intervalTime)
  }

  const handleResetWeights = async () => {
    if (!students) return

    for (const student of students) {
      await db.students.update(student.id!, { selectionWeight: 1 })
    }
  }

  const handleClearHistory = async () => {
    if (!selectedClassId) return
    await db.selectionEntries.where('classId').equals(selectedClassId).delete()
    setSelectedStudent(null)
  }

  const handleUpdateWeight = async (studentId: number, weight: number) => {
    await db.students.update(studentId, { selectionWeight: Math.max(0.1, Math.min(3, weight)) })
  }

  const handleExport = async (format: 'pdf' | 'jpeg' | 'json' | 'csv') => {
    if (!selectedClassId || !selectionHistory) return

    const schoolClass = await db.classes.get(selectedClassId)

    if (format === 'json') {
      const data = {
        className: schoolClass?.name,
        date: new Date().toISOString(),
        entries: selectionHistory.map(e => ({
          ...e,
          student: getStudentById(e.studentId)
        }))
      }
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `zufallsauswahl_${schoolClass?.name || 'export'}.json`
      link.click()
      URL.revokeObjectURL(url)
    } else if (format === 'csv') {
      const rows: string[] = ['Nr,Nummer,Vorname,Nachname,Hinweis,Datum']
      for (const entry of [...selectionHistory].reverse()) {
        const student = getStudentById(entry.studentId)
        if (student) {
          rows.push(
            `${entry.protocolNumber},${student.number},"${student.firstName}","${student.lastName}","${entry.hint}","${new Date(entry.createdAt).toLocaleString()}"`
          )
        }
      }
      const csv = rows.join('\n')
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `zufallsauswahl_${schoolClass?.name || 'export'}.csv`
      link.click()
      URL.revokeObjectURL(url)
    } else {
      // For PDF/JPEG, create a simple text representation
      const content = selectionHistory
        .slice()
        .reverse()
        .map(e => {
          const student = getStudentById(e.studentId)
          return `${e.protocolNumber}. ${student?.firstName} ${student?.lastName} - ${e.hint}`
        })
        .join('\n')

      const blob = new Blob([`Zufallsauswahl - ${schoolClass?.name}\n\n${content}`], {
        type: 'text/plain'
      })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `zufallsauswahl_${schoolClass?.name || 'export'}.txt`
      link.click()
      URL.revokeObjectURL(url)
    }

    setShowExportModal(false)
  }

  if (!selectedClassId) {
    return (
      <div className="text-center py-12">
        <AlertCircle className="w-16 h-16 mx-auto text-gray-400 mb-4" />
        <p className="text-gray-600">{t('home.selectClass')}</p>
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">{t('random.title')}</h1>
        <button onClick={() => setShowExportModal(true)} className="btn btn-secondary">
          <Download className="w-5 h-5 mr-2" />
          {t('seating.export')}
        </button>
      </div>

      {/* Selection Card */}
      <div className="card mb-6">
        <div className="mb-4">
          <label className="label">{t('random.hint')}</label>
          <input
            type="text"
            className="input"
            value={hint}
            onChange={(e) => setHint(e.target.value)}
            placeholder={t('random.hintPlaceholder')}
          />
        </div>

        <div className="flex items-center gap-4 mb-6">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={considerHistory}
              onChange={(e) => setConsiderHistory(e.target.checked)}
              className="w-4 h-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
            />
            <span className="text-sm">{t('random.considerHistory')}</span>
          </label>
        </div>

        {/* Selected Student Display */}
        <div
          className={`p-8 rounded-xl border-2 text-center mb-6 transition-all ${
            isAnimating
              ? 'border-primary-300 bg-primary-50 animate-pulse'
              : selectedStudent
              ? 'border-primary-500 bg-primary-50'
              : 'border-gray-200 bg-gray-50'
          }`}
        >
          {selectedStudent ? (
            <div className={isAnimating ? 'opacity-50' : ''}>
              <div className="w-20 h-20 mx-auto mb-4 bg-primary-100 rounded-full flex items-center justify-center">
                <User className="w-10 h-10 text-primary-600" />
              </div>
              <p className="text-3xl font-bold text-primary-900 mb-2">
                {selectedStudent.number}. {selectedStudent.firstName}
              </p>
              <p className="text-lg text-primary-700">{selectedStudent.lastName}</p>
              {!isAnimating && hint && (
                <p className="mt-4 text-sm text-primary-600 italic">{hint}</p>
              )}
            </div>
          ) : (
            <div>
              <Sparkles className="w-16 h-16 mx-auto text-gray-300 mb-4" />
              <p className="text-gray-500">{t('random.selectStudent')}</p>
            </div>
          )}
        </div>

        <button
          onClick={selectRandomStudent}
          disabled={isAnimating || !students || students.length === 0}
          className="btn btn-primary w-full text-lg py-3"
        >
          <Shuffle className={`w-6 h-6 mr-2 ${isAnimating ? 'animate-spin' : ''}`} />
          {t('random.select')}
        </button>
      </div>

      {/* Weights */}
      <div className="card mb-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">{t('random.weight')}</h2>
          <button onClick={handleResetWeights} className="btn btn-secondary btn-sm">
            <RotateCcw className="w-4 h-4 mr-2" />
            {t('random.resetWeights')}
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          {students?.map((student) => (
            <div key={student.id} className="flex items-center gap-2 p-2 bg-gray-50 rounded-lg">
              <span className="text-sm flex-1 truncate">
                {student.number}. {student.firstName}
              </span>
              <input
                type="number"
                className="w-16 px-2 py-1 text-sm border rounded focus:outline-none focus:ring-1 focus:ring-primary-500"
                value={student.selectionWeight}
                onChange={(e) => handleUpdateWeight(student.id!, parseFloat(e.target.value) || 1)}
                min="0.1"
                max="3"
                step="0.1"
              />
            </div>
          ))}
        </div>
      </div>

      {/* History */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <History className="w-5 h-5" />
            {t('random.protocol')}
          </h2>
          <button
            onClick={handleClearHistory}
            className="btn btn-danger btn-sm"
            disabled={!selectionHistory || selectionHistory.length === 0}
          >
            <Trash2 className="w-4 h-4 mr-2" />
            {t('random.clearProtocol')}
          </button>
        </div>

        {!selectionHistory || selectionHistory.length === 0 ? (
          <p className="text-gray-500 text-center py-8">{t('random.noSelection')}</p>
        ) : (
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {selectionHistory.map((entry) => {
              const student = getStudentById(entry.studentId)
              if (!student) return null

              return (
                <div
                  key={entry.id}
                  className="flex items-center justify-between p-3 bg-gray-50 rounded-lg"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-8 h-8 bg-primary-100 rounded-full flex items-center justify-center text-sm font-medium text-primary-600">
                      {entry.protocolNumber}
                    </span>
                    <div>
                      <p className="font-medium">
                        {student.number}. {student.firstName} {student.lastName}
                      </p>
                      <p className="text-sm text-gray-500">{entry.hint}</p>
                    </div>
                  </div>
                  <span className="text-xs text-gray-400">
                    {new Date(entry.createdAt).toLocaleString()}
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Export Modal */}
      <ExportModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        onExport={handleExport}
        formats={['pdf', 'csv', 'json']}
      />
    </div>
  )
}
