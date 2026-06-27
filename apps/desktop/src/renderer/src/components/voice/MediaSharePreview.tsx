import { useEffect, type RefObject } from 'react';
import { Camera, Monitor, Video, X } from 'lucide-react';
import type { MediaDeviceOption } from '../../hooks/useCallMedia.js';

interface MediaSharePreviewProps {
  cameraStream: MediaStream | null;
  screenStream: MediaStream | null;
  screenSourceName?: string;
  cameraDevices: MediaDeviceOption[];
  selectedCameraId: string;
  onSelectCamera: (deviceId: string) => void;
  cameraVideoRef: RefObject<HTMLVideoElement | null>;
  screenVideoRef: RefObject<HTMLVideoElement | null>;
  visionSupported: boolean;
  onSnapAndAsk: () => void;
  onStopCamera: () => void;
  onStopScreen: () => void;
}

/** Live PiP preview cards for shared screen and/or camera with camera switching and Snap & Ask. */
export function MediaSharePreview({
  cameraStream,
  screenStream,
  screenSourceName,
  cameraDevices,
  selectedCameraId,
  onSelectCamera,
  cameraVideoRef,
  screenVideoRef,
  visionSupported,
  onSnapAndAsk,
  onStopCamera,
  onStopScreen,
}: MediaSharePreviewProps) {
  useEffect(() => {
    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = cameraStream;
    }
  }, [cameraStream, cameraVideoRef]);

  useEffect(() => {
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = screenStream;
    }
  }, [screenStream, screenVideoRef]);

  if (!cameraStream && !screenStream) return null;

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex flex-wrap items-center justify-center gap-3">
        {screenStream && (
          <div className="relative w-64 overflow-hidden rounded-2xl border border-brand/40 bg-surface-elevated shadow-lg">
            <video
              ref={screenVideoRef}
              autoPlay
              playsInline
              muted
              className="aspect-video w-full object-contain bg-surface-canvas"
            />
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs">
              <span className="flex items-center gap-1.5 truncate text-white">
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 animate-pulse" />
                <Monitor className="h-3.5 w-3.5 shrink-0 text-brand-lighter" />
                <span className="truncate">{screenSourceName || 'Screen shared'}</span>
              </span>
              <button
                type="button"
                onClick={onStopScreen}
                title="Stop sharing screen"
                className="rounded-md border-0 bg-white/[0.08] p-1 text-subtle hover:bg-red-500/20 hover:text-red-300 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}

        {cameraStream && (
          <div className="relative w-52 overflow-hidden rounded-2xl border border-white/15 bg-surface-elevated shadow-lg">
            <video
              ref={cameraVideoRef}
              autoPlay
              playsInline
              muted
              className="aspect-video w-full -scale-x-100 object-cover bg-surface-canvas"
            />
            <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 text-xs">
              <span className="flex items-center gap-1.5 min-w-0 text-white">
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 animate-pulse" />
                <Video className="h-3.5 w-3.5 shrink-0 text-brand-lighter" />
                {cameraDevices.length > 1 ? (
                  <select
                    aria-label="Choose camera"
                    value={selectedCameraId}
                    onChange={(e) => onSelectCamera(e.target.value)}
                    className="max-w-[110px] truncate rounded bg-surface-input px-1 py-0.5 text-[11px] text-white border border-white/10 outline-none"
                  >
                    {cameraDevices.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span>Camera</span>
                )}
              </span>
              <button
                type="button"
                onClick={onStopCamera}
                title="Turn off camera"
                className="rounded-md border-0 bg-white/[0.08] p-1 text-subtle hover:bg-red-500/20 hover:text-red-300 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}
      </div>

      {visionSupported ? (
        <button
          type="button"
          onClick={onSnapAndAsk}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-surface-elevated px-3 py-1 text-xs font-medium text-white hover:border-brand/50 hover:bg-brand/15 cursor-pointer transition"
          title="Capture a sharp frame right now and ask FlexCrew to inspect it"
        >
          <Camera className="h-3.5 w-3.5 text-brand-lighter" />
          Snap &amp; Ask now
        </button>
      ) : (
        <p className="m-0 text-center text-xs text-amber-300">
          Your selected model does not report vision support. Switch to a vision model or Live Voice to analyze shared frames.
        </p>
      )}
    </div>
  );
}
