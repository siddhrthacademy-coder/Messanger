import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { Camera, Check, Copy, QrCode, Upload, X } from 'lucide-react';
import { buildQrPayload, formatCodeSpaced, parseQrPayload } from '../utils/chatLogic';

interface QrCodeModalProps {
  open: boolean;
  code: string;
  nickname: string;
  initialTab?: 'my' | 'scan';
  onClose: () => void;
  onScannedCode: (code: string) => void;
}

export function QrCodeModal({
  open,
  code,
  nickname,
  initialTab = 'my',
  onClose,
  onScannedCode,
}: QrCodeModalProps) {
  const [tab, setTab] = useState<'my' | 'scan'>(initialTab);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanningCamera, setScanningCamera] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  useEffect(() => {
    if (!open || !code) return;
    QRCode.toDataURL(buildQrPayload(code, nickname), {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [open, code, nickname]);

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanningCamera(false);
  };

  useEffect(() => {
    if (!open || tab !== 'scan') {
      stopCamera();
    }
    return () => stopCamera();
  }, [open, tab]);

  if (!open) return null;

  const handleCopy = () => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleStartCamera = async () => {
    setScanError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError('Camera scanning is unavailable in this browser. Upload a QR image instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScanningCamera(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');

      const tick = () => {
        const video = videoRef.current;
        if (video && video.readyState === video.HAVE_ENOUGH_DATA && ctx) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const decoded = jsQR(imageData.data, imageData.width, imageData.height);
          if (decoded?.data) {
            const parsedCode = parseQrPayload(decoded.data);
            if (parsedCode) {
              stopCamera();
              onScannedCode(parsedCode);
              onClose();
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      setScanError('Camera permission denied. Upload a QR code image below.');
      stopCamera();
    }
  };

  const handleUploadQrImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imgData.data, imgData.width, imgData.height);
        if (!decoded?.data) {
          setScanError('No valid Binary Messenger QR code detected in that image.');
          return;
        }
        const parsed = parseQrPayload(decoded.data);
        if (!parsed) {
          setScanError('QR code did not contain a valid 10-digit Binary Messenger user code.');
          return;
        }
        onScannedCode(parsed);
        onClose();
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="User QR code"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-teal-700 dark:text-teal-400" />
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              QR Profile &amp; Scanner
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR modal"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setTab('my')}
            className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
              tab === 'my'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            My QR Code
          </button>
          <button
            type="button"
            onClick={() => setTab('scan')}
            className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
              tab === 'scan'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Scan QR Code
          </button>
        </div>

        {tab === 'my' ? (
          <div className="mt-5 flex flex-col items-center text-center">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt={`QR code for ${nickname}`} className="h-52 w-52" />
              ) : (
                <div className="flex h-52 w-52 items-center justify-center text-xs text-slate-400">
                  Generating QR...
                </div>
              )}
            </div>
            <p className="mt-4 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {nickname}
            </p>
            <p className="mt-1 font-mono text-base font-semibold tracking-wider text-teal-700 tabular-nums dark:text-teal-400">
              {formatCodeSpaced(code)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Permanent 10-digit ID · Scan to view profile, add friend, or start chat
            </p>
            <button
              type="button"
              onClick={handleCopy}
              className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-teal-700 px-5 text-xs font-semibold text-white hover:bg-teal-800"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? 'Code Copied' : `Copy ${code}`}</span>
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 dark:border-slate-800">
              {scanningCamera ? (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-56 w-full object-cover"
                />
              ) : (
                <div className="flex h-48 flex-col items-center justify-center p-6 text-center text-slate-300">
                  <Camera className="h-8 w-8 text-teal-400" />
                  <p className="mt-2 text-xs text-slate-400">
                    Scan another user&apos;s Binary Messenger QR code via camera or upload a QR image.
                  </p>
                </div>
              )}
            </div>

            {scanError && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {scanError}
              </p>
            )}

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={scanningCamera ? stopCamera : handleStartCamera}
                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <Camera className="h-4 w-4" />
                <span>{scanningCamera ? 'Stop Camera' : 'Start Camera Scan'}</span>
              </button>

              <label className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <Upload className="h-4 w-4" />
                <span>Upload QR Image</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUploadQrImage}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
