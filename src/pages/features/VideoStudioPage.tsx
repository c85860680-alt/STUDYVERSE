import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Clapperboard,
  Download,
  Film,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiPost } from '../../lib/api';
import { compressImageFile } from '../../lib/documentProcessor';
import { useApp } from '../../context/AppContext';
import { CursorClickLoader } from '../../components/Brand';

type VideoMode = '2d' | '3d';
type VideoAspect = '16:9' | '9:16';
type VideoResolution = '360p' | '720p' | '1080p' | '4k';

const VIDEO_STYLES_2D = [
  { id: 'cartoon', label: '2D Cartoon Animation', desc: 'Cel-shaded frame-by-frame motion' },
  { id: 'anime', label: 'Anime Animation', desc: 'Dynamic anime pan & line art' },
  { id: 'educational', label: '2D Explainer', desc: 'Clean flat vector motion graphics' },
  { id: 'whiteboard', label: 'Whiteboard Sketch', desc: 'Marker reveal educational animation' },
];

const VIDEO_STYLES_3D = [
  { id: 'educational', label: '3D Science Model', desc: 'Orbital cutaway 3D visualization' },
  { id: 'cinematic', label: '3D Cinematic CGI', desc: 'Volumetric lighting & dolly shot' },
  { id: 'cartoon', label: '3D Animated Cartoon', desc: 'Sculpted characters & soft shadows' },
  { id: 'environment', label: '3D Flythrough', desc: 'Deep parallax terrain & lighting' },
];

interface RefFrame {
  id: string;
  base64: string;
  mimeType: string;
  preview: string;
  name: string;
}

interface GeneratedScene {
  id: string;
  interactionId: string;
  videoBase64: string;
  mimeType: string;
  prompt: string;
  mode: VideoMode;
  style: string;
  aspectRatio: VideoAspect;
  duration: string;
  resolution: VideoResolution;
  modelUsed: string;
}

export const VideoStudioPage: React.FC = () => {
  const { profile, creditSummary, refreshCredits, setRoute } = useApp();
  const [mode, setMode] = useState<VideoMode>('2d');
  const [style, setStyle] = useState('educational');
  const [aspectRatio, setAspectRatio] = useState<VideoAspect>('16:9');
  const [duration, setDuration] = useState('6');
  const [resolution, setResolution] = useState<VideoResolution>('1080p');
  const [prompt, setPrompt] = useState('');
  const [extendFromSelected, setExtendFromSelected] = useState(false);
  const [startImage, setStartImage] = useState<RefFrame | null>(null);
  const [refImages, setRefImages] = useState<RefFrame[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [scenes, setScenes] = useState<GeneratedScene[]>([]);
  const [selected, setSelected] = useState<GeneratedScene | null>(null);
  const startFileRef = useRef<HTMLInputElement | null>(null);
  const refFileRef = useRef<HTMLInputElement | null>(null);

  const videoCost = creditSummary?.featureCosts?.['video-studio'] ?? 25;
  const isGuestRestricted =
    Boolean(profile?.isGuest) &&
    Array.isArray(creditSummary?.allowedFeatures) &&
    !creditSummary.allowedFeatures.includes('video-studio');

  const activeStyles = mode === '2d' ? VIDEO_STYLES_2D : VIDEO_STYLES_3D;

  const switchMode = (nextMode: VideoMode) => {
    setMode(nextMode);
    const list = nextMode === '2d' ? VIDEO_STYLES_2D : VIDEO_STYLES_3D;
    if (!list.some((s) => s.id === style)) {
      setStyle(list[0].id);
    }
  };

  const handleStartUpload = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    try {
      const c = await compressImageFile(file, 2 * 1024 * 1024);
      setStartImage({
        id: `start_${Date.now()}`,
        base64: c.base64Data,
        mimeType: c.mimeType,
        preview: c.dataUrl,
        name: file.name,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load start frame image.');
    }
  };

  const handleRefUpload = async (file: File | undefined) => {
    if (!file) return;
    if (refImages.length >= 6) {
      setError('Up to 6 reference images are supported per video request.');
      return;
    }
    setError('');
    try {
      const c = await compressImageFile(file, 1.5 * 1024 * 1024);
      setRefImages((prev) => [
        ...prev,
        {
          id: `ref_${Date.now()}_${prev.length}`,
          base64: c.base64Data,
          mimeType: c.mimeType,
          preview: c.dataUrl,
          name: file.name,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add reference image.');
    }
  };

  const generateVideo = async () => {
    if (!prompt.trim()) {
      setError('Enter a clear prompt describing the scene and motion.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await apiPost<{
        interactionId: string;
        videoBase64: string;
        mimeType: string;
        mode: VideoMode;
        style: string;
        aspectRatio: VideoAspect;
        duration: string;
        resolution: VideoResolution;
        modelUsed: string;
      }>('/api/studio/video', {
        prompt: prompt.trim(),
        mode,
        style,
        aspectRatio,
        duration: `${duration}s`,
        resolution,
        startImageBase64: startImage?.base64 || '',
        startImageMimeType: startImage?.mimeType || 'image/jpeg',
        referenceImages: refImages.map((r) => ({ base64: r.base64, mimeType: r.mimeType })),
        previousInteractionId: extendFromSelected && selected?.interactionId ? selected.interactionId : '',
      });

      const scene: GeneratedScene = {
        id: `vid_${Date.now()}`,
        interactionId: res.interactionId,
        videoBase64: res.videoBase64,
        mimeType: res.mimeType,
        prompt: prompt.trim(),
        mode: res.mode,
        style: res.style,
        aspectRatio: res.aspectRatio,
        duration: res.duration,
        resolution: res.resolution,
        modelUsed: res.modelUsed,
      };
      setScenes((prev) => [scene, ...prev]);
      setSelected(scene);
      void refreshCredits();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Video generation failed. Credits were refunded.');
      void refreshCredits();
    } finally {
      setBusy(false);
    }
  };

  const downloadVideo = (scene: GeneratedScene) => {
    const link = document.createElement('a');
    link.href = `data:${scene.mimeType};base64,${scene.videoBase64}`;
    link.download = `studyverse-${scene.mode}-${scene.resolution}-${scene.id}.mp4`;
    link.click();
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-gradient-to-r from-[#3978F6] via-[#7047EB] to-[#E83E8C] text-white p-6 flex flex-wrap items-center justify-between gap-4 shadow-md">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-white/20 backdrop-blur flex items-center justify-center">
            <Clapperboard className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold">AI Video Generator</h2>
            <p className="text-xs text-white/85">
              Separate true 2D & 3D animation studio · text-to-video · image-to-video · multi-scene up to 4K
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 bg-black/20 rounded-xl px-3.5 py-2 text-xs font-bold">
          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
          <span>{videoCost} credits / scene</span>
        </div>
      </div>

      {isGuestRestricted && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              AI Video Generation is restricted on the Guest Account. Sign in with a registered account to generate 2D & 3D videos.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setRoute('auth')}
            className="rounded-xl bg-[#7047EB] text-white px-4 py-2 text-xs font-bold cursor-pointer"
          >
            Sign In
          </button>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-5 rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5">
          {/* True 2D vs 3D Video Toggle */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Animation Mode (distinct 2D & 3D output)
            </label>
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21]">
              <button
                type="button"
                onClick={() => switchMode('2d')}
                className={`py-2.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                  mode === '2d'
                    ? 'bg-gradient-to-r from-[#E83E8C] to-[#FF914D] text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                2D Video Mode
              </button>
              <button
                type="button"
                onClick={() => switchMode('3d')}
                className={`py-2.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                  mode === '3d'
                    ? 'bg-gradient-to-r from-[#3978F6] to-[#7047EB] text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                3D Video Mode
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {activeStyles.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setStyle(item.id)}
                className={`text-left rounded-xl border p-2.5 transition cursor-pointer ${
                  style === item.id
                    ? 'border-[#7047EB] bg-[#7047EB]/10 dark:bg-[#7047EB]/20'
                    : 'border-[#E4E7F5] dark:border-[#222B52]'
                }`}
              >
                <div className="text-xs font-bold text-[#10152B] dark:text-white">{item.label}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.desc}</div>
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">Scene Prompt</label>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={4}
              placeholder={
                mode === '2d'
                  ? 'e.g., 2D animated student walking across a painted sunset bridge as floating glowing math equations animate smoothly...'
                  : 'e.g., Smooth 3D orbital camera around a glowing solar system model with realistic shadows and planetary rings...'
              }
              className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-3 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Aspect</label>
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as VideoAspect)}
                className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-2.5 py-2 text-xs font-semibold text-[#10152B] dark:text-white"
              >
                <option value="16:9">16:9</option>
                <option value="9:16">9:16</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Duration</label>
              <select
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-2.5 py-2 text-xs font-semibold text-[#10152B] dark:text-white"
              >
                <option value="4">4 sec</option>
                <option value="6">6 sec</option>
                <option value="10">10 sec</option>
                <option value="15">15 sec</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Resolution</label>
              <select
                value={resolution}
                onChange={(e) => setResolution(e.target.value as VideoResolution)}
                className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-2.5 py-2 text-xs font-semibold text-[#10152B] dark:text-white"
              >
                <option value="360p">360p</option>
                <option value="720p">720p</option>
                <option value="1080p">1080p</option>
                <option value="4k">4K UHD</option>
              </select>
            </div>
          </div>

          {/* Start Frame & Reference Images */}
          <div className="space-y-2.5">
            <input
              ref={startFileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => void handleStartUpload(e.target.files?.[0])}
            />
            <input
              ref={refFileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => void handleRefUpload(e.target.files?.[0])}
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => startFileRef.current?.click()}
                className="flex-1 rounded-xl border border-dashed border-[#3978F6]/50 bg-[#3978F6]/5 py-2.5 text-xs font-bold text-[#3978F6] dark:text-[#93C5FD] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {startImage ? 'Replace Start Frame' : 'Start Image (I2V)'}
              </button>
              <button
                type="button"
                onClick={() => refFileRef.current?.click()}
                className="flex-1 rounded-xl border border-dashed border-[#7047EB]/50 bg-[#7047EB]/5 py-2.5 text-xs font-bold text-[#7047EB] dark:text-[#C4B5FD] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Ref Image ({refImages.length}/6)
              </button>
            </div>
            {(startImage || refImages.length > 0) && (
              <div className="flex flex-wrap gap-2">
                {startImage && (
                  <div className="relative rounded-lg overflow-hidden border border-[#3978F6]">
                    <img src={startImage.preview} alt="Start frame" className="w-14 h-14 object-cover" />
                    <button
                      type="button"
                      onClick={() => setStartImage(null)}
                      className="absolute top-0.5 right-0.5 bg-black/70 text-white rounded-full p-0.5 cursor-pointer"
                      aria-label="Remove start image"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                )}
                {refImages.map((img) => (
                  <div key={img.id} className="relative rounded-lg overflow-hidden border border-[#7047EB]">
                    <img src={img.preview} alt={img.name} className="w-14 h-14 object-cover" />
                    <button
                      type="button"
                      onClick={() => setRefImages((prev) => prev.filter((x) => x.id !== img.id))}
                      className="absolute top-0.5 right-0.5 bg-black/70 text-white rounded-full p-0.5 cursor-pointer"
                      aria-label="Remove reference"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {selected?.interactionId && (
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={extendFromSelected}
                onChange={(e) => setExtendFromSelected(e.target.checked)}
                className="rounded accent-[#7047EB]"
              />
              Continue as next scene from selected video (multi-scene)
            </label>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-900/25 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            disabled={busy || isGuestRestricted}
            onClick={() => void generateVideo()}
            className="w-full rounded-xl py-3 text-sm font-extrabold text-white sv-gradient-bg flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer shadow-md"
          >
            {busy ? <CursorClickLoader size="xs" tone="light" /> : <Film className="w-4 h-4" />}
            {busy ? `Rendering ${mode.toUpperCase()} ${resolution} Video...` : `Generate ${mode.toUpperCase()} Video (${videoCost} credits)`}
          </button>
          <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
            Credits are automatically refunded if rendering fails or paid API billing is not enabled.
          </p>
        </div>

        <div className="lg:col-span-7 space-y-5">
          <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5 min-h-[380px] flex flex-col">
            {selected ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="text-xs font-bold text-[#3978F6] dark:text-[#93C5FD]">
                    {selected.mode.toUpperCase()} · {selected.style} · {selected.duration} · {selected.aspectRatio} · {selected.resolution.toUpperCase()} · {selected.modelUsed}
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadVideo(selected)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#10152B] dark:bg-white text-white dark:text-[#10152B] px-3 py-1.5 text-xs font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download MP4
                  </button>
                </div>
                <video
                  key={selected.id}
                  controls
                  className="w-full max-h-[440px] rounded-xl bg-black border border-[#E4E7F5] dark:border-[#222B52]"
                  src={`data:${selected.mimeType};base64,${selected.videoBase64}`}
                />
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{selected.prompt}</p>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-16">
                <Clapperboard className="w-12 h-12 text-slate-300 dark:text-slate-600 mb-3" />
                <div className="text-sm font-bold text-[#10152B] dark:text-white">Your generated video scene will appear here</div>
                <p className="mt-1 text-xs text-slate-500 max-w-sm">
                  Powered by gemini-omni-1.2-flash (paid tier required). Supports true 2D animation, true 3D CGI, image-to-video, reference images, and multi-scene continuation up to 4K.
                </p>
              </div>
            )}
          </div>

          {scenes.length > 0 && (
            <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-4 space-y-2">
              <div className="text-xs font-bold text-[#10152B] dark:text-white">Generated Scenes ({scenes.length})</div>
              <div className="space-y-2">
                {scenes.map((sc, idx) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => setSelected(sc)}
                    className={`w-full text-left rounded-xl border p-3 transition cursor-pointer ${
                      selected?.id === sc.id
                        ? 'border-[#7047EB] bg-[#7047EB]/8'
                        : 'border-[#E4E7F5] dark:border-[#222B52]'
                    }`}
                  >
                    <div className="text-xs font-bold text-[#10152B] dark:text-white">
                      Scene {scenes.length - idx} · {sc.mode.toUpperCase()} {sc.resolution.toUpperCase()} · {sc.duration}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{sc.prompt}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
