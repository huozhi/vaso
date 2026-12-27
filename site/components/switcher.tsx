'use client'

import React, { useMemo, useState } from 'react'
import { Vaso } from 'vaso'
import clsx from 'clsx'
import { useGlassContext, useGlassTuning } from '../contexts/glass-context'

export interface SwitcherProps {
  /** Options for the switcher */
  xOption: {
    id: string
    label: string
    icon?: React.ReactNode
  }
  yOption: {
    id: string
    label: string
    icon?: React.ReactNode
  }
  /** Currently active option ID */
  value?: string
  /** Callback when option changes */
  onChange?: (value: string) => void
  /** Custom styling */
  className?: string
}

export const Switcher: React.FC<SwitcherProps> = ({ xOption, yOption, value = xOption.id, onChange, className }) => {
  const { settings } = useGlassContext()
  const tuning = useGlassTuning()
  const [activeOption, setActiveOption] = useState(value)
  const options = useMemo(() => [xOption, yOption], [xOption, yOption])

  const handleOptionChange = (optionId: string) => {
    setActiveOption(optionId)
    onChange?.(optionId)
  }

  const isLeft = activeOption === xOption.id

  const isDarkTheme = activeOption === yOption.id

  const next = isLeft ? yOption : xOption

  // The whole switch is one button: a click anywhere on it, the glass knob included, flips it
  return (
    <button
      type="button"
      role="switch"
      aria-checked={!isLeft}
      aria-label={`Switch to ${next.label}`}
      onClick={() => handleOptionChange(next.id)}
      className={clsx(
        'relative flex backdrop-blur-md rounded-full p-1.5 min-w-[120px] h-[40px] transition-all duration-300 cursor-pointer',
        'border-2 shadow-md',
        isDarkTheme ? 'bg-gray-900/80 border border-gray-700/50' : 'bg-white/100 border border-white/100',
        className
      )}
    >
      {options.map((option) => (
        <span
          key={option.id}
          className={clsx(
            'relative rounded-full flex-1',
            'flex items-center justify-center text-sm font-medium',
            'transition-all duration-300 px-2 py-1',
            activeOption === option.id ? 'z-20' : 'z-10',
            isDarkTheme
              ? activeOption === option.id
                ? 'text-white'
                : 'text-gray-300 hover:text-gray-100'
              : activeOption === option.id
              ? 'text-gray-900'
              : 'text-gray-500 hover:text-gray-700'
          )}
        >
          {activeOption !== option.id && <span className="whitespace-nowrap font-medium">{option.label}</span>}
        </span>
      ))}

      {/* Glass overlay using Vaso */}
      <Vaso
        radius={50}
        refraction={1.4 + tuning.depth}
        frost={Math.max(0, 0.1 + tuning.blur)}
        dispersion={settings.dispersion}
        outset={4}
        className={clsx('vaso-switching', isLeft ? 'vaso-left' : 'vaso-right')}
        // Let clicks on the knob reach the switch underneath
        style={{ pointerEvents: 'none' }}
      >
        <div className="flex items-center justify-center w-full h-full">
          {options.find((option) => option.id === activeOption)?.icon && (
            <span className={clsx('text-lg flex items-center', isDarkTheme ? 'text-white' : 'text-gray-900')}>
              {options.find((option) => option.id === activeOption)?.icon}
            </span>
          )}
        </div>
      </Vaso>
    </button>
  )
}
