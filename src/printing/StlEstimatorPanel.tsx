import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, CheckCircle2, Layers3, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import {
  computeStlMeshMetrics,
  estimatePrintFromStlMetrics,
  type StlMeshMetrics,
} from './stlInspection';
import { formatDurationHuman } from './printPresets';
import { loadPrintableModel, downloadConvertedStl } from './loadPrintableModel';
import { projectFileExtension } from './productProjects';
import PrintModelPreview from './PrintModelPreview';
import type { ProjectAppearance } from '../modules/printImport';

const ignorePreviewDimensions = () => {};

const DENSITY_PRESETS = [
  { id: 'pla', label: 'PLA', density: 1.24 },
  { id: 'petg', label: 'PETG', density: 1.27 },
  { id: 'abs', label: 'ABS / ASA', density: 1.04 },
  { id: 'tpu', label: 'TPU', density: 1.21 },
  { id: 'resin', label: 'Resina', density: 1.15 },
] as const;

const INFILL_OPTIONS = [10, 15, 25, 50, 100] as const;
const LAYER_OPTIONS = [
  { mm: 0.12, label: '0,12 mm · Fino' },
  { mm: 0.2, label: '0,20 mm · Padrão' },
  { mm: 0.28, label: '0,28 mm · Rápido' },
] as const;

export type StlCalculatedPayload = {
  filename: string;
  grams: number;
  hours: number;
  dimensionsLabel: string;
  materialLabel: string;
  method: 'geometry' | 'slicer';
};

export default function StlEstimatorPanel({
  units = 1,
  preferredMaterial,
  onUnitsChange,
  onApplyEstimate,
  onClearEstimate,
  onProjectFile,
  onAppearance,
  incomingFile,
  hidePicker = false,
}: {
  units?: number;
  preferredMaterial?: string;
  onUnitsChange?: (units: number) => void;
  onApplyEstimate: (payload: StlCalculatedPayload) => void;
  onClearEstimate?: () => void;
  onProjectFile?: (file: File | undefined) => void;
  onAppearance?: (appearance: ProjectAppearance | undefined, file?: File) => void;
  incomingFile?: File;
  hidePicker?: boolean;
}) {
  const [buffer, setBuffer] = useState<ArrayBuffer>();
  const [filename, setFilename] = useState('');
  const [converted, setConverted] = useState(false);
  const [appearance, setAppearance] = useState<ProjectAppearance>();
  const multicolor = Boolean(appearance && (appearance.painted || appearance.filaments.length > 1));
  const [metrics, setMetrics] = useState<StlMeshMetrics>();
  const [unit, setUnit] = useState<'mm' | 'cm'>('mm');
  const materialDensity = preferredMaterial === 'abs-asa' ? 'abs' : preferredMaterial?.startsWith('pla') ? 'pla' : preferredMaterial === 'resin-std' ? 'resin' : preferredMaterial;
  const [densityId, setDensityId] = useState<string>(()=>DENSITY_PRESETS.some(d=>d.id===materialDensity)?materialDensity!:'pla');
  useEffect(()=>{if(materialDensity && DENSITY_PRESETS.some(d=>d.id===materialDensity))setDensityId(materialDensity);},[materialDensity]);
  const [infill, setInfill] = useState<number>(15);
  const [layerMm, setLayerMm] = useState<number>(0.2);
  const [speedProfile, setSpeedProfile] = useState<'fast' | 'standard'>('fast');
  const [supports, setSupports] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sliceBusy, setSliceBusy] = useState(false);
  const [sliceProgress, setSliceProgress] = useState('');
  const [slicedOverride, setSlicedOverride] = useState<{ grams: number; hours: number }>();
  const [error, setError] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [archiveError, setArchiveError] = useState('');
  const [appliedBadge, setAppliedBadge] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const workerRef = useRef<{ terminate: () => void } | null>(null);
  const seqRef = useRef(0);

  useEffect(
    () => () => {
      seqRef.current++;
      workerRef.current?.terminate();
    },
    [],
  );

  const selectedMaterial = useMemo(
    () => DENSITY_PRESETS.find((d) => d.id === densityId) || DENSITY_PRESETS[0],
    [densityId],
  );

  const geometricEstimate = useMemo(() => {
    if (!metrics) return null;
    return estimatePrintFromStlMetrics(metrics, {
      unit,
      infillPercent: infill,
      layerHeightMm: layerMm,
      wallLoops: 2,
      densityGPerCm3: selectedMaterial.density,
      speedProfile,
      supports,
    });
  }, [metrics, unit, infill, layerMm, selectedMaterial.density, speedProfile, supports]);

  const activeGrams = slicedOverride ? slicedOverride.grams : geometricEstimate?.grams ?? null;
  const activeHours = slicedOverride ? slicedOverride.hours : geometricEstimate?.hours ?? null;

  const clearModel = (notifyParent = true) => {
    seqRef.current++;
    workerRef.current?.terminate();
    workerRef.current = null;
    setBuffer(undefined);
    setFilename('');
    setConverted(false);
    setAppearance(undefined);
    onAppearance?.(undefined);
    setMetrics(undefined);
    setSlicedOverride(undefined);
    setSliceBusy(false);
    setSliceProgress('');
    setError('');
    setPreviewError('');
    setArchiveError('');
    setBusy(false);
    setAppliedBadge(false);
    if (inputRef.current) inputRef.current.value = '';
    if (notifyParent) { onClearEstimate?.(); onProjectFile?.(undefined); }
  };

  const emitEstimate = (
    nextFilename: string,
    grams: number,
    hours: number,
    dimensionsLabel: string,
    materialLabel: string,
    method: 'geometry' | 'slicer',
  ) => {
    onApplyEstimate({
      filename: nextFilename,
      grams,
      hours,
      dimensionsLabel,
      materialLabel,
      method,
    });
    setAppliedBadge(true);
  };

  const handleFileChange = async (file?: File) => {
    clearModel(false);
    if (!file) return;
    const currentSeq = ++seqRef.current;
    setBusy(true);
    try {
      onClearEstimate?.();
      onProjectFile?.(undefined);
      setFilename(file.name);
      try {
        projectFileExtension(file);
        onProjectFile?.(file);
      } catch (archiveIssue) {
        setArchiveError(archiveIssue instanceof Error ? archiveIssue.message : 'O arquivo não pode ser guardado no histórico.');
      }
      const loaded = await loadPrintableModel(file, true);
      const data = loaded.buffer;
      const parsed = loaded.metrics ?? (data ? computeStlMeshMetrics(data) : undefined);
      if (!parsed) throw new Error('Não foi possível ler as medidas do modelo.');
      if (currentSeq !== seqRef.current) return;

      const autoUnit: 'mm' | 'cm' = !loaded.converted && Math.max(...parsed.sizeRaw) > 0 && Math.max(...parsed.sizeRaw) < 4 ? 'cm' : 'mm';
      setConverted(loaded.converted);
      setAppearance(loaded.appearance);
      onAppearance?.(loaded.appearance, loaded.converted ? file : undefined);
      setBuffer(data);
      setMetrics(parsed);
      setUnit(autoUnit);

      if (loaded.converted) return;

      const initialEst = estimatePrintFromStlMetrics(parsed, {
        unit: autoUnit,
        infillPercent: infill,
        layerHeightMm: layerMm,
        wallLoops: 2,
        densityGPerCm3: selectedMaterial.density,
        speedProfile,
        supports,
      });
      emitEstimate(
        file.name,
        initialEst.grams,
        initialEst.hours,
        initialEst.dimensionsLabel,
        selectedMaterial.label,
        'geometry',
      );
    } catch (err) {
      if (currentSeq === seqRef.current) {
        setError(err instanceof Error ? err.message : 'Não foi possível ler este arquivo STL.');
      }
    } finally {
      if (currentSeq === seqRef.current) setBusy(false);
    }
  };

  useEffect(() => {
    if (incomingFile) void handleFileChange(incomingFile);
  }, [incomingFile]);

  // Re-sync automatically when user changes STL parameters (infill, layer, material, unit, supports, speed)
  const isFirstRenderRef = useRef(true);
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    if (!filename || !geometricEstimate || slicedOverride || converted) return;
    emitEstimate(
      filename,
      geometricEstimate.grams,
      geometricEstimate.hours,
      geometricEstimate.dimensionsLabel,
      selectedMaterial.label,
      'geometry',
    );
  }, [unit, densityId, infill, layerMm, speedProfile, supports]);

  const runBrowserSlicer = async () => {
    if (!buffer || !metrics || sliceBusy || !geometricEstimate) return;
    if (metrics.format !== 'binary') {
      setError('A simulação por camadas exige STL binário. A estimativa geométrica 3D já está ativa e pronta para uso.');
      return;
    }
    const currentSeq = ++seqRef.current;
    setSliceBusy(true);
    setError('');
    setSliceProgress('Iniciando fatiamento por camadas…');
    try {
      const { createSlicerClient } = await import('three-slicer/client');
      if (currentSeq !== seqRef.current) return;
      const client = createSlicerClient();
      workerRef.current = client;
      const res = await client.slice(
        buffer,
        {
          layer_height: layerMm,
          first_layer_height: layerMm,
          line_width: 0.42,
          wall_loops: 2,
          infill_density: infill / 100,
          nozzle_diameter: 0.4,
          filament_diameter: 1.75,
          enable_support: supports,
        },
        {
          onProgress: (done, total) => {
            if (currentSeq === seqRef.current) {
              setSliceProgress(`Fatiando camadas: ${done} de ${total}`);
            }
          },
        },
      );
      if (currentSeq !== seqRef.current) return;
      if (res.error) throw new Error('Não foi possível fatiar camadas deste STL; mantivemos o cálculo geométrico 3D.');
      const grams = Math.max(0.5, Math.round(res.stats.filament_mm * Math.PI * (1.75 / 2) ** 2 * selectedMaterial.density / 100) / 10);
      const hours = Math.max(0.05, Math.round((res.stats.time_estimate / 3600) * 100) / 100);
      setSlicedOverride({ grams, hours });
      emitEstimate(filename, grams, hours, geometricEstimate.dimensionsLabel, selectedMaterial.label, 'slicer');
    } catch (err) {
      if (currentSeq === seqRef.current) {
        setError(err instanceof Error ? err.message : 'Falha ao refinar por camadas.');
      }
    } finally {
      if (currentSeq === seqRef.current) {
        workerRef.current?.terminate();
        workerRef.current = null;
        setSliceBusy(false);
        setSliceProgress('');
      }
    }
  };

  return (
    <section className="p3-stl-estimator" aria-label="Visualizar e calcular projeto em STL">
      <div className="p3-stl-estimator__head">
        <div>
          <h3>
            <Box size={18} aria-hidden="true" /> Projeto em STL ou 3MF · Visualizar 3D e estimar peso/tempo
          </h3>
          <p>{hidePicker
            ? 'Confira a geometria, as dimensões e a estimativa de peso e tempo do projeto.'
            : <>Abra o arquivo <code>.stl</code> ou <code>.3mf</code> para conferir o modelo em 3D e preencher peso, tempo e dimensões automaticamente na calculadora.</>}
          </p>
        </div>
        {filename && (
          <button type="button" className="secondary-button p3-stl-clear-btn" onClick={() => clearModel(true)}>
            <Trash2 size={15} aria-hidden="true" /> Remover modelo e limpar
          </button>
        )}
      </div>

      {filename && !metrics && !busy && !archiveError && <p role="status">
        {filename} pode ser salvo no histórico do produto. Preencha peso e tempo na calculadora se as medidas estiverem indisponíveis.
      </p>}
      {archiveError && <p role="status">Histórico do produto: {archiveError}</p>}
      {!filename || !metrics ? (
        !hidePicker && <label className="p3-stl-dropzone">
          <Box size={22} aria-hidden="true" />
          <div>
            <strong>Selecionar modelo .STL ou .3MF para visualizar e calcular</strong>
            <small>STL até 100 MiB ou 3MF até 25 MiB · processado neste dispositivo</small>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept=".stl,.3mf"
            disabled={busy}
            onChange={(e) => void handleFileChange(e.target.files?.[0])}
          />
        </label>
      ) : (
        <div className="p3-stl-loaded-grid">
          <div className="p3-stl-viewport-col">
            <div className="p3-stl-file-bar">
              <strong>{filename}</strong>
              <span>{metrics?.triangles.toLocaleString('pt-BR')} triângulos</span>
            </div>
            {converted && buffer && <div><p>Prévia da montagem completa: contém todas as peças imprimíveis encontradas. Confirme a quantidade e revise o peso e o tempo no Bambu Studio. O 3MF original será mantido; o STL não conserva cores, configurações ou separação das peças.</p><button type="button" className="secondary-button" onClick={()=>downloadConvertedStl(buffer,filename)}>Baixar STL da geometria</button></div>}
            <PrintModelPreview buffer={buffer} appearance={appearance} onDimensions={ignorePreviewDimensions} onError={setPreviewError} />
            {!buffer && <p role="status">Modelo detalhado. As dimensões estão disponíveis.</p>}
            {previewError && <p role="status">{previewError}</p>}
          </div>

          {multicolor && geometricEstimate && <div className="p3-stl-controls-col">
            <p><strong>Dimensões</strong> {geometricEstimate.dimensionsLabel}</p>
            <p className="print-alert">O projeto contém cores. Para precificar a mesa, use o peso por cor e o tempo do fatiador, incluindo purga e suportes.</p>
          </div>}
          {!multicolor && geometricEstimate && activeGrams !== null && activeHours !== null && (
            <div className="p3-stl-controls-col">
              <div className="p3-stl-metrics-strip" role="status">
                <div>
                  <span>Peso est. / peça</span>
                  <strong>{activeGrams.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} g</strong>
                </div>
                <div>
                  <span>Tempo est. / peça</span>
                  <strong>{formatDurationHuman(activeHours)}</strong>
                </div>
                <div>
                  <span>Dimensões ({unit})</span>
                  <strong>{geometricEstimate.dimensionsLabel}</strong>
                </div>
              </div>

              {units > 1 && (
                <small className="p3-field-live-note">
                  Estimativa para {units} peças: {(activeGrams * units).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} g ·{' '}
                  {formatDurationHuman(activeHours * units)} totais (preço unitário e total do lote abaixo).
                </small>
              )}

              {geometricEstimate.openMeshFallback && (
                <p className="print-alert" role="status">
                  Malha aberta detectada: estimamos espessura de parede padrão. Revise as gramas antes de fechar o preço.
                </p>
              )}

              <div className="p3-stl-param-group">
                <span className="p3-preset-label">Densidade do material</span>
                <div className="p3-preset-chips" role="group" aria-label="Material para densidade do STL">
                  {DENSITY_PRESETS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className="p3-mini-chip"
                      aria-pressed={densityId === d.id}
                      onClick={() => {
                        setSlicedOverride(undefined);
                        setDensityId(d.id);
                      }}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p3-stl-param-group">
                <span className="p3-preset-label">Preenchimento interno (Infill)</span>
                <div className="p3-preset-chips" role="group" aria-label="Preenchimento do STL">
                  {INFILL_OPTIONS.map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      className="p3-mini-chip"
                      aria-pressed={infill === pct}
                      onClick={() => {
                        setSlicedOverride(undefined);
                        setInfill(pct);
                      }}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="p3-form-grid">
                <label>
                  Qualidade de camada
                  <select
                    value={String(layerMm)}
                    onChange={(e) => {
                      setSlicedOverride(undefined);
                      setLayerMm(Number(e.target.value));
                    }}
                  >
                    {LAYER_OPTIONS.map((opt) => (
                      <option key={opt.mm} value={String(opt.mm)}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Ritmo da impressora
                  <select
                    value={speedProfile}
                    onChange={(e) => {
                      setSlicedOverride(undefined);
                      setSpeedProfile(e.target.value as 'fast' | 'standard');
                    }}
                  >
                    <option value="fast">Rápida (CoreXY / Bambu A1)</option>
                    <option value="standard">Padrão (Ender / cartesiana)</option>
                  </select>
                </label>
              </div>

              <div className="p3-stl-bottom-controls">
                <label className="module-check">
                  <input
                    type="checkbox"
                    checked={supports}
                    onChange={(e) => {
                      setSlicedOverride(undefined);
                      setSupports(e.target.checked);
                    }}
                  />
                  <span>Peça exige suportes (+18%)</span>
                </label>

                <label className="p3-stl-unit-inline">
                  <span>Qtd. de itens:</span>
                  <input
                    aria-label="Quantidade de itens a imprimir"
                    type="number"
                    min="1"
                    max="100000"
                    step="1"
                    value={units}
                    readOnly={!onUnitsChange}
                    onChange={(e) => {
                      const next = Math.max(1, Math.min(100000, Math.trunc(Number(e.target.value) || 1)));
                      onUnitsChange?.(next);
                    }}
                    style={{ width: '5rem' }}
                  />
                </label>

                <label className="p3-stl-unit-inline">
                  <span>Unidade STL:</span>
                  <select
                    aria-label="Unidade dimensional do STL"
                    value={unit}
                    onChange={(e) => {
                      setSlicedOverride(undefined);
                      setUnit(e.target.value as 'mm' | 'cm');
                    }}
                  >
                    <option value="mm">mm</option>
                    <option value="cm">cm</option>
                  </select>
                </label>
              </div>

              <div className="p3-stl-actions">
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() =>
                    emitEstimate(
                      filename,
                      activeGrams,
                      activeHours,
                      geometricEstimate.dimensionsLabel,
                      selectedMaterial.label,
                      slicedOverride ? 'slicer' : 'geometry',
                    )
                  }
                >
                  {appliedBadge ? <CheckCircle2 size={16} aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
                  {appliedBadge ? 'Peso e tempo aplicados na calculadora' : 'Aplicar peso e tempo na calculadora'}
                </button>

                {buffer && metrics?.format === 'binary' && !slicedOverride && (
                  <button
                    type="button"
                    className="button"
                    disabled={sliceBusy}
                    onClick={() => void runBrowserSlicer()}
                  >
                    <Layers3 size={15} aria-hidden="true" />
                    {sliceBusy ? sliceProgress || 'Fatiando…' : 'Refinar fatiando camadas'}
                  </button>
                )}

                {slicedOverride && (
                  <button
                    type="button"
                    className="button"
                    onClick={() => {
                      setSlicedOverride(undefined);
                      emitEstimate(
                        filename,
                        geometricEstimate.grams,
                        geometricEstimate.hours,
                        geometricEstimate.dimensionsLabel,
                        selectedMaterial.label,
                        'geometry',
                      );
                    }}
                  >
                    <RotateCcw size={15} aria-hidden="true" /> Voltar à estimativa rápida
                  </button>
                )}

                <label className="p3-text-button p3-stl-replace-label">
                  Trocar arquivo .STL ou .3MF
                  <input
                    type="file"
                    accept=".stl,.3mf"
                    disabled={busy || sliceBusy}
                    onChange={(e) => {
                      void handleFileChange(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      )}

      {busy && <p role="status">Analisando geometria 3D do STL…</p>}
      {error && (
        <p className="p3-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
