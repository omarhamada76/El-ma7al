import { useEffect, useState, useRef } from 'react'
import { Camera, X, AlertTriangle } from 'lucide-react'

interface BarcodeScannerModalProps {
  open: boolean
  onClose: () => void
  onScanSuccess: (decodedText: string) => void
}

export default function BarcodeScannerModal({
  open,
  onClose,
  onScanSuccess,
}: BarcodeScannerModalProps) {
  const [error, setError] = useState('')
  const [cameraLoading, setCameraLoading] = useState(true)
  const scannerRef = useRef<any>(null)
  const isStartedRef = useRef(false)
  const ocrWorkerRef = useRef<any>(null)
  const ocrTimerRef = useRef<any>(null)

  useEffect(() => {
    if (!open) return

    setError('')
    setCameraLoading(true)
    isStartedRef.current = true

    let isMounted = true

    const startOcrLoop = () => {
      let ocrInFlight = false

      const runOcrTick = async () => {
        if (!isMounted || !isStartedRef.current || ocrInFlight) return
        
        const video = document.querySelector('#barcode-scanner-viewport video') as HTMLVideoElement
        const worker = ocrWorkerRef.current
        
        if (!video || !worker || video.paused || video.ended) {
          ocrTimerRef.current = setTimeout(runOcrTick, 800)
          return
        }

        ocrInFlight = true
        try {
          const canvas = document.createElement('canvas')
          
          // Crop to centered region (60% width, 40% height) to focus on the label
          const cropWidth = Math.floor(video.videoWidth * 0.6)
          const cropHeight = Math.floor(video.videoHeight * 0.4)
          const cropX = Math.floor((video.videoWidth - cropWidth) / 2)
          const cropY = Math.floor((video.videoHeight - cropHeight) / 2)

          canvas.width = cropWidth
          canvas.height = cropHeight

          const ctx = canvas.getContext('2d')
          if (ctx) {
            ctx.drawImage(video, cropX, cropY, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight)
            
            // Perform OCR on the cropped viewfinder region
            const { data: { text } } = await worker.recognize(canvas)
            
            if (isMounted && isStartedRef.current) {
              const cleanedText = text.trim()
              
              // Pattern matching Batch ID + Expiry (MM-YYYY or MM-YY)
              const match = /\b(\d{4})[-\s_]+(\d{2})[-\s_]+(\d{4})\b/.exec(cleanedText) || 
                            /\b(\d{4})[-\s_]+(\d{2})[-\s_]+(\d{2})\b/.exec(cleanedText)

              if (match) {
                const matchedToken = match[0]
                if (import.meta.env.DEV) {
                  console.log('[Scanner OCR] Success matching token:', matchedToken)
                }
                onScanSuccess(matchedToken)
                return // Success: stops the loop
              }
            }
          }
        } catch (err) {
          console.error('[Scanner OCR] Error during OCR loop tick:', err)
        } finally {
          ocrInFlight = false
        }

        if (isMounted && isStartedRef.current) {
          ocrTimerRef.current = setTimeout(runOcrTick, 800)
        }
      }

      ocrTimerRef.current = setTimeout(runOcrTick, 1500) // start tick after 1.5 seconds to let camera settle
    }

    const loadAndStart = async () => {
      try {
        // 1. Load library from CDN if not already loaded globally
        let Html5QrcodeClass = (window as any).Html5Qrcode
        if (!Html5QrcodeClass) {
          await new Promise<void>((resolve, reject) => {
            const script = document.createElement('script')
            script.src = 'https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js'
            script.async = true
            script.onload = () => resolve()
            script.onerror = () => reject(new Error('Failed to load scanner library'))
            document.body.appendChild(script)
          })
          Html5QrcodeClass = (window as any).Html5Qrcode
        }

        // 2. Load Tesseract.js globally
        let TesseractClass = (window as any).Tesseract
        if (!TesseractClass) {
          await new Promise<void>((resolve, reject) => {
            const script = document.createElement('script')
            script.src = 'https://unpkg.com/tesseract.js@v5.0.5/dist/tesseract.min.js'
            script.async = true
            script.onload = () => resolve()
            script.onerror = () => reject(new Error('Failed to load OCR library'))
            document.body.appendChild(script)
          })
          TesseractClass = (window as any).Tesseract
        }

        if (!isMounted || !isStartedRef.current) return

        // 3. Initialize Tesseract Worker
        let worker: any = null
        try {
          if (TesseractClass) {
            worker = await TesseractClass.createWorker('eng')
            await worker.setParameters({
              tessedit_char_whitelist: '0123456789- ', // whitelist digits, spaces, hyphens
            })
            ocrWorkerRef.current = worker
          }
        } catch (ocrInitErr) {
          console.warn('Failed to initialize Tesseract OCR, proceeding with barcode-only scanner:', ocrInitErr)
        }

        if (!isMounted || !isStartedRef.current) return

        const scannerId = 'barcode-scanner-viewport'
        const element = document.getElementById(scannerId)
        if (!element) {
          throw new Error('Scanner container element not found')
        }

        const html5Qrcode = new Html5QrcodeClass(scannerId)
        scannerRef.current = html5Qrcode

        await html5Qrcode.start(
          { facingMode: 'environment' },
          {
            fps: 15,
            aspectRatio: 1.777778, // 16:9 HD
            experimentalFeatures: {
              useBarCodeDetectorIfSupported: true
            }
          },
          (decodedText: string) => {
            if (isStartedRef.current && isMounted) {
              onScanSuccess(decodedText)
            }
          },
          () => {
            // Quiet fail frame misses
          }
        )

        if (isMounted) {
          setCameraLoading(false)
          if (worker) {
            startOcrLoop()
          }
        }
      } catch (err) {
        console.error('Failed to start barcode scanner:', err)
        if (isMounted) {
          setError('تعذر تشغيل الكاميرا. تأكد من منح صلاحية الوصول للكاميرا وإغلاق أي تطبيق آخر يستخدمها.')
          setCameraLoading(false)
        }
      }
    }

    // Give the DOM element a moment to render before initializing
    const timer = setTimeout(() => {
      loadAndStart()
    }, 300)

    return () => {
      isMounted = false
      clearTimeout(timer)
      isStartedRef.current = false
      
      if (ocrTimerRef.current) {
        clearTimeout(ocrTimerRef.current)
      }
      
      const scanner = scannerRef.current
      if (scanner && scanner.isScanning) {
        scanner.stop().catch((e: any) => {
          console.error('Error stopping scanner on unmount:', e)
        })
      }

      if (ocrWorkerRef.current) {
        const worker = ocrWorkerRef.current
        worker.terminate().catch((e: any) => {
          console.error('Error terminating OCR worker on unmount:', e)
        })
      }
    }
  }, [open, onScanSuccess])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black overflow-hidden" dir="rtl">
      <style>{`
        #barcode-scanner-viewport video {
          width: 100% !important;
          height: 100% !important;
          object-fit: cover !important;
        }
      `}</style>

      {/* Full-screen Camera Viewport */}
      {!error && (
        <div className="absolute inset-0 w-full h-full bg-black">
          <div id="barcode-scanner-viewport" className="w-full h-full" />
        </div>
      )}

      {/* Backdrop/Cutout Overlay */}
      {!error && !cameraLoading && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
          {/* Viewfinder box matching qrbox size physically */}
          <div 
            className="border-2 border-red-500 rounded-xl relative shadow-[0_0_0_9999px_rgba(0,0,0,0.35)] bg-transparent flex items-center justify-center"
            style={{
              width: 'min(85%, 450px)',
              height: '120px'
            }}
          >
            {/* Glowing laser sweep line */}
            <div className="animate-laser" />

            {/* Target corner focus brackets */}
            {/* Top Left */}
            <div className="absolute -top-1.5 -left-1.5 w-6 h-6 border-t-4 border-l-4 border-white rounded-tl-md" />
            {/* Top Right */}
            <div className="absolute -top-1.5 -right-1.5 w-6 h-6 border-t-4 border-r-4 border-white rounded-tr-md" />
            {/* Bottom Left */}
            <div className="absolute -bottom-1.5 -left-1.5 w-6 h-6 border-b-4 border-l-4 border-white rounded-bl-md" />
            {/* Bottom Right */}
            <div className="absolute -bottom-1.5 -right-1.5 w-6 h-6 border-b-4 border-r-4 border-white rounded-br-md" />
          </div>
        </div>
      )}

      {/* Floating Header Overlay */}
      <div className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between p-4 bg-gradient-to-b from-black/80 to-transparent text-white safe-area-padding">
        <h2 className="text-base font-bold flex items-center gap-2 drop-shadow-md">
          <Camera className="w-5 h-5 text-primary-400" />
          <span>مسح الباركود بالكاميرا</span>
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white backdrop-blur-md transition-all active:scale-95"
          aria-label="إغلاق"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Loading State */}
      {cameraLoading && !error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black z-15 text-white gap-3">
          <div className="w-10 h-10 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm text-gray-300">جاري فتح الكاميرا...</span>
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center p-6 bg-gray-950 z-30">
          <div className="w-full max-w-sm p-6 rounded-2xl border border-red-500/20 bg-red-950/20 text-red-200 flex flex-col items-center text-center gap-4 backdrop-blur-md">
            <AlertTriangle className="w-12 h-12 text-red-500 animate-pulse" />
            <p className="text-sm font-semibold leading-relaxed">{error}</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 px-5 py-2.5 bg-red-600 hover:bg-red-700 active:bg-red-800 text-white font-medium rounded-xl transition-colors shadow-lg shadow-red-900/30"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}

      {/* Floating Instruction / Footer Overlay */}
      {!error && !cameraLoading && (
        <div className="absolute bottom-6 left-4 right-4 z-20 flex flex-col items-center justify-center safe-area-padding">
          <div className="bg-black/60 backdrop-blur-md border border-white/10 px-5 py-3 rounded-2xl text-center max-w-xs transition-all duration-300 shadow-xl">
            <p className="text-xs font-medium text-gray-200 leading-relaxed">
              ضع الباركود أو كود الدفعة (مثال B7 / G15) داخل المربع للمسح التلقائي.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
