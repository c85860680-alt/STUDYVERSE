import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Image as ImageIcon,
  Layers,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { apiPost } from '../../lib/api';
import { compressImageFile } from '../../lib/documentProcessor';
import { useApp } from '../../context/AppContext';
import { CursorClickLoader } from '../../components/Brand';

type PhotoMode = '2d' | '3d';
type AspectRatio = '1:1' | '3:4' | '4:3' | '9:16' | '16:9';
type ImageResolution = '1K' | '2K' | '4K';

const STYLES_2D = [
  { id: 'cartoon', label: '2D Cartoon', desc: 'Crisp ink outlines & cel fills' },
  { id: 'anime', label: 'Anime Artwork', desc: 'Studio hand-drawn anime visual' },
  { id: 'educational', label: 'Educational', desc: 'Clean textbook vector callouts' },
  { id: 'vector', label: 'Flat Vector', desc: 'Minimal solid geometric shapes' },
  { id: 'character', label: '2D Character', desc: 'Turnaround character design sheet' },
  { id: 'background', label: '2D Background', desc: 'Hand-painted layered scenery' },
  { id: 'diagram', label: '2D Diagram', desc: 'Labeled schematic layout' },
];

const STYLES_3D = [
  { id: 'educational', label: '3D Cutaway Model', desc: 'Layered anatomical/science depth' },
  { id: 'character', label: '3D Character', desc: 'Studio rim light & soft subsurface' },
  { id: 'cartoon', label: '3D Cartoon Model', desc: 'Sculpted vinyl/animated movie look' },
  { id: 'object', label: 'Realistic 3D Object', desc: 'Accurate PBR textures & shadows' },
  { id: 'environment', label: '3D Environment', desc: 'Volumetric light & deep terrain' },
  { id: 'product', label: '3D Product Render', desc: 'Cyclorama reflections & contact shadow' },
];

interface GeneratedPhoto {
  id: string;
  imageBase64: string;
  mimeType: string;
  prompt: string;
  mode: PhotoMode;
  style: string;
  aspectRatio: AspectRatio;
  resolution: ImageResolution;
  modelUsed: string;
  createdAt: string;
}

export const PhotoStudioPage: React.FC = () => {
  const { profile, creditSummary, refreshCredits, setRoute } = useApp();
  const [mode, setMode] = useState<PhotoMode>('2d');
  const [style, setStyle] = useState<string>('educational');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [resolution, setResolution] = useState<ImageResolution>('2K');
  const [prompt, setPrompt] = useState('');
  const [editInstruction, setEditInstruction] = useState('');
  const [refImage, setRefImage] = useState<{ base64: string; mimeType: string; name: string; preview: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [gallery, setGallery] = useState<GeneratedPhoto[]>([]);
  const [selected, setSelected] = useState<GeneratedPhoto | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const photoCost = creditSummary?.featureCosts?.['photo-studio'] ?? 10;
  const isGuestRestricted =
    Boolean(profile?.isGuest) &&
    Array.isArray(creditSummary?.allowedFeatures) &&
    !creditSummary.allowedFeatures.includes('photo-studio');

  const activeStyles = mode === '2d' ? STYLES_2D : STYLES_3D;

  const switchMode = (nextMode: PhotoMode) => {
    setMode(nextMode);
    const list = nextMode === '2d' ? STYLES_2D : STYLES_3D;
    if (!list.some((s) => s.id === style)) {
      setStyle(list[0].id);
    }
  };

  const handleReferenceUpload = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    try {
      const compressed = await compressImageFile(file, 2 * 1024 * 1024);
      setRefImage({
        base64: compressed.base64Data,
        mimeType: compressed.mimeType,
        name: file.name,
        preview: compressed.dataUrl,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load reference photo.');
    }
  };

  const generatePhoto = async (customEdit = '') => {
    if (!prompt.trim()) {
      setError('Enter a clear prompt describing the photo or illustration you want.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const useRefBase64 = customEdit && selected ? selected.imageBase64 : refImage?.base64 || '';
      const useRefMime = customEdit && selected ? selected.mimeType : refImage?.mimeType || 'image/jpeg';

      const res = await apiPost<{
        imageBase64: string;
        mimeType: string;
        mode: PhotoMode;
        style: string;
        aspectRatio: AspectRatio;
        resolution: ImageResolution;
        modelUsed: string;
      }>('/api/studio/photo', {
        prompt: prompt.trim(),
        mode,
        style,
        aspectRatio,
        resolution,
        referenceImageBase64: useRefBase64,
        referenceMimeType: useRefMime,
        editInstruction: customEdit.trim(),
      });

      const created: GeneratedPhoto = {
        id: `img_${Date.now()}`,
        imageBase64: res.imageBase64,
        mimeType: res.mimeType,
        prompt: customEdit ? `${prompt.trim()} — Edit: ${customEdit.trim()}` : prompt.trim(),
        mode: res.mode,
        style: res.style,
        aspectRatio: res.aspectRatio,
        resolution: res.resolution,
        modelUsed: res.modelUsed,
        createdAt: new Date().toLocaleTimeString(),
      };
      setGallery((prev) => [created, ...prev]);
      setSelected(created);
      if (customEdit) setEditInstruction('');
      void refreshCredits();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image generation failed. Credits were refunded.');
      void refreshCredits();
    } finally {
      setBusy(false);
    }
  };

  const downloadImage = (img: GeneratedPhoto) => {
    const ext = img.mimeType.includes('jpeg') ? 'jpg' : 'png';
    const link = document.createElement('a');
    link.href = `data:${img.mimeType};base64,${img.imageBase64}`;
    link.download = `studyverse-${img.mode}-${img.resolution.toLowerCase()}-${img.id}.${ext}`;
    link.click();
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-gradient-to-r from-[#E83E8C] via-[#9333EA] to-[#7047EB] text-white p-6 flex flex-wrap items-center justify-between gap-4 shadow-md">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-white/20 backdrop-blur flex items-center justify-center">
            <ImageIcon className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold">AI Photo Generator</h2>
            <p className="text-xs text-white/85">
              Separate true 2D artwork & 3D render studio · up to 4K · reference photos · edit & download
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 bg-black/20 rounded-xl px-3.5 py-2 text-xs font-bold">
          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
          <span>{photoCost} credits / image</span>
        </div>
      </div>

      {isGuestRestricted && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              AI Photo Generation is restricted on the Guest Account. Sign in with a registered account to generate 2D & 3D images.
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
        {/* Controls */}
        <div className="lg:col-span-5 space-y-5 rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5">
          {/* Actual 2D vs 3D Toggle */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Visual Mode (changes real rendering pipeline)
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
                2D Artwork Mode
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
                3D Render Mode
              </button>
            </div>
          </div>

          {/* Sub-style cards */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-2 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#7047EB]" />
              {mode === '2d' ? '2D Illustration Style' : '3D Render Style'}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {activeStyles.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStyle(item.id)}
                  className={`text-left rounded-xl border p-2.5 transition cursor-pointer ${
                    style === item.id
                      ? 'border-[#7047EB] bg-[#7047EB]/10 dark:bg-[#7047EB]/20'
                      : 'border-[#E4E7F5] dark:border-[#222B52] hover:border-[#7047EB]/40'
                  }`}
                >
                  <div className="text-xs font-bold text-[#10152B] dark:text-white">{item.label}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{item.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Prompt */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">Image Prompt</label>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={4}
              placeholder={
                mode === '2d'
                  ? 'e.g., Flat 2D educational illustration showing photosynthesis inside a plant leaf with sunlight, CO2, and oxygen arrows...'
                  : 'e.g., Detailed 3D cutaway educational model of a human heart on a clean studio pedestal with soft rim lighting...'
              }
              className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-3 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
            />
          </div>

          {/* Aspect Ratio & Resolution */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">Aspect Ratio</label>
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-xs font-semibold text-[#10152B] dark:text-white"
              >
                <option value="16:9">16:9 Landscape</option>
                <option value="1:1">1:1 Square</option>
                <option value="4:3">4:3 Standard</option>
                <option value="3:4">3:4 Portrait</option>
                <option value="9:16">9:16 Vertical</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">Output Resolution</label>
              <select
                value={resolution}
                onChange={(e) => setResolution(e.target.value as ImageResolution)}
                className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-xs font-semibold text-[#10152B] dark:text-white"
              >
                <option value="1K">1K Fast</option>
                <option value="2K">2K High Detail</option>
                <option value="4K">4K Ultra HD</option>
              </select>
            </div>
          </div>

          {/* Reference Photo */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
              Reference Photo (optional)
            </label>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => void handleReferenceUpload(e.target.files?.[0])}
            />
            {refImage ? (
              <div className="flex items-center gap-3 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] p-2 bg-[#F5F6FC] dark:bg-[#0B0F21]">
                <img src={refImage.preview} alt="Reference" className="w-12 h-12 rounded-lg object-cover" />
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-bold text-[#10152B] dark:text-white truncate">{refImage.name}</div>
                  <div className="text-[11px] text-slate-500">Attached for style / subject guidance</div>
                </div>
                <button
                  type="button"
                  onClick={() => setRefImage(null)}
                  className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                  aria-label="Remove reference image"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full rounded-xl border border-dashed border-[#7047EB]/50 bg-[#7047EB]/5 py-3 text-xs font-bold text-[#7047EB] dark:text-[#C4B5FD] flex items-center justify-center gap-2 hover:bg-[#7047EB]/10 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Upload Reference Photo
              </button>
            )}
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-900/25 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            disabled={busy || isGuestRestricted}
            onClick={() => void generatePhoto('')}
            className="w-full rounded-xl py-3 text-sm font-extrabold text-white sv-gradient-bg flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer shadow-md"
          >
            {busy ? <CursorClickLoader size="xs" tone="light" /> : <Sparkles className="w-4 h-4" />}
            {busy ? `Generating ${mode.toUpperCase()} ${resolution} Image...` : `Generate ${mode.toUpperCase()} Photo (${photoCost} credits)`}
          </button>
          <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
            Credits are automatically refunded if image generation fails.
          </p>
        </div>

        {/* Preview & Edit Panel */}
        <div className="lg:col-span-7 space-y-5">
          <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5 min-h-[380px] flex flex-col">
            {selected ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="text-xs font-bold text-[#7047EB] dark:text-[#C4B5FD]">
                    {selected.mode.toUpperCase()} · {selected.style} · {selected.aspectRatio} · {selected.resolution} · {selected.modelUsed}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void generatePhoto('')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7F5] dark:border-[#222B52] px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Regenerate
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadImage(selected)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#10152B] dark:bg-white text-white dark:text-[#10152B] px-3 py-1.5 text-xs font-bold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </button>
                  </div>
                </div>
                <div className="flex-1 rounded-xl bg-[#0B0F21]/5 dark:bg-[#0B0F21] flex items-center justify-center overflow-hidden border border-[#E4E7F5] dark:border-[#222B52]">
                  <img
                    src={`data:${selected.mimeType};base64,${selected.imageBase64}`}
                    alt={selected.prompt}
                    className="max-h-[460px] w-auto object-contain"
                  />
                </div>
                {/* Edit generated image */}
                <div className="mt-4 flex gap-2">
                  <input
                    type="text"
                    value={editInstruction}
                    onChange={(e) => setEditInstruction(e.target.value)}
                    placeholder="Edit this image (e.g., brighten sky, add clear labels, change color palette)..."
                    className="flex-1 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-xs text-[#10152B] dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={busy || !editInstruction.trim() || isGuestRestricted}
                    onClick={() => void generatePhoto(editInstruction)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#7047EB] text-white px-4 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    Apply Edit
                  </button>
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-16">
                <ImageIcon className="w-12 h-12 text-slate-300 dark:text-slate-600 mb-3" />
                <div className="text-sm font-bold text-[#10152B] dark:text-white">Your generated image will appear here</div>
                <p className="mt-1 text-xs text-slate-500 max-w-sm">
                  Switch between true 2D Artwork Mode and true 3D Render Mode, choose up to 4K resolution, and optionally upload a reference photo.
                </p>
              </div>
            )}
          </div>

          {gallery.length > 1 && (
            <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-4">
              <div className="text-xs font-bold text-[#10152B] dark:text-white mb-3">Session Gallery ({gallery.length})</div>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                {gallery.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelected(item)}
                    className={`rounded-xl overflow-hidden border-2 transition cursor-pointer ${
                      selected?.id === item.id ? 'border-[#7047EB]' : 'border-transparent'
                    }`}
                  >
                    <img
                      src={`data:${item.mimeType};base64,${item.imageBase64}`}
                      alt={item.prompt}
                      className="w-full h-20 object-cover"
                    />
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
