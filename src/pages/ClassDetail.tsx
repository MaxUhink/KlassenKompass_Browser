import { useState, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Student, deleteClassWithData } from '../db'
import { useAppContext } from '../App'
import {
  Plus,
  Trash2,
  Edit,
  ArrowLeft,
  Upload,
  Download,
  FileDown
} from 'lucide-react'
import Modal from '../components/Modal'

export default function ClassDetail() {
  const { t } = useTranslation()
  const { id } = useParams()
  const navigate = useNavigate()
  const { setSelectedClassId } = useAppContext()
  const classId = parseInt(id!, 10)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [showStudentModal, setShowStudentModal] = useState(false)
  const [editingStudent, setEditingStudent] = useState<number | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null)
  const [deleteClassConfirm, setDeleteClassConfirm] = useState(false)
  const [formData, setFormData] = useState<Partial<Student>>({
    firstName: '',
    lastName: '',
    number: 0,
    gender: 'diverse',
    performanceLevel: 'medium'
  })

  const schoolClass = useLiveQuery(() => db.classes.get(classId), [classId])
  const students = useLiveQuery(
    () => db.students.where('classId').equals(classId).sortBy('number'),
    [classId]
  )

  const handleSubmitStudent = async (e: React.FormEvent) => {
    e.preventDefault()
    const now = new Date()

    if (editingStudent) {
      await db.students.update(editingStudent, {
        ...formData,
        updatedAt: now
      })
    } else {
      const nextNumber = students && students.length > 0
        ? Math.max(...students.map(s => s.number)) + 1
        : 1

      await db.students.add({
        classId,
        firstName: formData.firstName || '',
        lastName: formData.lastName || '',
        number: formData.number || nextNumber,
        gender: formData.gender || 'diverse',
        performanceLevel: formData.performanceLevel || 'medium',
        selectionWeight: 1,
        createdAt: now,
        updatedAt: now
      })
    }

    closeStudentModal()
  }

  const handleEditStudent = (student: Student) => {
    setFormData({
      firstName: student.firstName,
      lastName: student.lastName,
      number: student.number,
      gender: student.gender,
      performanceLevel: student.performanceLevel
    })
    setEditingStudent(student.id!)
    setShowStudentModal(true)
  }

  const handleDeleteStudent = async (id: number) => {
    await db.students.delete(id)
    setDeleteConfirm(null)
  }

  const handleDeleteClass = async () => {
    await deleteClassWithData(classId)
    setSelectedClassId(null)
    navigate('/classes')
  }

  const closeStudentModal = () => {
    setShowStudentModal(false)
    setEditingStudent(null)
    setFormData({
      firstName: '',
      lastName: '',
      number: 0,
      gender: 'diverse',
      performanceLevel: 'medium'
    })
  }

  const handleImportCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = async (event) => {
      const text = event.target?.result as string
      const lines = text.split('\n').filter(line => line.trim())
      const now = new Date()

      // Skip header row
      for (let i = 1; i < lines.length; i++) {
        const values = lines[i].split(',').map(v => v.trim().replace(/^"|"$/g, ''))
        if (values.length >= 2) {
          await db.students.add({
            classId,
            number: parseInt(values[0], 10) || i,
            firstName: values[1] || '',
            lastName: values[2] || '',
            gender: (values[3] as 'male' | 'female' | 'diverse') || 'diverse',
            performanceLevel: (values[4] as 'low' | 'medium' | 'high') || 'medium',
            selectionWeight: 1,
            createdAt: now,
            updatedAt: now
          })
        }
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  const handleExportCSV = () => {
    if (!students || !schoolClass) return

    const headers = ['Nummer', 'Vorname', 'Nachname', 'Geschlecht', 'Leistungsniveau']
    const rows = students.map(s => [
      s.number,
      s.firstName,
      s.lastName,
      s.gender,
      s.performanceLevel
    ])

    const csv = [headers, ...rows].map(row => row.join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${schoolClass.name}_schueler.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleDownloadTemplate = () => {
    const headers = ['Nummer', 'Vorname', 'Nachname', 'Geschlecht', 'Leistungsniveau']
    const example = ['1', 'Max', 'Mustermann', 'male', 'medium']
    const csv = [headers, example].map(row => row.join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'schueler_vorlage.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  if (!schoolClass) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-600">{t('common.loading')}</p>
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-4 mb-6">
        <button
          onClick={() => navigate('/classes')}
          className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900">{schoolClass.name}</h1>
          <p className="text-gray-500">{schoolClass.schoolYear}</p>
        </div>
        <button
          onClick={() => setDeleteClassConfirm(true)}
          className="btn btn-danger"
        >
          <Trash2 className="w-5 h-5 mr-2" />
          {t('classes.deleteClass')}
        </button>
      </div>

      {/* Actions */}
      <div className="card mb-6">
        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => setShowStudentModal(true)}
            className="btn btn-primary"
          >
            <Plus className="w-5 h-5 mr-2" />
            {t('classes.addStudent')}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={handleImportCSV}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="btn btn-secondary"
          >
            <Upload className="w-5 h-5 mr-2" />
            {t('classes.importCSV')}
          </button>
          <button
            onClick={handleExportCSV}
            className="btn btn-secondary"
            disabled={!students || students.length === 0}
          >
            <Download className="w-5 h-5 mr-2" />
            {t('classes.exportCSV')}
          </button>
          <button
            onClick={handleDownloadTemplate}
            className="btn btn-secondary"
          >
            <FileDown className="w-5 h-5 mr-2" />
            {t('classes.downloadTemplate')}
          </button>
        </div>
      </div>

      {/* Student List */}
      <div className="card">
        <h2 className="text-lg font-semibold mb-4">
          {t('classes.students')} ({students?.length || 0})
        </h2>

        {!students || students.length === 0 ? (
          <p className="text-gray-500 text-center py-8">{t('common.noData')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="text-left py-3 px-2 text-sm font-medium text-gray-500">
                    {t('classes.number')}
                  </th>
                  <th className="text-left py-3 px-2 text-sm font-medium text-gray-500">
                    {t('classes.firstName')}
                  </th>
                  <th className="text-left py-3 px-2 text-sm font-medium text-gray-500">
                    {t('classes.lastName')}
                  </th>
                  <th className="text-left py-3 px-2 text-sm font-medium text-gray-500">
                    {t('classes.gender')}
                  </th>
                  <th className="text-left py-3 px-2 text-sm font-medium text-gray-500">
                    {t('classes.performanceLevel')}
                  </th>
                  <th className="text-right py-3 px-2 text-sm font-medium text-gray-500">
                    {t('common.actions')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {students.map((student) => (
                  <tr key={student.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="py-3 px-2 font-medium">{student.number}</td>
                    <td className="py-3 px-2">{student.firstName}</td>
                    <td className="py-3 px-2">{student.lastName}</td>
                    <td className="py-3 px-2">
                      <span className={`inline-flex px-2 py-1 text-xs rounded-full ${
                        student.gender === 'male' ? 'bg-blue-100 text-blue-800' :
                        student.gender === 'female' ? 'bg-pink-100 text-pink-800' :
                        'bg-gray-100 text-gray-800'
                      }`}>
                        {t(`classes.${student.gender}`)}
                      </span>
                    </td>
                    <td className="py-3 px-2">
                      <span className={`inline-flex px-2 py-1 text-xs rounded-full ${
                        student.performanceLevel === 'high' ? 'bg-green-100 text-green-800' :
                        student.performanceLevel === 'low' ? 'bg-orange-100 text-orange-800' :
                        'bg-gray-100 text-gray-800'
                      }`}>
                        {t(`classes.${student.performanceLevel}`)}
                      </span>
                    </td>
                    <td className="py-3 px-2 text-right">
                      <button
                        onClick={() => handleEditStudent(student)}
                        className="p-1 text-gray-500 hover:text-gray-700"
                        title={t('common.edit')}
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setDeleteConfirm(student.id!)}
                        className="p-1 text-gray-500 hover:text-red-600 ml-2"
                        title={t('common.delete')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Student Modal */}
      <Modal
        isOpen={showStudentModal}
        onClose={closeStudentModal}
        title={editingStudent ? t('classes.editStudent') : t('classes.addStudent')}
      >
        <form onSubmit={handleSubmitStudent}>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">{t('classes.number')}</label>
                <input
                  type="number"
                  className="input"
                  value={formData.number || ''}
                  onChange={(e) => setFormData({ ...formData, number: parseInt(e.target.value, 10) || 0 })}
                  min="1"
                />
              </div>
              <div>
                <label className="label">{t('classes.gender')}</label>
                <select
                  className="input"
                  value={formData.gender}
                  onChange={(e) => setFormData({ ...formData, gender: e.target.value as 'male' | 'female' | 'diverse' })}
                >
                  <option value="male">{t('classes.male')}</option>
                  <option value="female">{t('classes.female')}</option>
                  <option value="diverse">{t('classes.diverse')}</option>
                </select>
              </div>
            </div>
            <div>
              <label className="label">{t('classes.firstName')}</label>
              <input
                type="text"
                className="input"
                value={formData.firstName}
                onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                autoFocus
                required
              />
            </div>
            <div>
              <label className="label">{t('classes.lastName')}</label>
              <input
                type="text"
                className="input"
                value={formData.lastName}
                onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
              />
            </div>
            <div>
              <label className="label">{t('classes.performanceLevel')}</label>
              <select
                className="input"
                value={formData.performanceLevel}
                onChange={(e) => setFormData({ ...formData, performanceLevel: e.target.value as 'low' | 'medium' | 'high' })}
              >
                <option value="low">{t('classes.low')}</option>
                <option value="medium">{t('classes.medium')}</option>
                <option value="high">{t('classes.high')}</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-3 mt-6">
            <button type="button" onClick={closeStudentModal} className="btn btn-secondary">
              {t('common.cancel')}
            </button>
            <button type="submit" className="btn btn-primary">
              {t('common.save')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Student Confirmation */}
      <Modal
        isOpen={deleteConfirm !== null}
        onClose={() => setDeleteConfirm(null)}
        title={t('classes.deleteStudent')}
      >
        <p className="text-gray-600 mb-6">{t('classes.confirmDeleteStudent')}</p>
        <div className="flex justify-end gap-3">
          <button onClick={() => setDeleteConfirm(null)} className="btn btn-secondary">
            {t('common.cancel')}
          </button>
          <button
            onClick={() => deleteConfirm && handleDeleteStudent(deleteConfirm)}
            className="btn btn-danger"
          >
            {t('common.delete')}
          </button>
        </div>
      </Modal>

      {/* Delete Class Confirmation */}
      <Modal
        isOpen={deleteClassConfirm}
        onClose={() => setDeleteClassConfirm(false)}
        title={t('classes.deleteClass')}
      >
        <p className="text-gray-600 mb-6">{t('classes.confirmDelete')}</p>
        <div className="flex justify-end gap-3">
          <button onClick={() => setDeleteClassConfirm(false)} className="btn btn-secondary">
            {t('common.cancel')}
          </button>
          <button onClick={handleDeleteClass} className="btn btn-danger">
            {t('common.delete')}
          </button>
        </div>
      </Modal>
    </div>
  )
}
