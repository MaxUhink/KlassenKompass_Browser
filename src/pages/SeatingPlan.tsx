import { useState, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Student, type SeatingPlan as SeatingPlanType, type SeatingRule, type SeatingAssignment } from '../db'
import { useAppContext } from '../App'
import {
  Shuffle,
  Save,
  Trash2,
  Download,
  Plus,
  X,
  Eye,
  Users,
  AlertCircle
} from 'lucide-react'
import Modal from '../components/Modal'
import ExportModal from '../components/ExportModal'
import html2canvas from 'html2canvas'
import jsPDF from 'jspdf'

type GenerationMode = 'random' | 'performanceHeterogeneous' | 'performanceHomogeneous' | 'genderHeterogeneous'

export default function SeatingPlan() {
  const { t } = useTranslation()
  const { selectedClassId } = useAppContext()
  const seatingRef = useRef<HTMLDivElement>(null)

  const [rows, setRows] = useState(4)
  const [columns, setColumns] = useState(4)
  const [seatsPerTable, setSeatsPerTable] = useState(2)
  const [mode, setMode] = useState<GenerationMode>('random')
  const [assignments, setAssignments] = useState<SeatingAssignment[]>([])
  const [showRulesModal, setShowRulesModal] = useState(false)
  const [showSaveModal, setShowSaveModal] = useState(false)
  const [showLoadModal, setShowLoadModal] = useState(false)
  const [showExportModal, setShowExportModal] = useState(false)
  const [viewMode, setViewMode] = useState<'teacher' | 'student'>('teacher')
  const [planName, setPlanName] = useState('')

  const students = useLiveQuery(
    () => selectedClassId ? db.students.where('classId').equals(selectedClassId).sortBy('number') : [],
    [selectedClassId]
  )

  const rules = useLiveQuery(
    () => selectedClassId ? db.seatingRules.where('classId').equals(selectedClassId).toArray() : [],
    [selectedClassId]
  )

  const savedPlans = useLiveQuery(
    () => selectedClassId ? db.seatingPlans.where('classId').equals(selectedClassId).reverse().sortBy('createdAt') : [],
    [selectedClassId]
  )

  const history = useLiveQuery(
    () => selectedClassId ? db.seatingHistory.where('classId').equals(selectedClassId).toArray() : [],
    [selectedClassId]
  )

  const totalSeats = rows * columns * seatsPerTable

  const generateSeatingPlan = () => {
    if (!students || students.length === 0) return

    let availableStudents = [...students]
    const newAssignments: SeatingAssignment[] = []
    const fixedRules = rules?.filter(r => r.type === 'fixed') || []
    const exclusionRules = rules?.filter(r => r.type === 'exclusion') || []

    // Apply fixed seat rules first
    for (const rule of fixedRules) {
      if (rule.tableNumber !== undefined && rule.seatNumber !== undefined) {
        const student = availableStudents.find(s => s.id === rule.studentId)
        if (student) {
          newAssignments.push({
            studentId: student.id!,
            tableNumber: rule.tableNumber,
            seatNumber: rule.seatNumber
          })
          availableStudents = availableStudents.filter(s => s.id !== student.id)
        }
      }
    }

    // Sort remaining students based on mode
    switch (mode) {
      case 'performanceHeterogeneous':
        availableStudents = shuffleArray(availableStudents)
        availableStudents.sort((a, b) => {
          const levels = { low: 0, medium: 1, high: 2 }
          return levels[b.performanceLevel] - levels[a.performanceLevel]
        })
        // Alternate high and low performers
        const hetero: Student[] = []
        const high = availableStudents.filter(s => s.performanceLevel === 'high')
        const medium = availableStudents.filter(s => s.performanceLevel === 'medium')
        const low = availableStudents.filter(s => s.performanceLevel === 'low')
        while (high.length || medium.length || low.length) {
          if (high.length) hetero.push(high.shift()!)
          if (low.length) hetero.push(low.shift()!)
          if (medium.length) hetero.push(medium.shift()!)
        }
        availableStudents = hetero
        break
      case 'performanceHomogeneous':
        availableStudents.sort((a, b) => {
          const levels = { low: 0, medium: 1, high: 2 }
          return levels[a.performanceLevel] - levels[b.performanceLevel]
        })
        break
      case 'genderHeterogeneous':
        availableStudents = shuffleArray(availableStudents)
        const genderHetero: Student[] = []
        const males = availableStudents.filter(s => s.gender === 'male')
        const females = availableStudents.filter(s => s.gender === 'female')
        const diverse = availableStudents.filter(s => s.gender === 'diverse')
        while (males.length || females.length || diverse.length) {
          if (males.length) genderHetero.push(males.shift()!)
          if (females.length) genderHetero.push(females.shift()!)
          if (diverse.length) genderHetero.push(diverse.shift()!)
        }
        availableStudents = genderHetero
        break
      default:
        availableStudents = shuffleArray(availableStudents)
    }

    // Consider history for fairness - students who sat in front/back should alternate
    if (history && history.length > 0) {
      const seatScores = new Map<number, number>()
      for (const h of history) {
        const score = seatScores.get(h.studentId) || 0
        seatScores.set(h.studentId, score + h.tableNumber)
      }
      availableStudents.sort((a, b) => {
        const scoreA = seatScores.get(a.id!) || 0
        const scoreB = seatScores.get(b.id!) || 0
        return scoreA - scoreB
      })
    }

    // Assign remaining students to available seats
    let studentIndex = 0
    for (let table = 1; table <= rows * columns; table++) {
      for (let seat = 1; seat <= seatsPerTable; seat++) {
        // Check if seat is already taken by fixed rule
        const isFixed = newAssignments.some(
          a => a.tableNumber === table && a.seatNumber === seat
        )
        if (isFixed) continue

        if (studentIndex >= availableStudents.length) break

        const student = availableStudents[studentIndex]

        // Check exclusion rules - don't place next to excluded students
        const tableAssignments = newAssignments.filter(a => a.tableNumber === table)
        const hasExcludedNeighbor = tableAssignments.some(a => {
          return exclusionRules.some(r =>
            (r.studentId === student.id && r.excludedStudentId === a.studentId) ||
            (r.excludedStudentId === student.id && r.studentId === a.studentId)
          )
        })

        if (hasExcludedNeighbor) {
          // Try to find another spot or skip
          const tempStudent = availableStudents.splice(studentIndex, 1)[0]
          availableStudents.push(tempStudent)
          continue
        }

        newAssignments.push({
          studentId: student.id!,
          tableNumber: table,
          seatNumber: seat
        })
        studentIndex++
      }
    }

    setAssignments(newAssignments)
  }

  const shuffleArray = <T,>(array: T[]): T[] => {
    const newArray = [...array]
    for (let i = newArray.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [newArray[i], newArray[j]] = [newArray[j], newArray[i]]
    }
    return newArray
  }

  const handleSavePlan = async () => {
    if (!selectedClassId || !planName.trim()) return

    const planId = await db.seatingPlans.add({
      classId: selectedClassId,
      name: planName.trim(),
      rows,
      columns,
      seatsPerTable,
      mode,
      assignments,
      createdAt: new Date()
    })

    // Save to history
    for (const assignment of assignments) {
      await db.seatingHistory.add({
        classId: selectedClassId,
        studentId: assignment.studentId,
        tableNumber: assignment.tableNumber,
        seatNumber: assignment.seatNumber,
        planId: planId as number,
        createdAt: new Date()
      })
    }

    setPlanName('')
    setShowSaveModal(false)
  }

  const handleLoadPlan = (plan: SeatingPlanType) => {
    setRows(plan.rows)
    setColumns(plan.columns)
    setSeatsPerTable(plan.seatsPerTable)
    setMode(plan.mode)
    setAssignments(plan.assignments)
    setShowLoadModal(false)
  }

  const handleDeletePlan = async (planId: number) => {
    await db.seatingPlans.delete(planId)
    await db.seatingHistory.where('planId').equals(planId).delete()
  }

  const getStudentById = (id: number) => students?.find(s => s.id === id)

  const handleExport = async (format: 'pdf' | 'jpeg' | 'json' | 'csv') => {
    if (!seatingRef.current || !selectedClassId) return

    const schoolClass = await db.classes.get(selectedClassId)

    if (format === 'json') {
      const data = {
        className: schoolClass?.name,
        date: new Date().toISOString(),
        rows,
        columns,
        seatsPerTable,
        mode,
        assignments: assignments.map(a => ({
          ...a,
          student: getStudentById(a.studentId)
        }))
      }
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `sitzplan_${schoolClass?.name || 'export'}.json`
      link.click()
      URL.revokeObjectURL(url)
    } else {
      const canvas = await html2canvas(seatingRef.current, {
        scale: 2,
        backgroundColor: '#ffffff'
      })

      if (format === 'jpeg') {
        const url = canvas.toDataURL('image/jpeg', 0.95)
        const link = document.createElement('a')
        link.href = url
        link.download = `sitzplan_${schoolClass?.name || 'export'}.jpg`
        link.click()
      } else {
        const pdf = new jsPDF({
          orientation: canvas.width > canvas.height ? 'landscape' : 'portrait',
          unit: 'px',
          format: [canvas.width, canvas.height]
        })
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, canvas.width, canvas.height)
        pdf.save(`sitzplan_${schoolClass?.name || 'export'}.pdf`)
      }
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
    <div className="max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">{t('seating.title')}</h1>
        <div className="flex gap-2">
          <button
            onClick={() => setViewMode(viewMode === 'teacher' ? 'student' : 'teacher')}
            className="btn btn-secondary"
          >
            <Eye className="w-5 h-5 mr-2" />
            {viewMode === 'teacher' ? t('seating.studentView') : t('seating.teacherView')}
          </button>
          <button onClick={() => setShowExportModal(true)} className="btn btn-secondary">
            <Download className="w-5 h-5 mr-2" />
            {t('seating.export')}
          </button>
        </div>
      </div>

      {/* Configuration */}
      <div className="card mb-6">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-4">
          <div>
            <label className="label">{t('seating.rows')}</label>
            <input
              type="number"
              className="input"
              value={rows}
              onChange={(e) => setRows(Math.max(1, parseInt(e.target.value, 10) || 1))}
              min="1"
              max="10"
            />
          </div>
          <div>
            <label className="label">{t('seating.columns')}</label>
            <input
              type="number"
              className="input"
              value={columns}
              onChange={(e) => setColumns(Math.max(1, parseInt(e.target.value, 10) || 1))}
              min="1"
              max="10"
            />
          </div>
          <div>
            <label className="label">{t('seating.seats')}/Tisch</label>
            <input
              type="number"
              className="input"
              value={seatsPerTable}
              onChange={(e) => setSeatsPerTable(Math.max(1, parseInt(e.target.value, 10) || 1))}
              min="1"
              max="4"
            />
          </div>
          <div>
            <label className="label">{t('seating.mode')}</label>
            <select
              className="input"
              value={mode}
              onChange={(e) => setMode(e.target.value as GenerationMode)}
            >
              <option value="random">{t('seating.random')}</option>
              <option value="performanceHeterogeneous">{t('seating.performanceHeterogeneous')}</option>
              <option value="performanceHomogeneous">{t('seating.performanceHomogeneous')}</option>
              <option value="genderHeterogeneous">{t('seating.genderHeterogeneous')}</option>
            </select>
          </div>
          <div className="flex items-end">
            <button onClick={generateSeatingPlan} className="btn btn-primary w-full">
              <Shuffle className="w-5 h-5 mr-2" />
              {t('seating.generate')}
            </button>
          </div>
        </div>

        <div className="flex gap-2">
          <button onClick={() => setShowRulesModal(true)} className="btn btn-secondary">
            <Plus className="w-5 h-5 mr-2" />
            {t('seating.rules')} ({rules?.length || 0})
          </button>
          <button
            onClick={() => setShowSaveModal(true)}
            className="btn btn-secondary"
            disabled={assignments.length === 0}
          >
            <Save className="w-5 h-5 mr-2" />
            {t('seating.savePlan')}
          </button>
          <button onClick={() => setShowLoadModal(true)} className="btn btn-secondary">
            {t('seating.loadPlan')} ({savedPlans?.length || 0})
          </button>
        </div>
      </div>

      {/* Seating Plan Display */}
      <div
        ref={seatingRef}
        className={`card bg-gray-50 p-8 ${viewMode === 'student' ? 'rotate-180' : ''}`}
      >
        {assignments.length === 0 ? (
          <div className="text-center py-12">
            <Users className="w-16 h-16 mx-auto text-gray-400 mb-4" />
            <p className="text-gray-600">{t('seating.noSeatingPlan')}</p>
            <p className="text-sm text-gray-500">{t('seating.generateFirst')}</p>
          </div>
        ) : (
          <>
            {/* Teacher's desk indicator */}
            <div className={`text-center mb-6 pb-4 border-b-2 border-gray-300 ${viewMode === 'student' ? 'rotate-180' : ''}`}>
              <span className="text-sm font-medium text-gray-500">TAFEL</span>
            </div>

            <div
              className="grid gap-4"
              style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}
            >
              {Array.from({ length: rows * columns }, (_, tableIndex) => {
                const tableNumber = tableIndex + 1
                const tableAssignments = assignments.filter(a => a.tableNumber === tableNumber)

                return (
                  <div
                    key={tableNumber}
                    className={`bg-white border-2 border-gray-200 rounded-lg p-3 ${viewMode === 'student' ? 'rotate-180' : ''}`}
                  >
                    <div className="text-xs text-gray-400 mb-2">T{tableNumber}</div>
                    <div className="space-y-2">
                      {Array.from({ length: seatsPerTable }, (_, seatIndex) => {
                        const seatNumber = seatIndex + 1
                        const assignment = tableAssignments.find(a => a.seatNumber === seatNumber)
                        const student = assignment ? getStudentById(assignment.studentId) : null

                        return (
                          <div
                            key={seatNumber}
                            className={`p-2 rounded text-sm ${
                              student
                                ? 'bg-primary-50 border border-primary-200'
                                : 'bg-gray-100 border border-gray-200'
                            }`}
                          >
                            {student ? (
                              viewMode === 'teacher' ? (
                                <div>
                                  <span className="font-medium">{student.number}.</span>{' '}
                                  {student.firstName} {student.lastName}
                                </div>
                              ) : (
                                <div className="font-medium">
                                  {student.number}. {student.firstName}
                                </div>
                              )
                            ) : (
                              <span className="text-gray-400">S{seatNumber}</span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>

      {/* Info */}
      <div className="mt-4 text-sm text-gray-500 flex items-center justify-between">
        <span>
          {t('seating.tables')}: {rows * columns} | {t('seating.seats')}: {totalSeats} | {t('classes.students')}: {students?.length || 0}
        </span>
        {assignments.length > 0 && (
          <span>
            {assignments.length} / {students?.length || 0} {t('classes.students')} platziert
          </span>
        )}
      </div>

      {/* Rules Modal */}
      <RulesModal
        isOpen={showRulesModal}
        onClose={() => setShowRulesModal(false)}
        classId={selectedClassId}
        students={students || []}
        rules={rules || []}
        rows={rows}
        columns={columns}
        seatsPerTable={seatsPerTable}
      />

      {/* Save Plan Modal */}
      <Modal
        isOpen={showSaveModal}
        onClose={() => setShowSaveModal(false)}
        title={t('seating.savePlan')}
      >
        <div className="space-y-4">
          <div>
            <label className="label">{t('common.name')}</label>
            <input
              type="text"
              className="input"
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
              placeholder="z.B. Sitzplan 1. Halbjahr"
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-3">
            <button onClick={() => setShowSaveModal(false)} className="btn btn-secondary">
              {t('common.cancel')}
            </button>
            <button
              onClick={handleSavePlan}
              className="btn btn-primary"
              disabled={!planName.trim()}
            >
              {t('common.save')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Load Plan Modal */}
      <Modal
        isOpen={showLoadModal}
        onClose={() => setShowLoadModal(false)}
        title={t('seating.savedPlans')}
        size="lg"
      >
        {!savedPlans || savedPlans.length === 0 ? (
          <p className="text-gray-500 text-center py-8">{t('common.noData')}</p>
        ) : (
          <div className="space-y-3 max-h-96 overflow-y-auto">
            {savedPlans.map((plan) => (
              <div
                key={plan.id}
                className="flex items-center justify-between p-3 border rounded-lg hover:bg-gray-50"
              >
                <div>
                  <p className="font-medium">{plan.name}</p>
                  <p className="text-sm text-gray-500">
                    {plan.rows}x{plan.columns} | {t(`seating.${plan.mode}`)} |{' '}
                    {new Date(plan.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleLoadPlan(plan)}
                    className="btn btn-primary btn-sm"
                  >
                    {t('seating.loadPlan')}
                  </button>
                  <button
                    onClick={() => handleDeletePlan(plan.id!)}
                    className="p-2 text-gray-500 hover:text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Export Modal */}
      <ExportModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        onExport={handleExport}
        formats={['pdf', 'jpeg', 'json']}
      />
    </div>
  )
}

// Rules Modal Component
interface RulesModalProps {
  isOpen: boolean
  onClose: () => void
  classId: number
  students: Student[]
  rules: SeatingRule[]
  rows: number
  columns: number
  seatsPerTable: number
}

function RulesModal({ isOpen, onClose, classId, students, rules, rows, columns, seatsPerTable }: RulesModalProps) {
  const { t } = useTranslation()
  const [ruleType, setRuleType] = useState<'fixed' | 'exclusion'>('exclusion')
  const [studentId, setStudentId] = useState<number>(0)
  const [excludedStudentId, setExcludedStudentId] = useState<number>(0)
  const [tableNumber, setTableNumber] = useState(1)
  const [seatNumber, setSeatNumber] = useState(1)

  const handleAddRule = async () => {
    if (!studentId) return

    if (ruleType === 'fixed') {
      await db.seatingRules.add({
        classId,
        type: 'fixed',
        studentId,
        tableNumber,
        seatNumber,
        createdAt: new Date()
      })
    } else {
      if (!excludedStudentId || studentId === excludedStudentId) return
      await db.seatingRules.add({
        classId,
        type: 'exclusion',
        studentId,
        excludedStudentId,
        createdAt: new Date()
      })
    }

    setStudentId(0)
    setExcludedStudentId(0)
  }

  const handleDeleteRule = async (ruleId: number) => {
    await db.seatingRules.delete(ruleId)
  }

  const getStudentName = (id: number) => {
    const student = students.find(s => s.id === id)
    return student ? `${student.number}. ${student.firstName}` : 'Unknown'
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('seating.rules')} size="lg">
      <div className="space-y-4">
        {/* Add new rule */}
        <div className="p-4 bg-gray-50 rounded-lg space-y-4">
          <div className="flex gap-4">
            <label className="flex items-center gap-2">
              <input
                type="radio"
                checked={ruleType === 'exclusion'}
                onChange={() => setRuleType('exclusion')}
              />
              {t('seating.exclusion')}
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                checked={ruleType === 'fixed'}
                onChange={() => setRuleType('fixed')}
              />
              {t('seating.fixedSeat')}
            </label>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">{t('classes.student')}</label>
              <select
                className="input"
                value={studentId}
                onChange={(e) => setStudentId(parseInt(e.target.value, 10))}
              >
                <option value={0}>--</option>
                {students.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.number}. {s.firstName} {s.lastName}
                  </option>
                ))}
              </select>
            </div>

            {ruleType === 'exclusion' ? (
              <div>
                <label className="label">{t('seating.mustNotSitTogether')}</label>
                <select
                  className="input"
                  value={excludedStudentId}
                  onChange={(e) => setExcludedStudentId(parseInt(e.target.value, 10))}
                >
                  <option value={0}>--</option>
                  {students.filter(s => s.id !== studentId).map(s => (
                    <option key={s.id} value={s.id}>
                      {s.number}. {s.firstName} {s.lastName}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div>
                  <label className="label">{t('seating.table')}</label>
                  <select
                    className="input"
                    value={tableNumber}
                    onChange={(e) => setTableNumber(parseInt(e.target.value, 10))}
                  >
                    {Array.from({ length: rows * columns }, (_, i) => (
                      <option key={i + 1} value={i + 1}>T{i + 1}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">{t('seating.seat')}</label>
                  <select
                    className="input"
                    value={seatNumber}
                    onChange={(e) => setSeatNumber(parseInt(e.target.value, 10))}
                  >
                    {Array.from({ length: seatsPerTable }, (_, i) => (
                      <option key={i + 1} value={i + 1}>S{i + 1}</option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>

          <button onClick={handleAddRule} className="btn btn-primary">
            <Plus className="w-4 h-4 mr-2" />
            {t('seating.addRule')}
          </button>
        </div>

        {/* Existing rules */}
        <div className="space-y-2">
          {rules.length === 0 ? (
            <p className="text-gray-500 text-center py-4">{t('common.noData')}</p>
          ) : (
            rules.map(rule => (
              <div
                key={rule.id}
                className="flex items-center justify-between p-3 border rounded-lg"
              >
                <div>
                  {rule.type === 'exclusion' ? (
                    <span>
                      <span className="font-medium">{getStudentName(rule.studentId)}</span>
                      {' '}&harr;{' '}
                      <span className="font-medium">{getStudentName(rule.excludedStudentId!)}</span>
                      {' '}({t('seating.mustNotSitTogether')})
                    </span>
                  ) : (
                    <span>
                      <span className="font-medium">{getStudentName(rule.studentId)}</span>
                      {' '}&rarr;{' '}T{rule.tableNumber}:S{rule.seatNumber}
                      {' '}({t('seating.fixedSeat')})
                    </span>
                  )}
                </div>
                <button
                  onClick={() => handleDeleteRule(rule.id!)}
                  className="p-1 text-gray-500 hover:text-red-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </Modal>
  )
}
