import { useState, useEffect, useRef, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Music,
  Bell
} from 'lucide-react'

type SocialForm = 'EA' | 'PA' | 'GA' | 'UG' | 'SG'
type EndSignal = 'bell' | 'gong' | 'melody'

export default function Timer() {
  const { t } = useTranslation()

  const [totalSeconds, setTotalSeconds] = useState(300) // 5 minutes default
  const [remainingSeconds, setRemainingSeconds] = useState(300)
  const [isRunning, setIsRunning] = useState(false)
  const [socialForm, setSocialForm] = useState<SocialForm>('EA')
  const [endSignal, setEndSignal] = useState<EndSignal>('bell')
  const [backgroundMusic, setBackgroundMusic] = useState(false)
  const [inputMinutes, setInputMinutes] = useState(5)
  const [inputSeconds, setInputSeconds] = useState(0)

  const intervalRef = useRef<number | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)

  const socialForms: { value: SocialForm; color: string }[] = [
    { value: 'EA', color: 'bg-blue-500' },
    { value: 'PA', color: 'bg-green-500' },
    { value: 'GA', color: 'bg-purple-500' },
    { value: 'UG', color: 'bg-orange-500' },
    { value: 'SG', color: 'bg-pink-500' }
  ]

  const playEndSignal = useCallback(() => {
    if (!audioContextRef.current) {
      audioContextRef.current = new AudioContext()
    }

    const ctx = audioContextRef.current
    const oscillator = ctx.createOscillator()
    const gainNode = ctx.createGain()

    oscillator.connect(gainNode)
    gainNode.connect(ctx.destination)

    switch (endSignal) {
      case 'bell':
        oscillator.frequency.setValueAtTime(800, ctx.currentTime)
        oscillator.type = 'sine'
        gainNode.gain.setValueAtTime(0.5, ctx.currentTime)
        gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 1)
        oscillator.start(ctx.currentTime)
        oscillator.stop(ctx.currentTime + 1)
        break
      case 'gong':
        oscillator.frequency.setValueAtTime(150, ctx.currentTime)
        oscillator.type = 'triangle'
        gainNode.gain.setValueAtTime(0.7, ctx.currentTime)
        gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 3)
        oscillator.start(ctx.currentTime)
        oscillator.stop(ctx.currentTime + 3)
        break
      case 'melody':
        const notes = [523, 659, 784, 1047]
        notes.forEach((freq, i) => {
          const osc = ctx.createOscillator()
          const gain = ctx.createGain()
          osc.connect(gain)
          gain.connect(ctx.destination)
          osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.2)
          osc.type = 'sine'
          gain.gain.setValueAtTime(0.3, ctx.currentTime + i * 0.2)
          gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + i * 0.2 + 0.4)
          osc.start(ctx.currentTime + i * 0.2)
          osc.stop(ctx.currentTime + i * 0.2 + 0.4)
        })
        break
    }
  }, [endSignal])

  useEffect(() => {
    if (isRunning && remainingSeconds > 0) {
      intervalRef.current = window.setInterval(() => {
        setRemainingSeconds((prev) => {
          if (prev <= 1) {
            setIsRunning(false)
            playEndSignal()
            return 0
          }
          return prev - 1
        })
      }, 1000)
    } else {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
      }
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
      }
    }
  }, [isRunning, playEndSignal])

  const handleStart = () => {
    if (remainingSeconds === 0) {
      handleReset()
    }
    setIsRunning(true)
  }

  const handlePause = () => {
    setIsRunning(false)
  }

  const handleReset = () => {
    setIsRunning(false)
    const newTotal = inputMinutes * 60 + inputSeconds
    setTotalSeconds(newTotal)
    setRemainingSeconds(newTotal)
  }

  const handleTimeChange = (minutes: number, seconds: number) => {
    const newMinutes = Math.max(0, Math.min(99, minutes))
    const newSeconds = Math.max(0, Math.min(59, seconds))
    setInputMinutes(newMinutes)
    setInputSeconds(newSeconds)

    if (!isRunning) {
      const newTotal = newMinutes * 60 + newSeconds
      setTotalSeconds(newTotal)
      setRemainingSeconds(newTotal)
    }
  }

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }

  const progress = totalSeconds > 0 ? (remainingSeconds / totalSeconds) * 100 : 0
  const circumference = 2 * Math.PI * 140
  const strokeDashoffset = circumference - (progress / 100) * circumference

  const currentSocialForm = socialForms.find(f => f.value === socialForm)

  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold text-gray-900 mb-6 text-center">
        {t('timer.title')}
      </h1>

      {/* Timer Circle */}
      <div className="flex justify-center mb-8">
        <div className="relative">
          <svg width="320" height="320" className="transform -rotate-90">
            {/* Background circle */}
            <circle
              cx="160"
              cy="160"
              r="140"
              stroke="#e5e7eb"
              strokeWidth="12"
              fill="none"
            />
            {/* Progress circle */}
            <circle
              cx="160"
              cy="160"
              r="140"
              stroke={remainingSeconds <= 30 ? '#ef4444' : '#3b82f6'}
              strokeWidth="12"
              fill="none"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              className="transition-all duration-1000 ease-linear"
            />
          </svg>

          {/* Center content */}
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            {/* Remaining time */}
            <div
              className={`text-5xl font-bold mb-2 ${
                remainingSeconds <= 30 ? 'text-red-500' : 'text-gray-900'
              }`}
            >
              {formatTime(remainingSeconds)}
            </div>

            {/* Social form badge */}
            <div
              className={`${currentSocialForm?.color} text-white px-4 py-2 rounded-full text-lg font-medium`}
            >
              {t(`timer.${socialForm}`)}
            </div>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="flex justify-center gap-4 mb-8">
        {!isRunning ? (
          <button
            onClick={handleStart}
            className="btn btn-primary text-lg px-8 py-3"
          >
            <Play className="w-6 h-6 mr-2" />
            {remainingSeconds === 0 ? t('timer.reset') : t('timer.start')}
          </button>
        ) : (
          <button
            onClick={handlePause}
            className="btn btn-secondary text-lg px-8 py-3"
          >
            <Pause className="w-6 h-6 mr-2" />
            {t('timer.pause')}
          </button>
        )}
        <button
          onClick={handleReset}
          className="btn btn-secondary text-lg px-8 py-3"
        >
          <RotateCcw className="w-6 h-6 mr-2" />
          {t('timer.reset')}
        </button>
      </div>

      {/* Settings */}
      <div className="card">
        {/* Time input */}
        <div className="mb-6">
          <label className="label">{t('common.time')}</label>
          <div className="flex items-center gap-4">
            <div className="flex-1">
              <label className="text-xs text-gray-500">{t('timer.minutes')}</label>
              <input
                type="range"
                min="0"
                max="60"
                value={inputMinutes}
                onChange={(e) => handleTimeChange(parseInt(e.target.value, 10), inputSeconds)}
                className="w-full"
                disabled={isRunning}
              />
              <input
                type="number"
                value={inputMinutes}
                onChange={(e) => handleTimeChange(parseInt(e.target.value, 10) || 0, inputSeconds)}
                className="input mt-1"
                min="0"
                max="99"
                disabled={isRunning}
              />
            </div>
            <span className="text-2xl font-bold">:</span>
            <div className="flex-1">
              <label className="text-xs text-gray-500">{t('timer.seconds')}</label>
              <input
                type="range"
                min="0"
                max="59"
                value={inputSeconds}
                onChange={(e) => handleTimeChange(inputMinutes, parseInt(e.target.value, 10))}
                className="w-full"
                disabled={isRunning}
              />
              <input
                type="number"
                value={inputSeconds}
                onChange={(e) => handleTimeChange(inputMinutes, parseInt(e.target.value, 10) || 0)}
                className="input mt-1"
                min="0"
                max="59"
                disabled={isRunning}
              />
            </div>
          </div>

          {/* Quick time presets */}
          <div className="flex flex-wrap gap-2 mt-4">
            {[1, 2, 3, 5, 10, 15, 20, 30].map((mins) => (
              <button
                key={mins}
                onClick={() => handleTimeChange(mins, 0)}
                disabled={isRunning}
                className={`px-3 py-1 rounded-full text-sm font-medium transition-colors ${
                  inputMinutes === mins && inputSeconds === 0
                    ? 'bg-primary-100 text-primary-700'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                } disabled:opacity-50`}
              >
                {mins} min
              </button>
            ))}
          </div>
        </div>

        {/* Social form selection */}
        <div className="mb-6">
          <label className="label">{t('timer.socialForm')}</label>
          <div className="flex flex-wrap gap-2">
            {socialForms.map((form) => (
              <button
                key={form.value}
                onClick={() => setSocialForm(form.value)}
                className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                  socialForm === form.value
                    ? `${form.color} text-white`
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                {t(`timer.${form.value}`)}
              </button>
            ))}
          </div>
        </div>

        {/* End signal selection */}
        <div className="mb-6">
          <label className="label">{t('timer.endSignal')}</label>
          <div className="flex gap-2">
            {(['bell', 'gong', 'melody'] as EndSignal[]).map((signal) => (
              <button
                key={signal}
                onClick={() => setEndSignal(signal)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
                  endSignal === signal
                    ? 'bg-primary-100 text-primary-700'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                <Bell className="w-4 h-4" />
                {t(`timer.signal${signal === 'bell' ? '1' : signal === 'gong' ? '2' : '3'}`)}
              </button>
            ))}
            <button
              onClick={playEndSignal}
              className="btn btn-secondary btn-sm ml-auto"
            >
              <Volume2 className="w-4 h-4 mr-1" />
              Test
            </button>
          </div>
        </div>

        {/* Background music toggle */}
        <div>
          <label className="label">{t('timer.backgroundMusic')}</label>
          <button
            onClick={() => setBackgroundMusic(!backgroundMusic)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
              backgroundMusic
                ? 'bg-green-100 text-green-700'
                : 'bg-gray-100 text-gray-700'
            }`}
          >
            {backgroundMusic ? (
              <>
                <Music className="w-4 h-4" />
                {t('timer.musicOn')}
              </>
            ) : (
              <>
                <VolumeX className="w-4 h-4" />
                {t('timer.musicOff')}
              </>
            )}
          </button>
          {backgroundMusic && (
            <p className="text-xs text-gray-500 mt-2">
              Hintergrundmusik-Integration (Coming Soon)
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
