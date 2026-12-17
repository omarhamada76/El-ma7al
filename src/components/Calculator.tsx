import { useState, useEffect, useRef } from 'react'
import { X } from 'lucide-react'

interface ParsedElement {
  type: 'number' | 'operator'
  value: any // number or '+' | '-' | '*' | '/'
  isPercentage?: boolean
}

function parseNumber(s: string): number {
  const n = parseFloat(s)
  return isNaN(n) ? 0 : n
}

function tokenize(eq: string): string[] {
  // Normalize × and ÷ to * and /
  const cleanEq = eq.replace(/×/g, '*').replace(/÷/g, '/')
  // Match decimal numbers, integers, operators, and percentages
  return cleanEq.match(/\d+\.\d+|\d+|\.\d+|[+\-*/%]/g) || []
}

function reconstructEquation(tokens: string[]): string {
  let result = ''
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (['+', '-', '*', '/'].includes(t)) {
      const displayOp = t === '*' ? '×' : t === '/' ? '÷' : t
      result += ' ' + displayOp + ' '
    } else if (t === '%') {
      result += '%'
    } else {
      result += t
    }
  }
  return result.trim()
}

function evaluateTokens(tokens: string[]): number {
  const elements: ParsedElement[] = []
  
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    if (['+', '-', '*', '/'].includes(token)) {
      elements.push({ type: 'operator', value: token })
    } else if (token === '%') {
      const prev = elements[elements.length - 1]
      if (prev && prev.type === 'number') {
        prev.isPercentage = true
      }
    } else {
      elements.push({ type: 'number', value: parseNumber(token) })
    }
  }

  // Merge unary minus at the very beginning
  if (
    elements.length >= 2 &&
    elements[0].type === 'operator' &&
    elements[0].value === '-' &&
    elements[1].type === 'number'
  ) {
    elements[1].value = -elements[1].value
    elements.shift()
  }

  // First Pass: Multiplication and Division
  const tempElements: ParsedElement[] = []
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i]
    if (el.type === 'operator' && (el.value === '*' || el.value === '/')) {
      const prev = tempElements.pop()
      const next = elements[i + 1]
      if (prev && prev.type === 'number' && next && next.type === 'number') {
        const nextVal = next.isPercentage ? next.value / 100 : next.value
        const prevVal = prev.isPercentage ? prev.value / 100 : prev.value
        
        let res = 0
        if (el.value === '*') {
          res = prevVal * nextVal
        } else {
          res = nextVal !== 0 ? prevVal / nextVal : 0
        }
        tempElements.push({ type: 'number', value: res })
        i++ // skip next
      } else {
        if (prev) tempElements.push(prev)
        tempElements.push(el)
      }
    } else {
      tempElements.push(el)
    }
  }

  if (tempElements.length === 0) return 0

  // Second Pass: Addition and Subtraction
  let res = 0
  const first = tempElements[0]
  if (first.type === 'number') {
    res = first.isPercentage ? first.value / 100 : first.value
  }

  for (let i = 1; i < tempElements.length; i += 2) {
    const op = tempElements[i]
    const next = tempElements[i + 1]
    if (op && op.type === 'operator' && next && next.type === 'number') {
      let nextVal = next.value
      if (next.isPercentage) {
        // Business percentage rule: A +/- B% -> A +/- (A * B / 100)
        nextVal = res * (next.value / 100)
      }
      
      if (op.value === '+') {
        res += nextVal
      } else if (op.value === '-') {
        res -= nextVal
      }
    }
  }

  return res
}

interface CalculatorProps {
  onClose: () => void
}

export default function Calculator({ onClose }: CalculatorProps) {
  const [display, setDisplay] = useState('0')
  const [equation, setEquation] = useState('')
  const [isFinished, setIsFinished] = useState(false)
  const calcRef = useRef<HTMLDivElement>(null)

  const handleInput = (val: string) => {
    if (isFinished) {
      if (['+', '-', '*', '/'].includes(val)) {
        setEquation(display + ' ' + val + ' ')
        setDisplay('0')
        setIsFinished(false)
        return
      } else {
        const initVal = val === '.' ? '0.' : val
        setDisplay(initVal)
        setEquation(initVal)
        setIsFinished(false)
        return
      }
    }

    const tokens = tokenize(equation)
    
    if (tokens.length === 0) {
      const initVal = val === '.' ? '0.' : val
      setDisplay(initVal)
      setEquation(initVal)
      return
    }

    const lastIdx = tokens.length - 1
    const lastToken = tokens[lastIdx]

    if (['+', '-', '*', '/'].includes(lastToken)) {
      const nextVal = val === '.' ? '0.' : val
      tokens.push(nextVal)
      setDisplay(nextVal)
    } else if (lastToken === '%') {
      return // do nothing after percent
    } else {
      if (val === '.' && lastToken.includes('.')) {
        return
      }
      let nextToken = lastToken
      if (lastToken === '0' && val !== '.') {
        nextToken = val
      } else {
        nextToken = lastToken + val
      }
      tokens[lastIdx] = nextToken
      setDisplay(nextToken)
    }

    setEquation(reconstructEquation(tokens))
  }

  const handleClear = () => {
    setDisplay('0')
    setEquation('')
    setIsFinished(false)
  }

  const handleOperator = (op: string) => {
    const standardOp = op === '×' ? '*' : op === '÷' ? '/' : op

    if (isFinished) {
      setEquation(display + ' ' + standardOp + ' ')
      setIsFinished(false)
      setDisplay('0')
      return
    }

    const tokens = tokenize(equation)
    if (tokens.length === 0) {
      setEquation('0 ' + standardOp + ' ')
      setDisplay('0')
      return
    }

    const lastToken = tokens[tokens.length - 1]
    if (['+', '-', '*', '/'].includes(lastToken)) {
      tokens[tokens.length - 1] = standardOp
    } else {
      tokens.push(standardOp)
    }

    setEquation(reconstructEquation(tokens))
    setDisplay('0')
  }

  const handleEqual = () => {
    try {
      const tokens = tokenize(equation)
      if (tokens.length === 0) return
      const result = evaluateTokens(tokens)
      const rounded = Math.round(result * 10000) / 10000
      setDisplay(String(rounded))
      setEquation(String(rounded))
      setIsFinished(true)
    } catch {
      setDisplay('Error')
      setEquation('')
      setIsFinished(true)
    }
  }

  const handlePercentage = () => {
    if (isFinished) return

    const tokens = tokenize(equation)
    if (tokens.length === 0) return

    const lastIdx = tokens.length - 1
    const lastToken = tokens[lastIdx]

    if (!['+', '-', '*', '/', '%'].includes(lastToken)) {
      tokens.push('%')
      setDisplay(lastToken + '%')
      setEquation(reconstructEquation(tokens))
    }
  }

  const handleBackspace = () => {
    if (isFinished) {
      handleClear()
      return
    }

    const tokens = tokenize(equation)
    if (tokens.length === 0) {
      handleClear()
      return
    }

    const lastIdx = tokens.length - 1
    const lastToken = tokens[lastIdx]

    if (['+', '-', '*', '/'].includes(lastToken)) {
      tokens.pop()
    } else if (lastToken === '%') {
      tokens.pop()
    } else {
      if (lastToken.length > 1) {
        tokens[lastIdx] = lastToken.slice(0, -1)
      } else {
        tokens.pop()
      }
    }

    if (tokens.length === 0) {
      handleClear()
      return
    }

    const newEquation = reconstructEquation(tokens)
    setEquation(newEquation)

    const newLastToken = tokens[tokens.length - 1]
    if (['+', '-', '*', '/'].includes(newLastToken)) {
      setDisplay('0')
    } else {
      setDisplay(newLastToken)
    }
  }

  const addTax = (percent: number) => {
    try {
      const tokens = tokenize(equation)
      const base = tokens.length === 0 ? 0 : evaluateTokens(tokens)
      const res = base * (1 + percent / 100)
      const rounded = Math.round(res * 100) / 100
      setDisplay(String(rounded))
      setEquation(String(rounded))
      setIsFinished(true)
    } catch {
      setDisplay('Error')
    }
  }

  const applyDiscount = (percent: number) => {
    try {
      const tokens = tokenize(equation)
      const base = tokens.length === 0 ? 0 : evaluateTokens(tokens)
      const res = base * (1 - percent / 100)
      const rounded = Math.round(res * 100) / 100
      setDisplay(String(rounded))
      setEquation(String(rounded))
      setIsFinished(true)
    } catch {
      setDisplay('Error')
    }
  }

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore key events when typing in input/textarea/contenteditable elements
      const target = e.target as HTMLElement
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return
      }

      if (e.key >= '0' && e.key <= '9') {
        handleInput(e.key)
      } else if (e.key === '.') {
        handleInput('.')
      } else if (['+', '-', '*', '/'].includes(e.key)) {
        handleOperator(e.key)
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault()
        handleEqual()
      } else if (e.key === 'Backspace') {
        handleBackspace()
      } else if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [equation, display, isFinished])

  const buttons = [
    { label: '7', value: '7' },
    { label: '8', value: '8' },
    { label: '9', value: '9' },
    { label: '÷', value: '/', isOperator: true },

    { label: '4', value: '4' },
    { label: '5', value: '5' },
    { label: '6', value: '6' },
    { label: '×', value: '*', isOperator: true },

    { label: '1', value: '1' },
    { label: '2', value: '2' },
    { label: '3', value: '3' },
    { label: '-', value: '-', isOperator: true },

    { label: '0', value: '0' },
    { label: '.', value: '.' },
    { label: '%', value: '%', isPercent: true },
    { label: '+', value: '+', isOperator: true },
  ]

  return (
    <div
      ref={calcRef}
      className="fixed bottom-6 left-6 w-80 glass-modal rounded-3xl shadow-2xl border border-white/20 dark:border-gray-700/40 p-4 z-50 text-gray-800 dark:text-gray-100 animate-slide-up animate-fade-in"
      dir="rtl"
    >
      <div className="flex justify-between items-center mb-3">
        <span className="text-xs font-bold tracking-wide text-gray-500 dark:text-gray-400">الآلة الحاسبة السريعة</span>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="bg-gray-50 dark:bg-black/20 rounded-2xl p-3 mb-3 text-left font-mono">
        <div className="text-[10px] text-gray-400 dark:text-gray-500 truncate min-h-[15px]" dir="ltr">
          {equation || ' '}
        </div>
        <div className="text-2xl font-bold truncate text-gray-800 dark:text-white" dir="ltr">
          {display}
        </div>
      </div>

      {/* Quick Business Buttons */}
      <div className="grid grid-cols-4 gap-1.5 mb-2.5">
        <button
          type="button"
          onClick={() => addTax(14)}
          className="py-1 px-2 text-[10px] font-bold rounded-lg bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 hover:scale-95 transition-transform"
        >
          +14% ضريبة
        </button>
        <button
          type="button"
          onClick={() => applyDiscount(10)}
          className="py-1 px-2 text-[10px] font-bold rounded-lg bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 hover:scale-95 transition-transform"
        >
          -10% خصم
        </button>
        <button
          type="button"
          onClick={() => applyDiscount(5)}
          className="py-1 px-2 text-[10px] font-bold rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400 hover:scale-95 transition-transform"
        >
          -5% خصم
        </button>
        <button
          type="button"
          onClick={handleClear}
          className="py-1 px-2 text-[10px] font-bold rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:scale-95 transition-transform"
        >
          مسح (C)
        </button>
      </div>

      {/* Grid Layout */}
      <div className="grid grid-cols-4 gap-2 font-semibold">
        {buttons.map((btn) => (
          <button
            key={btn.label}
            type="button"
            onClick={() => {
              if (btn.isPercent) handlePercentage()
              else if (btn.isOperator) handleOperator(btn.value)
              else handleInput(btn.value)
            }}
            className={`py-2 rounded-xl text-sm transition-all active:scale-95 ${
              btn.isOperator
                ? 'bg-blue-500 text-white hover:bg-blue-600 dark:bg-blue-600 dark:hover:bg-blue-700'
                : 'bg-gray-100/50 hover:bg-gray-100 dark:bg-gray-800/40 dark:hover:bg-gray-800 text-gray-800 dark:text-gray-200'
            }`}
          >
            {btn.label}
          </button>
        ))}

        <button
          type="button"
          onClick={handleEqual}
          className="col-span-4 py-2.5 rounded-xl bg-gradient-to-r from-primary-500 to-blue-600 hover:from-primary-600 hover:to-blue-700 text-white text-sm font-bold shadow-md active:scale-98 transition-all"
        >
          =
        </button>
      </div>
    </div>
  )
}
