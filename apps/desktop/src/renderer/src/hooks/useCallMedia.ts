import { useCallback, useEffect, useRef, useState } from 'react';
import type { ScreenShareSource } from '../../../shared/types/voice.js';
import { VideoFrameSampler, type SampledVideoFrame } from '../lib/voice/frameSampler.js';

export interface MediaDeviceOption {
  deviceId: string;
  label: string;
}

export interface UseCallMediaOptions {
  /** Called periodically (~0.8 FPS) when live screen/camera video changes during a Realtime call. */
  onLiveFrame?: (frame: SampledVideoFrame, source: 'screen' | 'camera') => void;
  /** Whether continuous live frame streaming should run (true for OpenAI Realtime / Gemini Live). */
  streamLiveFrames: boolean;
  /** Optional saved default camera deviceId from settings. */
  preferredCameraId?: string;
}

/**
 * Headless controller for Camera & Screen/Window sharing during Interactive Call Mode.
 * Supports webcam switching, explicit screen/window picking, and guaranteed MediaStreamTrack cleanup.
 */
export function useCallMedia({
  onLiveFrame,
  streamLiveFrames,
  preferredCameraId,
}: UseCallMediaOptions) {
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [screenSourceName, setScreenSourceName] = useState<string | undefined>(undefined);
  const [cameraDevices, setCameraDevices] = useState<MediaDeviceOption[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>(preferredCameraId ?? '');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSources, setPickerSources] = useState<ScreenShareSource[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraSamplerRef = useRef<VideoFrameSampler | null>(null);
  const screenSamplerRef = useRef<VideoFrameSampler | null>(null);
  const onLiveFrameRef = useRef(onLiveFrame);
  onLiveFrameRef.current = onLiveFrame;

  const refreshCameraDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const cams = all
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${idx + 1}`,
        }));
      setCameraDevices(cams);
    } catch {
      /* optional device listing */
    }
  }, []);

  useEffect(() => {
    if (preferredCameraId !== undefined) setSelectedCameraId(preferredCameraId);
  }, [preferredCameraId]);

  const stopCamera = useCallback(() => {
    setCameraStream((prev) => {
      prev?.getTracks().forEach((t) => t.stop());
      return null;
    });
    cameraSamplerRef.current?.reset();
  }, []);

  const stopScreenShare = useCallback(() => {
    setScreenStream((prev) => {
      prev?.getTracks().forEach((t) => t.stop());
      return null;
    });
    setScreenSourceName(undefined);
    screenSamplerRef.current?.reset();
  }, []);

  const stopAllMedia = useCallback(() => {
    stopCamera();
    stopScreenShare();
    setPickerOpen(false);
    setMediaError(null);
  }, [stopCamera, stopScreenShare]);

  const openCameraWithDevice = useCallback(
    async (deviceId?: string) => {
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
        setCameraStream((prev) => {
          prev?.getTracks().forEach((t) => t.stop());
          return stream;
        });
        cameraSamplerRef.current?.reset();
        const activeId = stream.getVideoTracks()[0]?.getSettings().deviceId;
        if (activeId) setSelectedCameraId(activeId);
        void refreshCameraDevices();
      } catch (e: unknown) {
        setMediaError(
          e instanceof Error && e.name === 'NotAllowedError'
            ? 'Camera permission denied. Enable camera access in Settings → Voice & Crews or System Settings.'
            : 'Could not start camera.'
        );
      }
    },
    [refreshCameraDevices]
  );

  const toggleCamera = useCallback(async () => {
    if (cameraStream) {
      stopCamera();
      return;
    }
    await openCameraWithDevice(selectedCameraId || undefined);
  }, [cameraStream, openCameraWithDevice, selectedCameraId, stopCamera]);

  const selectCameraDevice = useCallback(
    async (deviceId: string) => {
      setSelectedCameraId(deviceId);
      if (cameraStream) {
        await openCameraWithDevice(deviceId || undefined);
      }
    },
    [cameraStream, openCameraWithDevice]
  );

  const openScreenPicker = useCallback(async () => {
    setMediaError(null);
    if (screenStream) {
      stopScreenShare();
      return;
    }
    setPickerOpen(true);
    setPickerLoading(true);
    try {
      const sources = await window.agentApi.listScreenShareSources();
      setPickerSources(sources);
    } catch (e: unknown) {
      setPickerOpen(false);
      setMediaError(
        e instanceof Error
          ? e.message
          : 'Screen Recording permission is required to list windows and displays.'
      );
    } finally {
      setPickerLoading(false);
    }
  }, [screenStream, stopScreenShare]);

  const startScreenShare = useCallback(async (source: ScreenShareSource) => {
    setPickerOpen(false);
    setMediaError(null);
    try {
      await window.agentApi.selectScreenShareSource(source.id);
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 10, max: 15 } },
        audio: false,
      });
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          setScreenStream(null);
          setScreenSourceName(undefined);
        };
      }
      setScreenStream(stream);
      setScreenSourceName(source.name);
    } catch (e: unknown) {
      setMediaError(
        e instanceof Error && e.name === 'NotAllowedError'
          ? 'Screen Recording permission denied. Enable it in System Settings → Privacy & Security.'
          : 'Could not start screen sharing.'
      );
    }
  }, []);

  // Periodic diff-deduplicated visual streaming for Realtime engines (OpenAI Realtime & Gemini Live).
  useEffect(() => {
    if (!streamLiveFrames || (!screenStream && !cameraStream)) return;
    const timer = window.setInterval(() => {
      if (screenStream && screenVideoRef.current) {
        if (!screenSamplerRef.current) screenSamplerRef.current = new VideoFrameSampler();
        const frame = screenSamplerRef.current.sample(screenVideoRef.current, {
          maxEdge: 1024,
          quality: 0.7,
          minDelta: 0.016,
        });
        if (frame?.changed && frame.jpegBase64) {
          onLiveFrameRef.current?.(frame, 'screen');
        }
      }
      if (cameraStream && cameraVideoRef.current) {
        if (!cameraSamplerRef.current) cameraSamplerRef.current = new VideoFrameSampler();
        const frame = cameraSamplerRef.current.sample(cameraVideoRef.current, {
          maxEdge: 768,
          quality: 0.68,
          minDelta: 0.025,
        });
        if (frame?.changed && frame.jpegBase64) {
          onLiveFrameRef.current?.(frame, 'camera');
        }
      }
    }, 1250);
    return () => window.clearInterval(timer);
  }, [streamLiveFrames, screenStream, cameraStream]);

  useEffect(() => {
    return () => {
      stopAllMedia();
    };
  }, [stopAllMedia]);

  /** Capture the freshest snapshot on-demand (used for Cascade vision turns & "Snap & Ask"). */
  const captureSnapshot = useCallback((): { frame: SampledVideoFrame; source: 'screen' | 'camera' } | null => {
    if (screenStream && screenVideoRef.current) {
      if (!screenSamplerRef.current) screenSamplerRef.current = new VideoFrameSampler();
      const frame = screenSamplerRef.current.sample(screenVideoRef.current, {
        maxEdge: 1280,
        quality: 0.78,
        force: true,
      });
      if (frame?.jpegBase64) return { frame, source: 'screen' };
    }
    if (cameraStream && cameraVideoRef.current) {
      if (!cameraSamplerRef.current) cameraSamplerRef.current = new VideoFrameSampler();
      const frame = cameraSamplerRef.current.sample(cameraVideoRef.current, {
        maxEdge: 960,
        quality: 0.75,
        force: true,
      });
      if (frame?.jpegBase64) return { frame, source: 'camera' };
    }
    return null;
  }, [screenStream, cameraStream]);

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
    clearMediaError: () => setMediaError(null),
    toggleCamera,
    openScreenPicker,
    startScreenShare,
    stopCamera,
    stopScreenShare,
    stopAllMedia,
    captureSnapshot,
  };
}
