import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, deleteClassWithData } from '../db'
import { Plus, Trash2, Edit, Users, ChevronRight } from 'lucide-react'
import Modal from '../components/Modal'

export default function Classes() {
  const { t } = useTranslation()
  const [showAddModal, setShowAddModal] = useState(false)
  const [editingClass, setEditingClass] = useState<number | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null)
  const [formData, setFormData] = useState({ name: '', schoolYear: '' })

  const classes = useLiveQuery(() => db.classes.toArray())

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.name.trim()) return

    const now = new Date()

    if (editingClass) {
      await db.classes.update(editingClass, {
        name: formData.name.trim(),
        schoolYear: formData.schoolYear.trim(),
        updatedAt: now
      })
      setEditingClass(null)
    } else {
      await db.classes.add({
        name: formData.name.trim(),
        schoolYear: formData.schoolYear.trim(),
        createdAt: now,
        updatedAt: now
      })
    }

    setFormData({ name: '', schoolYear: '' })
    setShowAddModal(false)
  }

  const handleEdit = (cls: { id?: number; name: string; schoolYear: string }) => {
    setFormData({ name: cls.name, schoolYear: cls.schoolYear })
    setEditingClass(cls.id!)
    setShowAddModal(true)
  }

  const handleDelete = async (id: number) => {
    await deleteClassWithData(id)
    setDeleteConfirm(null)
  }

  const closeModal = () => {
    setShowAddModal(false)
    setEditingClass(null)
    setFormData({ name: '', schoolYear: '' })
  }

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">{t('classes.title')}</h1>
        <button
          onClick={() => setShowAddModal(true)}
          className="btn btn-primary"
        >
          <Plus className="w-5 h-5 mr-2" />
          {t('classes.addClass')}
        </button>
      </div>

      {!classes || classes.length === 0 ? (
        <div className="card text-center py-12">
          <Users className="w-16 h-16 mx-auto text-gray-400 mb-4" />
          <p className="text-gray-600 mb-4">{t('home.noClasses')}</p>
          <button
            onClick={() => setShowAddModal(true)}
            className="btn btn-primary"
          >
            <Plus className="w-5 h-5 mr-2" />
            {t('home.createFirst')}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {classes.map((cls) => (
            <ClassCard
              key={cls.id}
              cls={cls}
              onEdit={() => handleEdit(cls)}
              onDelete={() => setDeleteConfirm(cls.id!)}
            />
          ))}
        </div>
      )}

      {/* Add/Edit Modal */}
      <Modal
        isOpen={showAddModal}
        onClose={closeModal}
        title={editingClass ? t('classes.editClass') : t('classes.addClass')}
      >
        <form onSubmit={handleSubmit}>
          <div className="space-y-4">
            <div>
              <label className="label">{t('classes.className')}</label>
              <input
                type="text"
                className="input"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="z.B. 5a, 10B, Math-LK"
                autoFocus
                required
              />
            </div>
            <div>
              <label className="label">{t('classes.schoolYear')}</label>
              <input
                type="text"
                className="input"
                value={formData.schoolYear}
                onChange={(e) => setFormData({ ...formData, schoolYear: e.target.value })}
                placeholder="z.B. 2024/25"
              />
            </div>
          </div>
          <div className="flex justify-end gap-3 mt-6">
            <button type="button" onClick={closeModal} className="btn btn-secondary">
              {t('common.cancel')}
            </button>
            <button type="submit" className="btn btn-primary">
              {t('common.save')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={deleteConfirm !== null}
        onClose={() => setDeleteConfirm(null)}
        title={t('classes.deleteClass')}
      >
        <p className="text-gray-600 mb-6">{t('classes.confirmDelete')}</p>
        <div className="flex justify-end gap-3">
          <button
            onClick={() => setDeleteConfirm(null)}
            className="btn btn-secondary"
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={() => deleteConfirm && handleDelete(deleteConfirm)}
            className="btn btn-danger"
          >
            {t('common.delete')}
          </button>
        </div>
      </Modal>
    </div>
  )
}

interface ClassCardProps {
  cls: { id?: number; name: string; schoolYear: string }
  onEdit: () => void
  onDelete: () => void
}

function ClassCard({ cls, onEdit, onDelete }: ClassCardProps) {
  const { t } = useTranslation()
  const studentCount = useLiveQuery(
    () => cls.id ? db.students.where('classId').equals(cls.id).count() : 0,
    [cls.id]
  )

  return (
    <div className="card flex items-center gap-4">
      <div className="flex-1">
        <Link
          to={`/classes/${cls.id}`}
          className="font-semibold text-gray-900 hover:text-primary-600"
        >
          {cls.name}
        </Link>
        <p className="text-sm text-gray-500">{cls.schoolYear}</p>
      </div>
      <div className="text-right mr-4">
        <p className="text-lg font-semibold text-gray-900">{studentCount}</p>
        <p className="text-xs text-gray-500">{t('classes.students')}</p>
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={onEdit}
          className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg"
          title={t('common.edit')}
        >
          <Edit className="w-5 h-5" />
        </button>
        <button
          onClick={onDelete}
          className="p-2 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg"
          title={t('common.delete')}
        >
          <Trash2 className="w-5 h-5" />
        </button>
        <Link
          to={`/classes/${cls.id}`}
          className="p-2 text-gray-500 hover:text-primary-600 hover:bg-primary-50 rounded-lg"
        >
          <ChevronRight className="w-5 h-5" />
        </Link>
      </div>
    </div>
  )
}
