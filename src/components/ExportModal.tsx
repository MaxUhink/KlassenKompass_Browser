import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { FileText, Image, FileJson, FileSpreadsheet, Download, LucideIcon } from 'lucide-react'
import Modal from './Modal'

type ExportFormat = 'pdf' | 'jpeg' | 'json' | 'csv'

interface ExportModalProps {
  isOpen: boolean
  onClose: () => void
  onExport: (format: ExportFormat) => void
  formats: ExportFormat[]
}

export default function ExportModal({
  isOpen,
  onClose,
  onExport,
  formats
}: ExportModalProps) {
  const { t } = useTranslation()
  const [selectedFormat, setSelectedFormat] = useState<ExportFormat>(formats[0])

  useEffect(() => {
    if (formats.length > 0 && !formats.includes(selectedFormat)) {
      setSelectedFormat(formats[0])
    }
  }, [formats, selectedFormat])

  const formatConfig: Record<ExportFormat, { icon: LucideIcon; label: string }> = {
    pdf: { icon: FileText, label: 'PDF' },
    jpeg: { icon: Image, label: 'JPEG' },
    json: { icon: FileJson, label: 'JSON' },
    csv: { icon: FileSpreadsheet, label: 'CSV' }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('export.title')}>
      <div className="space-y-4">
        <div>
          <label className="label">{t('export.format')}</label>
          <div className="grid grid-cols-2 gap-2">
            {formats.map((format) => {
              const config = formatConfig[format]
              const Icon = config.icon
              return (
                <button
                  key={format}
                  onClick={() => setSelectedFormat(format)}
                  className={`flex items-center gap-3 p-3 rounded-lg border-2 transition-all ${
                    selectedFormat === format
                      ? 'border-primary-500 bg-primary-50'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="font-medium">{config.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex justify-end gap-3">
          <button onClick={onClose} className="btn btn-secondary">
            {t('common.cancel')}
          </button>
          <button
            onClick={() => onExport(selectedFormat)}
            className="btn btn-primary"
          >
            <Download className="w-5 h-5 mr-2" />
            {t('export.download')}
          </button>
        </div>
      </div>
    </Modal>
  )
}
