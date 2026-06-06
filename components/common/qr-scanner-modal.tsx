"use client";

import { useEffect, useId, useRef, useState } from "react";

type Html5QrcodeInstance = {
  start: (
    cameraConfig: unknown,
    config: unknown,
    onSuccess: (decodedText: string) => void,
    onError: (errorMessage: string) => void,
  ) => Promise<void>;
  stop: () => Promise<void>;
  clear: () => void;
};

type Html5QrcodeCtor = new (elementId: string) => Html5QrcodeInstance;

const CDN_SRC = "https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js";

let loaderPromise: Promise<void> | null = null;

function getCtor(): Html5QrcodeCtor | undefined {
  return (window as unknown as { Html5Qrcode?: Html5QrcodeCtor }).Html5Qrcode;
}

function loadLibrary(): Promise<void> {
  if (typeof window !== "undefined" && getCtor()) {
    return Promise.resolve();
  }
  if (loaderPromise) {
    return loaderPromise;
  }
  loaderPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = CDN_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loaderPromise = null;
      reject(new Error("Không tải được thư viện quét QR. Kiểm tra kết nối mạng."));
    };
    document.body.appendChild(script);
  });
  return loaderPromise;
}

export function QrScannerModal({
  onClose,
  onResult,
  title = "Quét QR",
}: {
  onClose: () => void;
  onResult: (text: string) => void;
  title?: string;
}) {
  const elementId = `qr-reader-${useId().replace(/:/g, "")}`;
  const instanceRef = useRef<Html5QrcodeInstance | null>(null);
  const onResultRef = useRef(onResult);
  const handledRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState("");

  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  useEffect(() => {
    let cancelled = false;
    loadLibrary()
      .then(() => {
        if (cancelled) {
          return undefined;
        }
        const Ctor = getCtor();
        if (!Ctor) {
          throw new Error("Thư viện quét QR chưa sẵn sàng.");
        }
        const instance = new Ctor(elementId);
        instanceRef.current = instance;
        return instance.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: 220 },
          (decodedText: string) => {
            if (handledRef.current) {
              return;
            }
            handledRef.current = true;
            onResultRef.current(decodedText);
          },
          () => {
            /* bỏ qua lỗi từng khung hình */
          },
        );
      })
      .catch((caught: Error) => {
        if (!cancelled) {
          setError(caught.message || "Không mở được camera. Hãy cấp quyền camera cho trình duyệt.");
        }
      });

    return () => {
      cancelled = true;
      const instance = instanceRef.current;
      if (instance) {
        instance
          .stop()
          .then(() => instance.clear())
          .catch(() => {
            /* noop */
          });
      }
    };
  }, [elementId]);

  function submitManual() {
    const value = manual.trim();
    if (!value) {
      return;
    }
    if (handledRef.current) {
      return;
    }
    handledRef.current = true;
    onResultRef.current(value);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog">
      <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-4 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          <button aria-label="Đóng" className="text-slate-400 hover:text-slate-700" onClick={onClose} type="button">
            ✕
          </button>
        </div>

        {error ? (
          <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">{error}</div>
        ) : (
          <div className="overflow-hidden rounded-md bg-slate-900" id={elementId} />
        )}

        <div className="mt-3">
          <p className="text-xs text-slate-500">Hoặc nhập/dán mã thủ công (khi QR mờ):</p>
          <div className="mt-1 flex gap-2">
            <input
              className="h-10 flex-1 rounded-md border border-slate-200 px-3 font-mono text-sm outline-none focus:border-[color:var(--primary)]"
              onChange={(event) => setManual(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  submitManual();
                }
              }}
              placeholder="Mã QR / serial"
              value={manual}
            />
            <button className="h-10 rounded-md bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800" onClick={submitManual} type="button">
              Dùng mã
            </button>
          </div>
        </div>

        <button className="mt-3 h-10 w-full rounded-md border border-slate-200 text-sm font-semibold text-slate-700" onClick={onClose} type="button">
          Hủy
        </button>
      </div>
    </div>
  );
}
