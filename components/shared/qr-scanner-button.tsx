"use client";

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";

type QrScannerButtonProps = {
  buttonClassName?: string;
  label?: ReactNode;
  onScan: (value: string) => void;
};

type BarcodeDetectorResult = {
  rawValue?: string;
};

type BarcodeDetectorInstance = {
  detect: (source: CanvasImageSource) => Promise<BarcodeDetectorResult[]>;
};

type BarcodeDetectorConstructor = new (options?: { formats?: string[] }) => BarcodeDetectorInstance;

function getBarcodeDetector() {
  if (typeof window === "undefined") return null;
  return (window as Window & { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector ?? null;
}

export function QrScannerButton({
  buttonClassName = "rounded-full border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50",
  label = "Quét camera",
  onScan,
}: QrScannerButtonProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectTimerRef = useRef<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const detectorCtor = useMemo(() => getBarcodeDetector(), []);

  useEffect(() => {
    if (!isOpen) return;

    async function startScanner() {
      if (!detectorCtor) {
        setErrorMessage("Thiết bị này chưa hỗ trợ scan QR bằng camera.");
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" } },
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const detector = new detectorCtor({ formats: ["qr_code"] });
        detectTimerRef.current = window.setInterval(async () => {
          const video = videoRef.current;
          if (!video || video.readyState < 2) return;
          try {
            const results = await detector.detect(video);
            const first = results.find((result) => result.rawValue?.trim());
            if (first?.rawValue) {
              onScan(first.rawValue.trim());
              stopScanner();
              setIsOpen(false);
            }
          } catch {
            // Ignore transient detector errors while camera is warming up.
          }
        }, 650);
      } catch (error) {
        if (error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "PermissionDeniedError")) {
          setErrorMessage("Trình duyệt đang chặn camera. Hãy cấp quyền Camera cho localhost rồi thử lại.");
        } else if (error instanceof Error && error.message.toLowerCase().includes("permission")) {
          setErrorMessage("Trình duyệt đang chặn camera. Hãy cấp quyền Camera cho localhost rồi thử lại.");
        } else {
          setErrorMessage(error instanceof Error ? error.message : "Không mở được camera.");
        }
      }
    }

    void startScanner();
    return () => {
      stopScanner();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detectorCtor, isOpen]);

  function stopScanner() {
    if (detectTimerRef.current) {
      window.clearInterval(detectTimerRef.current);
      detectTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }

  return (
    <>
      <button
        className={buttonClassName}
        onClick={() => {
          setErrorMessage(null);
          setIsOpen(true);
        }}
        type="button"
      >
        {label}
      </button>

      {isOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-4 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-semibold text-slate-950">Quét QR vị trí</h3>
              <button
                className="rounded-full border border-slate-200 px-3 py-1 text-sm font-medium text-slate-600 hover:bg-slate-50"
                onClick={() => {
                  stopScanner();
                  setIsOpen(false);
                }}
                type="button"
              >
                Đóng
              </button>
            </div>

            <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
              <video className="aspect-[3/4] w-full object-cover" muted playsInline ref={videoRef} />
            </div>

            {errorMessage ? <p className="mt-3 text-sm font-medium text-rose-600">{errorMessage}</p> : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
