import { useState, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type StudentGroup } from '../db'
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
  AlertCircle,
  Edit
} from 'lucide-react'
import Modal from '../components/Modal'
import ExportModal from '../components/ExportModal'
import html2canvas from 'html2canvas'
import jsPDF from 'jspdf'

type GenerationMode = 'manual' | 'byCount' | 'bySize' | 'byPerformance'

export default function Groups() {
  const { t } = useTranslation()
  const { selectedClassId } = useAppContext()
  const groupsRef = useRef<HTMLDivElement>(null)

  const [mode, setMode] = useState<GenerationMode>('byCount')
  const [numberOfGroups, setNumberOfGroups] = useState(4)
  const [groupSize, setGroupSize] = useState(4)
  const [useRules, setUseRules] = useState(true)
  const [generatedGroups, setGeneratedGroups] = useState<{ name: string; memberIds: number[] }[]>([])
  const [showSaveModal, setShowSaveModal] = useState(false)
  const [showLoadModal, setShowLoadModal] = useState(false)
  const [showExportModal, setShowExportModal] = useState(false)
  const [viewMode, setViewMode] = useState<'teacher' | 'student'>('teacher')
  const [groupSetName, setGroupSetName] = useState('')
  const [editingGroupIndex, setEditingGroupIndex] = useState<number | null>(null)

  const students = useLiveQuery(
    () => selectedClassId ? db.students.where('classId').equals(selectedClassId).sortBy('number') : [],
    [selectedClassId]
  )

  const rules = useLiveQuery(
    () => selectedClassId ? db.seatingRules.where('classId').equals(selectedClassId).toArray() : [],
    [selectedClassId]
  )

  const savedGroupSets = useLiveQuery(
    () => selectedClassId ? db.groupSets.where('classId').equals(selectedClassId).reverse().sortBy('createdAt') : [],
    [selectedClassId]
  )

  const generateGroups = () => {
    if (!students || students.length === 0) return

    let availableStudents = [...students]
    const exclusionRules = useRules ? (rules?.filter(r => r.type === 'exclusion') || []) : []
    const newGroups: { name: string; memberIds: number[] }[] = []

    // Determine number of groups
    let targetGroupCount: number
    if (mode === 'byCount') {
      targetGroupCount = numberOfGroups
    } else if (mode === 'bySize') {
      targetGroupCount = Math.ceil(availableStudents.length / groupSize)
    } else {
      // byPerformance: 3 groups (high, medium, low)
      targetGroupCount = 3
    }

    // Initialize empty groups
    for (let i = 0; i < targetGroupCount; i++) {
      const groupName = mode === 'byPerformance'
        ? ['Leistungsgruppe Hoch', 'Leistungsgruppe Mittel', 'Leistungsgruppe Niedrig'][i] || `Gruppe ${i + 1}`
        : `Gruppe ${i + 1}`
      newGroups.push({ name: groupName, memberIds: [] })
    }

    if (mode === 'byPerformance') {
      // Sort by performance level
      const high = availableStudents.filter(s => s.performanceLevel === 'high')
      const medium = availableStudents.filter(s => s.performanceLevel === 'medium')
      const low = availableStudents.filter(s => s.performanceLevel === 'low')

      newGroups[0].memberIds = shuffleArray(high).map(s => s.id!)
      newGroups[1].memberIds = shuffleArray(medium).map(s => s.id!)
      newGroups[2].memberIds = shuffleArray(low).map(s => s.id!)
    } else {
      // Shuffle students
      availableStudents = shuffleArray(availableStudents)

      // Distribute students to groups
      let groupIndex = 0
      for (const student of availableStudents) {
        // Check exclusion rules
        let targetGroup = groupIndex
        let attempts = 0

        while (attempts < targetGroupCount) {
          const groupMembers = newGroups[targetGroup].memberIds
          const hasExcludedMember = groupMembers.some(memberId =>
            exclusionRules.some(r =>
              (r.studentId === student.id && r.excludedStudentId === memberId) ||
              (r.excludedStudentId === student.id && r.studentId === memberId)
            )
          )

          if (!hasExcludedMember) {
            break
          }

          targetGroup = (targetGroup + 1) % targetGroupCount
          attempts++
        }

        newGroups[targetGroup].memberIds.push(student.id!)
        groupIndex = (groupIndex + 1) % targetGroupCount
      }
    }

    setGeneratedGroups(newGroups)
  }

  const shuffleArray = <T,>(array: T[]): T[] => {
    const newArray = [...array]
    for (let i = newArray.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [newArray[i], newArray[j]] = [newArray[j], newArray[i]]
    }
    return newArray
  }

  const handleSaveGroups = async () => {
    if (!selectedClassId || !groupSetName.trim() || generatedGroups.length === 0) return

    const groupIds: number[] = []

    for (const group of generatedGroups) {
      const id = await db.groups.add({
        classId: selectedClassId,
        name: group.name,
        memberIds: group.memberIds,
        createdAt: new Date()
      })
      groupIds.push(id as number)
    }

    await db.groupSets.add({
      classId: selectedClassId,
      name: groupSetName.trim(),
      groupIds,
      mode,
      createdAt: new Date()
    })

    setGroupSetName('')
    setShowSaveModal(false)
  }

  const handleLoadGroupSet = async (groupSetId: number) => {
    const groupSet = await db.groupSets.get(groupSetId)
    if (!groupSet) return

    const groups = await Promise.all(
      groupSet.groupIds.map(id => db.groups.get(id))
    )

    setGeneratedGroups(
      groups
        .filter((g): g is StudentGroup => g !== undefined)
        .map(g => ({ name: g.name, memberIds: g.memberIds }))
    )
    setShowLoadModal(false)
  }

  const handleDeleteGroupSet = async (groupSetId: number) => {
    const groupSet = await db.groupSets.get(groupSetId)
    if (!groupSet) return

    await Promise.all(groupSet.groupIds.map(id => db.groups.delete(id)))
    await db.groupSets.delete(groupSetId)
  }

  const handleAddManualGroup = () => {
    setGeneratedGroups([...generatedGroups, { name: `Gruppe ${generatedGroups.length + 1}`, memberIds: [] }])
  }

  const handleRemoveGroup = (index: number) => {
    const newGroups = [...generatedGroups]
    newGroups.splice(index, 1)
    setGeneratedGroups(newGroups)
  }

  const handleToggleStudentInGroup = (groupIndex: number, studentId: number) => {
    const newGroups = [...generatedGroups]

    // Remove from all groups first
    for (const group of newGroups) {
      group.memberIds = group.memberIds.filter(id => id !== studentId)
    }

    // Add to target group
    newGroups[groupIndex].memberIds.push(studentId)
    setGeneratedGroups(newGroups)
  }

  const getStudentById = (id: number) => students?.find(s => s.id === id)

  const getUnassignedStudents = () => {
    const assignedIds = new Set(generatedGroups.flatMap(g => g.memberIds))
    return students?.filter(s => !assignedIds.has(s.id!)) || []
  }

  const handleExport = async (format: 'pdf' | 'jpeg' | 'json' | 'csv') => {
    if (!groupsRef.current || !selectedClassId) return

    const schoolClass = await db.classes.get(selectedClassId)

    if (format === 'json') {
      const data = {
        className: schoolClass?.name,
        date: new Date().toISOString(),
        groups: generatedGroups.map(g => ({
          name: g.name,
          members: g.memberIds.map(id => getStudentById(id))
        }))
      }
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `gruppen_${schoolClass?.name || 'export'}.json`
      link.click()
      URL.revokeObjectURL(url)
    } else if (format === 'csv') {
      const rows: string[] = ['Gruppe,Nummer,Vorname,Nachname']
      for (const group of generatedGroups) {
        for (const memberId of group.memberIds) {
          const student = getStudentById(memberId)
          if (student) {
            rows.push(`"${group.name}",${student.number},"${student.firstName}","${student.lastName}"`)
          }
        }
      }
      const csv = rows.join('\n')
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `gruppen_${schoolClass?.name || 'export'}.csv`
      link.click()
      URL.revokeObjectURL(url)
    } else {
      const canvas = await html2canvas(groupsRef.current, {
        scale: 2,
        backgroundColor: '#ffffff'
      })

      if (format === 'jpeg') {
        const url = canvas.toDataURL('image/jpeg', 0.95)
        const link = document.createElement('a')
        link.href = url
        link.download = `gruppen_${schoolClass?.name || 'export'}.jpg`
        link.click()
      } else {
        const pdf = new jsPDF({
          orientation: canvas.width > canvas.height ? 'landscape' : 'portrait',
          unit: 'px',
          format: [canvas.width, canvas.height]
        })
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, canvas.width, canvas.height)
        pdf.save(`gruppen_${schoolClass?.name || 'export'}.pdf`)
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
        <h1 className="text-2xl font-bold text-gray-900">{t('groups.title')}</h1>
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
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
          <div>
            <label className="label">{t('groups.mode')}</label>
            <select
              className="input"
              value={mode}
              onChange={(e) => setMode(e.target.value as GenerationMode)}
            >
              <option value="byCount">{t('groups.byCount')}</option>
              <option value="bySize">{t('groups.bySize')}</option>
              <option value="byPerformance">{t('groups.byPerformance')}</option>
              <option value="manual">{t('groups.manual')}</option>
            </select>
          </div>

          {mode === 'byCount' && (
            <div>
              <label className="label">{t('groups.numberOfGroups')}</label>
              <input
                type="number"
                className="input"
                value={numberOfGroups}
                onChange={(e) => setNumberOfGroups(Math.max(1, parseInt(e.target.value, 10) || 1))}
                min="1"
                max="20"
              />
            </div>
          )}

          {mode === 'bySize' && (
            <div>
              <label className="label">{t('groups.groupSize')}</label>
              <input
                type="number"
                className="input"
                value={groupSize}
                onChange={(e) => setGroupSize(Math.max(1, parseInt(e.target.value, 10) || 1))}
                min="1"
                max="10"
              />
            </div>
          )}

          <div className="flex items-end">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={useRules}
                onChange={(e) => setUseRules(e.target.checked)}
                className="w-4 h-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
              />
              <span className="text-sm">{t('groups.useRules')}</span>
            </label>
          </div>

          <div className="flex items-end">
            {mode === 'manual' ? (
              <button onClick={handleAddManualGroup} className="btn btn-primary w-full">
                <Plus className="w-5 h-5 mr-2" />
                {t('groups.addGroup')}
              </button>
            ) : (
              <button onClick={generateGroups} className="btn btn-primary w-full">
                <Shuffle className="w-5 h-5 mr-2" />
                {t('groups.generate')}
              </button>
            )}
          </div>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => setShowSaveModal(true)}
            className="btn btn-secondary"
            disabled={generatedGroups.length === 0}
          >
            <Save className="w-5 h-5 mr-2" />
            {t('seating.savePlan')}
          </button>
          <button onClick={() => setShowLoadModal(true)} className="btn btn-secondary">
            {t('seating.loadPlan')} ({savedGroupSets?.length || 0})
          </button>
        </div>
      </div>

      {/* Groups Display */}
      <div ref={groupsRef} className="card bg-gray-50 p-6">
        {generatedGroups.length === 0 ? (
          <div className="text-center py-12">
            <Users className="w-16 h-16 mx-auto text-gray-400 mb-4" />
            <p className="text-gray-600">{t('groups.noGroups')}</p>
          </div>
        ) : (
          <>
            {/* Unassigned students (for manual mode) */}
            {mode === 'manual' && getUnassignedStudents().length > 0 && (
              <div className="mb-6 p-4 bg-orange-50 border border-orange-200 rounded-lg">
                <p className="text-sm font-medium text-orange-800 mb-2">
                  Nicht zugewiesen ({getUnassignedStudents().length})
                </p>
                <div className="flex flex-wrap gap-2">
                  {getUnassignedStudents().map(student => (
                    <span
                      key={student.id}
                      className="px-2 py-1 bg-white rounded text-sm border border-orange-200"
                    >
                      {student.number}. {student.firstName}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {generatedGroups.map((group, index) => (
                <div key={index} className="bg-white border border-gray-200 rounded-lg p-4">
                  <div className="flex items-center justify-between mb-3">
                    {editingGroupIndex === index ? (
                      <input
                        type="text"
                        className="input text-sm"
                        value={group.name}
                        onChange={(e) => {
                          const newGroups = [...generatedGroups]
                          newGroups[index].name = e.target.value
                          setGeneratedGroups(newGroups)
                        }}
                        onBlur={() => setEditingGroupIndex(null)}
                        onKeyDown={(e) => e.key === 'Enter' && setEditingGroupIndex(null)}
                        autoFocus
                      />
                    ) : (
                      <h3 className="font-semibold text-gray-900">{group.name}</h3>
                    )}
                    <div className="flex gap-1">
                      <button
                        onClick={() => setEditingGroupIndex(index)}
                        className="p-1 text-gray-500 hover:text-gray-700"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleRemoveGroup(index)}
                        className="p-1 text-gray-500 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {group.memberIds.map((memberId, memberIndex) => {
                      const student = getStudentById(memberId)
                      if (!student) return null

                      return (
                        <div
                          key={memberId}
                          className="flex items-center justify-between p-2 bg-gray-50 rounded"
                        >
                          <span className="text-sm">
                            {viewMode === 'teacher' ? (
                              <>
                                <span className="font-medium">{student.number}.</span>{' '}
                                {student.firstName} {student.lastName}
                              </>
                            ) : (
                              <>
                                <span className="font-medium">{student.number}.</span>{' '}
                                {student.firstName}
                              </>
                            )}
                          </span>
                          {mode === 'manual' && (
                            <button
                              onClick={() => {
                                const newGroups = [...generatedGroups]
                                newGroups[index].memberIds.splice(memberIndex, 1)
                                setGeneratedGroups(newGroups)
                              }}
                              className="p-1 text-gray-400 hover:text-red-500"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )
                    })}

                    {group.memberIds.length === 0 && (
                      <p className="text-sm text-gray-400 text-center py-2">
                        Keine Mitglieder
                      </p>
                    )}
                  </div>

                  <p className="mt-3 text-xs text-gray-500 text-right">
                    {group.memberIds.length} {t('groups.members')}
                  </p>

                  {/* Add student dropdown for manual mode */}
                  {mode === 'manual' && getUnassignedStudents().length > 0 && (
                    <select
                      className="input mt-2 text-sm"
                      value=""
                      onChange={(e) => {
                        if (e.target.value) {
                          handleToggleStudentInGroup(index, parseInt(e.target.value, 10))
                        }
                      }}
                    >
                      <option value="">+ Hinzufügen...</option>
                      {getUnassignedStudents().map(s => (
                        <option key={s.id} value={s.id}>
                          {s.number}. {s.firstName} {s.lastName}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Info */}
      <div className="mt-4 text-sm text-gray-500">
        {t('groups.numberOfGroups')}: {generatedGroups.length} | {t('classes.students')}: {students?.length || 0}
      </div>

      {/* Save Modal */}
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
              value={groupSetName}
              onChange={(e) => setGroupSetName(e.target.value)}
              placeholder="z.B. Projektgruppen Q1"
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-3">
            <button onClick={() => setShowSaveModal(false)} className="btn btn-secondary">
              {t('common.cancel')}
            </button>
            <button
              onClick={handleSaveGroups}
              className="btn btn-primary"
              disabled={!groupSetName.trim()}
            >
              {t('common.save')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Load Modal */}
      <Modal
        isOpen={showLoadModal}
        onClose={() => setShowLoadModal(false)}
        title={t('groups.savedGroups')}
        size="lg"
      >
        {!savedGroupSets || savedGroupSets.length === 0 ? (
          <p className="text-gray-500 text-center py-8">{t('common.noData')}</p>
        ) : (
          <div className="space-y-3 max-h-96 overflow-y-auto">
            {savedGroupSets.map((groupSet) => (
              <div
                key={groupSet.id}
                className="flex items-center justify-between p-3 border rounded-lg hover:bg-gray-50"
              >
                <div>
                  <p className="font-medium">{groupSet.name}</p>
                  <p className="text-sm text-gray-500">
                    {groupSet.groupIds.length} Gruppen | {t(`groups.${groupSet.mode}`)} |{' '}
                    {new Date(groupSet.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleLoadGroupSet(groupSet.id!)}
                    className="btn btn-primary btn-sm"
                  >
                    {t('seating.loadPlan')}
                  </button>
                  <button
                    onClick={() => handleDeleteGroupSet(groupSet.id!)}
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
        formats={['pdf', 'jpeg', 'json', 'csv']}
      />
    </div>
  )
}
