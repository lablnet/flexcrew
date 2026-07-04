import { useCallback, useEffect, useRef, useState } from 'react';
import type { ScreenShareSource } from '../../../shared/types/voice.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { VideoFrameSampler, type SampledVideoFrame } from '../lib/voice/frameSampler.js';
import type { VisualSource } from '../lib/voice/engines/index.js';

export interface MediaDeviceOption {
  deviceId: string;
  label: string;
}

export interface UseCallMediaOptions {
  /** Called periodically (~0.8 FPS) when live screen/camera video changes during a Realtime call. */
  onLiveFrame?: (frame: SampledVideoFrame, source: VisualSource) => void;
  /** Whether continuous live frame streaming should run (true for OpenAI Realtime / Gemini Live). */
  streamLiveFrames: boolean;
  /** Optional saved default camera deviceId from settings. */
  preferredCameraId?: string;
}

function stopTracks(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}

/**
 * Headless controller for Camera & Screen/Window sharing during Interactive Call Mode.
 *
 * Streams are owned by refs (the source of truth) and mirrored into state only for rendering,
 * so tracks are stopped exactly once outside React updaters, on unmount too. Each pending
 * open carries a token; turning a source off (or opening it again) while `getUserMedia` /
 * `getDisplayMedia` is still pending invalidates the token and the late stream is stopped.
 */
export function useCallMedia({ onLiveFrame, streamLiveFrames, preferredCameraId }: UseCallMediaOptions) {
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [screenSourceName, setScreenSourceName] = useState<string | undefined>(undefined);
  const [cameraDevices, setCameraDevices] = useState<MediaDeviceOption[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>(preferredCameraId ?? '');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSources, setPickerSources] = useState<ScreenShareSource[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const cameraRef = useRef<MediaStream | null>(null);
  const screenRef = useRef<MediaStream | null>(null);
  /** Incremented to cancel an in-flight camera/screen open. */
  const cameraTokenRef = useRef(0);
  const screenTokenRef = useRef(0);
  const cameraPendingRef = useRef(false);
  const mountedRef = useRef(true);

  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraSamplerRef = useRef<VideoFrameSampler | null>(null);
  const screenSamplerRef = useRef<VideoFrameSampler | null>(null);
  const onLiveFrameRef = useRef(onLiveFrame);
  onLiveFrameRef.current = onLiveFrame;

  const commitCamera = useCallback((stream: MediaStream | null) => {
    if (cameraRef.current !== stream) stopTracks(cameraRef.current);
    cameraRef.current = stream;
    cameraSamplerRef.current?.reset();
    if (mountedRef.current) setCameraStream(stream);
  }, []);

  const commitScreen = useCallback((stream: MediaStream | null, name?: string) => {
    if (screenRef.current !== stream) stopTracks(screenRef.current);
    screenRef.current = stream;
    screenSamplerRef.current?.reset();
    if (mountedRef.current) {
      setScreenStream(stream);
      setScreenSourceName(stream ? name : undefined);
    }
  }, []);

  const refreshCameraDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      if (!mountedRef.current) return;
      setCameraDevices(
        all
          .filter((d) => d.kind === 'videoinput')
          .map((d, idx) => ({ deviceId: d.deviceId, label: d.label || `Camera ${idx + 1}` }))
      );
    } catch {
      /* optional device listing */
    }
  }, []);

  useEffect(() => {
    if (preferredCameraId !== undefined) setSelectedCameraId(preferredCameraId);
  }, [preferredCameraId]);

  const stopCamera = useCallback(() => {
    cameraTokenRef.current++;
    cameraPendingRef.current = false;
    commitCamera(null);
  }, [commitCamera]);

  const stopScreenShare = useCallback(() => {
    screenTokenRef.current++;
    commitScreen(null);
  }, [commitScreen]);

  const stopAllMedia = useCallback(() => {
    stopCamera();
    stopScreenShare();
    if (mountedRef.current) {
      setPickerOpen(false);
      setMediaError(null);
    }
  }, [stopCamera, stopScreenShare]);

  const openCameraWithDevice = useCallback(
    async (deviceId?: string) => {
      const token = ++cameraTokenRef.current;
      cameraPendingRef.current = true;
      setMediaError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
            width: { ideal: 960 },
            height: { ideal: 540 },
            frameRate: { ideal: 15, max: 24 },
          },
          audio: false,
        });
        if (token !== cameraTokenRef.current || !mountedRef.current) {
          stopTracks(stream); // turned off (or reopened) while the permission prompt was up
          return;
        }
        cameraPendingRef.current = false;
        commitCamera(stream);
        const activeId = stream.getVideoTracks()[0]?.getSettings().deviceId;
        if (activeId) setSelectedCameraId(activeId);
        void refreshCameraDevices();
      } catch (e: unknown) {
        if (token !== cameraTokenRef.current || !mountedRef.current) return;
        cameraPendingRef.current = false;
        setMediaError(
          e instanceof Error && e.name === 'NotAllowedError'
            ? 'Camera permission denied. Enable camera access in Settings → Voice or your computer’s privacy settings.'
            : 'Could not start camera.'
        );
      }
    },
    [commitCamera, refreshCameraDevices]
  );

  const toggleCamera = useCallback(async () => {
    // A pending open counts as "on": toggling cancels it instead of opening a second camera.
    if (cameraRef.current || cameraPendingRef.current) {
      stopCamera();
      return;
    }
    await openCameraWithDevice(selectedCameraId || undefined);
  }, [openCameraWithDevice, selectedCameraId, stopCamera]);

  const selectCameraDevice = useCallback(
    async (deviceId: string) => {
      setSelectedCameraId(deviceId);
      if (cameraRef.current) await openCameraWithDevice(deviceId || undefined);
    },
    [openCameraWithDevice]
  );

  const openScreenPicker = useCallback(async () => {
    setMediaError(null);
    if (screenRef.current) {
      stopScreenShare();
      return;
    }
    setPickerOpen(true);
    setPickerLoading(true);
    try {
      const sources = await window.agentApi.listScreenShareSources();
      if (mountedRef.current) setPickerSources(sources);
    } catch (e: unknown) {
      if (!mountedRef.current) return;
      setPickerOpen(false);
      setMediaError(ipcErrorMessage(e, 'Screen Recording permission is required to list windows and displays.'));
    } finally {
      if (mountedRef.current) setPickerLoading(false);
    }
  }, [stopScreenShare]);

  const startScreenShare = useCallback(
    async (source: ScreenShareSource) => {
      const token = ++screenTokenRef.current;
      setPickerOpen(false);
      setMediaError(null);
      try {
        await window.agentApi.selectScreenShareSource(source.id);
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 10, max: 15 } },
          audio: false,
        });
        if (token !== screenTokenRef.current || !mountedRef.current) {
          stopTracks(stream);
          return;
        }
        const track = stream.getVideoTracks()[0];
        if (track) {
          // The OS "Stop sharing" control ends the track; only clear it if it is still ours.
          track.onended = () => {
            if (screenRef.current === stream) stopScreenShare();
          };
        }
        commitScreen(stream, source.name);
      } catch (e: unknown) {
        if (token !== screenTokenRef.current || !mountedRef.current) return;
        setMediaError(
          e instanceof Error && e.name === 'NotAllowedError'
            ? 'Screen Recording permission denied. Enable it in System Settings → Privacy & Security.'
            : 'Could not start screen sharing.'
        );
      }
    },
    [commitScreen, stopScreenShare]
  );

  // Periodic diff-deduplicated visual streaming for Realtime engines (OpenAI Realtime & Gemini Live).
  useEffect(() => {
    if (!streamLiveFrames || (!screenStream && !cameraStream)) return;
    const timer = window.setInterval(() => {
      if (screenStream && screenVideoRef.current) {
        screenSamplerRef.current ??= new VideoFrameSampler();
        const frame = screenSamplerRef.current.sample(screenVideoRef.current, { maxEdge: 1024, quality: 0.7, minDelta: 0.016 });
        if (frame?.changed && frame.jpegBase64) onLiveFrameRef.current?.(frame, 'screen');
      }
      if (cameraStream && cameraVideoRef.current) {
        cameraSamplerRef.current ??= new VideoFrameSampler();
        const frame = cameraSamplerRef.current.sample(cameraVideoRef.current, { maxEdge: 768, quality: 0.68, minDelta: 0.025 });
        if (frame?.changed && frame.jpegBase64) onLiveFrameRef.current?.(frame, 'camera');
      }
    }, 1250);
    return () => window.clearInterval(timer);
  }, [streamLiveFrames, screenStream, cameraStream]);

  // Release hardware on unmount straight from the refs (state updaters do not run then).
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cameraTokenRef.current++;
      screenTokenRef.current++;
      cameraPendingRef.current = false;
      stopTracks(cameraRef.current);
      stopTracks(screenRef.current);
      cameraRef.current = null;
      screenRef.current = null;
    };
  }, []);

  /** Capture the freshest snapshot on-demand (used for Cascade vision turns & "Snap & Ask"). */
  const captureSnapshot = useCallback((): { frame: SampledVideoFrame; source: VisualSource } | null => {
    if (screenRef.current && screenVideoRef.current) {
      screenSamplerRef.current ??= new VideoFrameSampler();
      const frame = screenSamplerRef.current.sample(screenVideoRef.current, { maxEdge: 1280, quality: 0.78, force: true });
      if (frame?.jpegBase64) return { frame, source: 'screen' };
    }
    if (cameraRef.current && cameraVideoRef.current) {
      cameraSamplerRef.current ??= new VideoFrameSampler();
      const frame = cameraSamplerRef.current.sample(cameraVideoRef.current, { maxEdge: 960, quality: 0.75, force: true });
      if (frame?.jpegBase64) return { frame, source: 'camera' };
    }
    return null;
  }, []);

  const hasScreenShare = useCallback(() => !!screenRef.current, []);
  const hasCamera = useCallback(() => !!cameraRef.current, []);
  const clearMediaError = useCallback(() => setMediaError(null), []);

  return {
    cameraStream,
    screenStream,
    cameraEnabled: !!cameraStream,
    screenShareEnabled: !!screenStream,
    screenSourceName,
    cameraDevices,
    selectedCameraId,
    selectCameraDevice,
    cameraVideoRef,
    screenVideoRef,
    pickerOpen,
    setPickerOpen,
    pickerSources,
    pickerLoading,
    mediaError,
    clearMediaError,
    toggleCamera,
    openScreenPicker,
    startScreenShare,
    stopCamera,
    stopScreenShare,
    stopAllMedia,
    captureSnapshot,
    hasScreenShare,
    hasCamera,
  };
}

export type CallMediaController = ReturnType<typeof useCallMedia>;
