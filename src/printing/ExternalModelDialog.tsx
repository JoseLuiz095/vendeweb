import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ExternalLink,
  FileSearch2,
  ImagePlus,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import PrintingDialog from './PrintingDialog';
import MakerWorldExplorer from './MakerWorldExplorer';
import { emptyExternalModel, externalModelsApi, makerWorldModelUrl, type ExternalModel } from './externalModels';
import { assessModelLicense, buildAttributionText, evaluateExternalCompliance } from './licenseCompliance';
import { useStore } from '../contexts/StoreContext';
import PrintCalculator from '../modules/components/PrintCalculator';
import PrintImportPanel from '../modules/components/PrintImportPanel';
import { moduleMoney } from '../modules/calculator';
import { inspect3mfProject, type ImportedPlate, type Project3mfMetadata } from '../modules/printImport';
import type { PrintSource } from '../modules/printing3d';
import type { PrintCosts } from '../modules/types';
import { persistProjectDraft, projectSaveIds, productProjectsApi, projectFileExtension, type ProjectDraft } from './productProjects';
import type { PrintCalculatorSnapshot } from '../modules/components/PrintCalculator';

export type ExternalModelPrefill = {
  name?: string;
  category?: string;
  description?: string;
  price?: string;
  costs?: Partial<PrintCosts>;
  metadata?: PrintSource | null;
  madeToOrder?: boolean;
  trackStock?: boolean;
  productionDays?: number;
  stockQuantity?: number;
  projectDraft?: ProjectDraft;
};

export default function ExternalModelDialog({
  model,
  defaults,
  favorites,
  prefill,
  close,
  saved,
}: {
  model?: ExternalModel;
  defaults?: PrintCosts;
  favorites?: import('../modules/printing3d').PrintFavorites;
  prefill?: ExternalModelPrefill;
  close: () => void;
  saved: () => Promise<void>;
}) {
  const { settings, categories, products, uploadProductImages, updateProductCommercial, reloadAdmin } = useStore();
  const [source, setSource] = useState(() =>
    model
      ? { ...model }
      : {
          ...emptyExternalModel(),
          metadata: prefill?.metadata ?? null,
          costs: (prefill?.costs as PrintCosts | undefined) ?? null,
        },
  );
  const [name, setName] = useState(() => prefill?.name || '');
  const [category, setCategory] = useState(() => prefill?.category || '');
  const [description, setDescription] = useState(() => prefill?.description || '');
  const [price, setPrice] = useState(() => prefill?.price || '');
  const [costs, setCosts] = useState<Partial<PrintCosts> | undefined>(() => prefill?.costs);
  const [calcKey, setCalcKey] = useState(0);
  const [importedPlateCosts, setImportedPlateCosts] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [created, setCreated] = useState('');
  const [projectFile,setProjectFile]=useState<File|undefined>(prefill?.projectDraft?.file);
  const [projectCalculation,setProjectCalculation]=useState(prefill?.projectDraft?.calculation);
  const projectSnapshot=useRef<PrintCalculatorSnapshot|undefined>(undefined);
  const projectIds=useRef(projectSaveIds());

  // Deep 3MF inspection state
  const [inspectBusy, setInspectBusy] = useState(false);
  const [inspectedMeta, setInspectedMeta] = useState<Project3mfMetadata | null>(null);
  const [inspectedPlates, setInspectedPlates] = useState<ImportedPlate[]>([]);
  const [selectedPlateId, setSelectedPlateId] = useState('');
  const [inspectedHash, setInspectedHash] = useState('');
  const [inspectedFile, setInspectedFile] = useState('');
  const [inspectedFormat, setInspectedFormat] = useState<'3mf' | 'gcode'>('3mf');
  const [previewPngBytes, setPreviewPngBytes] = useState<Uint8Array | null>(null);

  // Own real photo upload state (used in post-draft or review mode)
  const [ownPhotoFiles, setOwnPhotoFiles] = useState<File[]>([]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoNotice, setPhotoNotice] = useState('');

  const id = useRef(model?.product_id || crypto.randomUUID());
  const lock = useRef(false);

  const update = (patch: Partial<typeof source>) => {
    setSource((s) => ({ ...s, ...patch }));
    setError('');
  };

  const previewObjectUrl = useMemo(() => {
    if (!previewPngBytes) return '';
    return URL.createObjectURL(new Blob([previewPngBytes.slice()], { type: 'image/png' }));
  }, [previewPngBytes]);

  useEffect(() => {
    return () => {
      if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    };
  }, [previewObjectUrl]);

  const ownPhotoPreviews = useMemo(
    () => ownPhotoFiles.map((file) => ({ file, url: URL.createObjectURL(file) })),
    [ownPhotoFiles],
  );

  useEffect(() => {
    return () => {
      ownPhotoPreviews.forEach((entry) => URL.revokeObjectURL(entry.url));
    };
  }, [ownPhotoPreviews]);

  const activeProductId = model?.product_id || created;
  const linkedProduct = useMemo(
    () => (activeProductId ? products.find((p) => p.id === activeProductId) : undefined),
    [products, activeProductId],
  );
  const hasUploadedImage = Boolean(linkedProduct && linkedProduct.images.length > 0);

  const assessment = useMemo(() => assessModelLicense(source.license_name), [source.license_name]);
  const compliance = useMemo(
    () => evaluateExternalCompliance(source, hasUploadedImage),
    [source, hasUploadedImage],
  );

  const applyInspectedPlate = (
    plate: ImportedPlate,
    meta: { sha256: string; filename: string; format: '3mf' | 'gcode' },
  ) => {
    const printSource: PrintSource = {
      sha256: meta.sha256,
      plate: plate.id,
      filename: meta.filename,
      format: meta.format,
      printer: plate.printer,
      filaments: plate.filaments,
      estimated_hours: plate.hours,
      estimated_grams: plate.grams,
    };
    setSelectedPlateId(plate.id);
    setImportedPlateCosts(true);
    update({ metadata: printSource });
    setCosts({
      ...defaults,
      ...(plate.grams == null ? {} : { grams: plate.grams }),
      ...(plate.hours == null ? {} : { hours: plate.hours }),
    });
    setCalcKey((k) => k + 1);
  };

  const handle3mfInspect = async (file?: File) => {
    if (!file) return;
    setInspectBusy(true);
    setError('');
    setNotice('');
    try {
      projectFileExtension(file);
      const inspected = await inspect3mfProject(file);
      setProjectFile(file);projectIds.current=projectSaveIds();
      setInspectedMeta(inspected.metadata);
      setInspectedPlates(inspected.plates);
      setInspectedHash(inspected.sha256);
      setInspectedFile(inspected.filename);
      setInspectedFormat(inspected.format);
      setPreviewPngBytes(inspected.previewPng);

      const meta = inspected.metadata;
      const patch: Partial<typeof source> = {};
      const resolvedUrl = meta?.makerWorldUrl || source.source_url;
      if (!model && meta?.makerWorldUrl && !source.source_url.trim()) {
        patch.source_url = meta.makerWorldUrl;
      }
      if (meta?.designer && !source.author.trim()) {
        patch.author = meta.designer;
      }
      if (meta?.license && !source.license_name.trim()) {
        patch.license_name = meta.license;
        const nextAssessment = assessModelLicense(meta.license);
        if (nextAssessment.level === 'non_commercial_prohibited') {
          patch.permission = 'prohibited';
        }
      }
      const nextAuthor = patch.author ?? source.author;
      const nextLicense = patch.license_name ?? source.license_name;
      if (!source.attribution.trim() && (nextAuthor.trim() || nextLicense.trim() || resolvedUrl.trim())) {
        patch.attribution = buildAttributionText({
          author: nextAuthor,
          licenseName: nextLicense,
          sourceUrl: resolvedUrl,
        });
      }

      if (!model) {
        if (meta?.title && !name.trim()) setName(meta.title);
        if (meta?.description && !description.trim()) setDescription(meta.description);
      }

      if (Object.keys(patch).length > 0) {
        setSource((prev) => ({ ...prev, ...patch }));
      }

      if (inspected.plates.length > 0) {
        applyInspectedPlate(inspected.plates[0], {
          sha256: inspected.sha256,
          filename: inspected.filename,
          format: inspected.format,
        });
        setNotice(
          `Arquivo ${inspected.filename} lido: ${inspected.plates.length} mesa(s) fatiada(s)` +
            (meta?.designer || meta?.license ? ' + autoria/licença extraídas.' : '.'),
        );
      } else {
        setNotice(
          'Arquivo .3mf bruto lido: criador/licença extraídos. Para peso e tempo automáticos, fatie no Bambu Studio (.gcode.3mf) ou preencha na calculadora.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível ler os metadados deste arquivo.');
    } finally {
      setInspectBusy(false);
    }
  };

  const handleUploadOwnPhotos = async (targetProductId: string) => {
    if (!ownPhotoFiles.length || photoBusy) return;
    setPhotoBusy(true);
    setError('');
    setPhotoNotice('');
    try {
      const existingImages = products.find((p) => p.id === targetProductId)?.images || [];
      await uploadProductImages(targetProductId, ownPhotoFiles, existingImages);
      const validUrl = makerWorldModelUrl(source.source_url) || source.source_url;
      const nextModel = {
        ...source,
        source_url: validUrl,
        own_images: true,
        price_reviewed: model ? source.price_reviewed : price !== '',
      };
      setSource((s) => ({ ...s, own_images: true }));
      await externalModelsApi.save(settings.id, targetProductId, nextModel);
      setOwnPhotoFiles([]);
      await reloadAdmin({ silent: true, force: true });
      await saved();
      setPhotoNotice('Foto(s) própria(s) enviada(s) e proteção atualizada.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar as fotos.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleSave = async (publishAfterSave = false) => {
    if (lock.current) return;
    setError('');
    const url = makerWorldModelUrl(source.source_url);
    if (!url) {
      setError('Informe um link de modelo válido no MakerWorld.');
      return;
    }
    if (
      source.permission === 'confirmed' &&
      (!source.author.trim() || !source.license_name.trim() || !/^https:\/\/[^ /]+\//.test(source.evidence_url))
    ) {
      setError('Preencha criador, licença e link da autorização para confirmar a permissão.');
      return;
    }
    if (!model && (!name.trim() || !category)) {
      setError('Informe nome próprio e categoria do produto.');
      return;
    }
    if (price !== '' && (!Number.isFinite(Number(price)) || Number(price) < 0)) {
      setError('Informe um preço inicial válido.');
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      const nextPayload = {
        ...source,
        source_url: url,
        price_reviewed: model ? source.price_reviewed : price !== '',
      };
      await externalModelsApi.save(
        settings.id,
        id.current,
        nextPayload,
        model
          ? undefined
          : {
              name,
              category,
              description: [description, source.attribution].filter(Boolean).join('\n\n'),
              price_cents: price === '' ? 0 : Math.round(Number(price) * 100),
              made_to_order: prefill?.madeToOrder ?? true,
              track_stock: prefill?.trackStock ?? false,
              production_days: prefill?.productionDays ?? 2,
              stock_quantity: prefill?.stockQuantity,
            },
      );
      if(projectFile || (!model&&projectCalculation)) {
        if(model) {
          if(projectFile) await productProjectsApi.upload(settings.id,id.current,projectFile,projectIds.current.fileId);
        } else {
          await persistProjectDraft(settings.id,id.current,price===''?0:Math.round(Number(price)*100),{file:projectFile,calculation:projectCalculation},projectIds.current);
        }
      }
      if (model && publishAfterSave) {
        await updateProductCommercial(model.product_id, { active: true });
      }
      if (!model) setCreated(id.current);
      await saved();
      if (model) close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  return (
    <PrintingDialog
      title={model ? 'Revisar origem e permissão comercial' : 'Trazer projeto do MakerWorld'}
      busy={busy || photoBusy}
      close={close}
    >
      {created ? (
        <div role="status" className="p3-import-success">
          <h2>Rascunho criado e oculto</h2>
          <p>
            Revise o preço, o prazo e a descrição. O produto fica oculto na vitrine até você enviar fotos reais tiradas por você e confirmar a
            permissão comercial.
          </p>

          <section className="p3-own-photo-box" aria-label="Trocar imagem por foto real da sua peça">
            <h3>
              <ImagePlus size={18} aria-hidden="true" /> Trocar imagem: envie fotos reais da sua peça
            </h3>
            <p>
              Nunca copie fotos do MakerWorld ou da internet (risco de direitos autorais). Fotografe a peça impressa na sua oficina e envie abaixo:
            </p>
            <label className="p3-upload-tile">
              <ImagePlus size={18} aria-hidden="true" />
              <span>
                <strong>Selecionar foto própria (JPG, PNG, WEBP)</strong>
                <small>{hasUploadedImage ? `${linkedProduct?.images.length} foto(s) já cadastrada(s)` : 'Nenhuma foto própria enviada ainda'}</small>
              </span>
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                disabled={photoBusy}
                onChange={(e) => setOwnPhotoFiles(Array.from(e.target.files || []))}
              />
            </label>
            {ownPhotoPreviews.length > 0 && (
              <>
                <div className="p3-thumb-strip">
                  {ownPhotoPreviews.map((entry, idx) => (
                    <div key={entry.url} className="p3-thumb-item">
                      <img src={entry.url} alt={`Foto própria ${idx + 1}`} />
                      <button
                        type="button"
                        aria-label={`Remover ${entry.file.name}`}
                        onClick={() => setOwnPhotoFiles((cur) => cur.filter((_, i) => i !== idx))}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  className="primary-button"
                  disabled={photoBusy}
                  onClick={() => void handleUploadOwnPhotos(created)}
                >
                  {photoBusy ? 'Enviando fotos…' : 'Enviar foto(s) própria(s) agora'}
                </button>
              </>
            )}
            {photoNotice && <p className="p3-success">{photoNotice}</p>}
            {error && (
              <p className="p3-error" role="alert">
                {error}
              </p>
            )}
          </section>

          <div className="p3-row">
            <Link className="primary-button" to={'/admin/produtos/' + created}>
              Revisar ficha e adicionar fotos
            </Link>
            <button type="button" className="secondary-button" onClick={close}>
              Voltar ao catálogo
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="p3-import-note">
            <strong>Importação assistida</strong>
            <p>
              Escolha o modelo no MakerWorld, valide a licença comercial no Escudo Anti-Copyright e envie fotos reais da sua impressão. Sua conta
              pessoal do MakerWorld não é conectada ao VendeWeb.
            </p>
            <a href="https://makerworld.com/" target="_blank" rel="noreferrer">
              Abrir galeria e pesquisa no MakerWorld
            </a>
          </div>

          {!model && (
            <details className="print-cost-group">
              <summary>Explorar galeria MakerWorld e guia de licenças</summary>
              <MakerWorldExplorer initialKeyword={name} />
            </details>
          )}

          <fieldset className="print-cost-group">
            <legend>
              <FileSearch2 size={16} aria-hidden="true" /> Ler arquivo .3mf do MakerWorld (metadados, licença e prévia)
            </legend>
            <p>
              Envie o <code>.3mf</code> baixado do MakerWorld (ou o <code>.gcode.3mf</code> fatiado no Bambu Studio). O arquivo é lido
              localmente para extrair criador, licença, link, peso, tempo e prévia técnica sem copiar imagens para sua vitrine.
            </p>
            <label>
              Arquivo .3mf ou .gcode do projeto
              <input
                type="file"
                accept=".3mf,.gcode"
                disabled={inspectBusy || busy}
                onChange={(e) => {
                  void handle3mfInspect(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            {projectFile&&<p>Arquivo a guardar no catálogo: {projectFile.name}</p>}
            {inspectBusy && <p role="status">Lendo metadados e licença do arquivo…</p>}
            {notice && (
              <p className="p3-success" role="status">
                {notice}
              </p>
            )}

            {(inspectedMeta || previewObjectUrl || inspectedPlates.length > 0) && (
              <div className="p3-3mf-preview-box">
                {previewObjectUrl && (
                  <figure className="p3-3mf-thumb">
                    <img src={previewObjectUrl} alt="Prévia técnica local extraída do arquivo 3MF" />
                    <figcaption>
                      <LockKeyhole size={13} aria-hidden="true" /> Prévia técnica local · NÃO vai para a vitrine
                    </figcaption>
                  </figure>
                )}
                <div className="p3-3mf-meta">
                  {inspectedMeta?.title && (
                    <p>
                      <strong>Modelo no arquivo:</strong> {inspectedMeta.title}
                    </p>
                  )}
                  {inspectedMeta?.designer && (
                    <p>
                      <strong>Designer detectado:</strong> {inspectedMeta.designer}
                    </p>
                  )}
                  {inspectedMeta?.license && (
                    <p>
                      <strong>Licença no 3MF:</strong> {inspectedMeta.license}
                    </p>
                  )}
                  {inspectedPlates.length > 1 && (
                    <label>
                      Mesa fatiada para precificar
                      <select
                        value={selectedPlateId}
                        onChange={(e) => {
                          const found = inspectedPlates.find((p) => p.id === e.target.value);
                          if (found) {
                            applyInspectedPlate(found, {
                              sha256: inspectedHash,
                              filename: inspectedFile,
                              format: inspectedFormat,
                            });
                          }
                        }}
                      >
                        {inspectedPlates.map((p) => (
                          <option key={p.id} value={p.id}>
                            Mesa {p.id} · {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </div>
            )}
          </fieldset>

          <label>
            Link do modelo no MakerWorld
            <input
              type="url"
              maxLength={1000}
              disabled={!!model}
              value={source.source_url}
              placeholder="https://makerworld.com/pt/models/123456"
              onChange={(e) => update({ source_url: e.target.value })}
            />
          </label>

          <fieldset className="print-cost-group">
            <legend>
              <ShieldCheck size={16} aria-hidden="true" /> Permissão para vender as impressões
            </legend>
            <p>
              Nome e fotos próprios não substituem a licença do criador. A conferência abaixo é feita por você; o VendeWeb não verifica a
              assinatura no MakerWorld.
            </p>

            {source.license_name.trim() !== '' && (
              <div
                role="status"
                className={
                  'p3-license-banner ' +
                  (assessment.tone === 'red'
                    ? 'is-blocked'
                    : assessment.tone === 'amber'
                      ? 'is-warn'
                      : assessment.tone === 'green'
                        ? 'is-safe'
                        : 'is-muted')
                }
              >
                {assessment.tone === 'red' ? (
                  <Ban size={18} aria-hidden="true" />
                ) : assessment.tone === 'amber' ? (
                  <AlertTriangle size={18} aria-hidden="true" />
                ) : (
                  <CheckCircle2 size={18} aria-hidden="true" />
                )}
                <div>
                  <strong>
                    {assessment.badge} — {assessment.headline}
                  </strong>
                  <p>{assessment.explanation}</p>
                </div>
              </div>
            )}

            <label>
              Situação da permissão comercial
              <select
                value={source.permission}
                onChange={(e) => update({ permission: e.target.value as ExternalModel['permission'] })}
              >
                <option value="unknown">Ainda não confirmada · manter oculto</option>
                <option value="confirmed">Conferi a licença e ela permite esta venda</option>
                <option value="prohibited">Não permite uso comercial · manter oculto</option>
              </select>
            </label>
            <div className="p3-form-grid">
              <label>
                Criador / autor
                <input maxLength={200} value={source.author} onChange={(e) => update({ author: e.target.value })} />
              </label>
              <label>
                Licença ou autorização
                <input
                  maxLength={300}
                  placeholder="Ex.: CC BY 4.0, CC0 ou Standard Digital File License"
                  value={source.license_name}
                  onChange={(e) => update({ license_name: e.target.value })}
                />
              </label>
            </div>
            <label>
              Link da licença ou autorização comercial
              <input
                type="url"
                maxLength={1000}
                placeholder="https://..."
                value={source.evidence_url}
                onChange={(e) => update({ evidence_url: e.target.value })}
              />
            </label>
            <div className="p3-row">
              <span>Crédito ao autor e condições a preservar</span>
              <button
                type="button"
                className="p3-text-button"
                onClick={() =>
                  update({
                    attribution: buildAttributionText({
                      author: source.author,
                      licenseName: source.license_name,
                      sourceUrl: makerWorldModelUrl(source.source_url) || source.source_url,
                    }),
                  })
                }
              >
                <Sparkles size={15} aria-hidden="true" /> Gerar crédito ao autor
              </button>
            </div>
            <textarea
              aria-label="Crédito ao autor e condições a preservar"
              maxLength={2000}
              value={source.attribution}
              onChange={(e) => update({ attribution: e.target.value })}
            />
            <p>Confira também validade da assinatura, alterações permitidas e atribuição. Revise a permissão se as condições mudarem.</p>

            {model && (
              <>
                <div className="p3-own-photo-box">
                  <h4>Trocar imagem: fotos reais tiradas na sua oficina</h4>
                  <p>
                    {hasUploadedImage
                      ? `Este produto já possui ${linkedProduct?.images.length} foto(s) cadastrada(s).`
                      : 'Nenhuma foto própria enviada ainda. O servidor bloqueia publicar sem foto.'}
                  </p>
                  <label className="p3-upload-tile">
                    <ImagePlus size={17} aria-hidden="true" />
                    <span>
                      <strong>Enviar fotos próprias para este produto</strong>
                      <small>JPG, PNG ou WEBP</small>
                    </span>
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      disabled={photoBusy}
                      onChange={(e) => setOwnPhotoFiles(Array.from(e.target.files || []))}
                    />
                  </label>
                  {ownPhotoPreviews.length > 0 && (
                    <>
                      <div className="p3-thumb-strip">
                        {ownPhotoPreviews.map((entry, idx) => (
                          <div key={entry.url} className="p3-thumb-item">
                            <img src={entry.url} alt={`Foto própria ${idx + 1}`} />
                            <button
                              type="button"
                              aria-label={`Remover ${entry.file.name}`}
                              onClick={() => setOwnPhotoFiles((cur) => cur.filter((_, i) => i !== idx))}
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={photoBusy}
                        onClick={() => void handleUploadOwnPhotos(model.product_id)}
                      >
                        {photoBusy ? 'Enviando foto(s)…' : `Salvar ${ownPhotoFiles.length} foto(s) própria(s) agora`}
                      </button>
                    </>
                  )}
                  {photoNotice && <p className="p3-success" role="status">{photoNotice}</p>}
                </div>

                <label className="p3-check">
                  <input
                    type="checkbox"
                    checked={source.own_images}
                    onChange={(e) => update({ own_images: e.target.checked })}
                  />
                  As fotos cadastradas são minhas ou tenho autorização específica para usá-las.
                </label>
                <label className="p3-check">
                  <input
                    type="checkbox"
                    checked={source.price_reviewed}
                    onChange={(e) => update({ price_reviewed: e.target.checked })}
                  />
                  Revisei o preço por unidade na ficha do produto.
                </label>
              </>
            )}

            <div className="p3-shield-checklist" aria-label="Checklist do Escudo Anti-Copyright">
              <strong>Escudo Anti-Copyright ({compliance.completedCount}/5 verificados)</strong>
              <ul>
                {compliance.items.map((item) => (
                  <li key={item.id} className={item.ok ? 'is-ok' : 'is-pending'}>
                    {item.ok ? <CheckCircle2 size={15} aria-hidden="true" /> : <AlertTriangle size={15} aria-hidden="true" />}
                    <span>
                      <strong>{item.label}:</strong> {item.detail}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {source.permission !== 'confirmed' && (
              <p className="p3-inline-warning">Publicação bloqueada enquanto a permissão não estiver confirmada.</p>
            )}
          </fieldset>

          {!model && (
            <>
              <fieldset className="print-cost-group">
                <legend>Seu produto</legend>
                <div className="p3-form-grid">
                  <label>
                    Nome próprio do produto
                    <input maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
                  </label>
                  <label>
                    Categoria
                    <select
                      aria-label="Categoria do produto importado"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                    >
                      <option value="">Selecione</option>
                      {categories
                        .filter((c) => c.active)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>
                <label>
                  Sua descrição
                  <textarea maxLength={1900} value={description} onChange={(e) => setDescription(e.target.value)} />
                </label>
                <p>O crédito ao autor será incluído na descrição. Nenhuma imagem do MakerWorld será copiada.</p>
              </fieldset>

              <details className="print-cost-group">
                <summary>Preencher peso, tempo e preço pelo arquivo</summary>
                <PrintImportPanel
                  onApply={(_, metadata, _name, file) => {
                    if(file){setProjectFile(file);projectIds.current=projectSaveIds();}
                    update({ metadata });
                    setImportedPlateCosts(true);
                    setCosts({
                      ...defaults,
                      ...(metadata.estimated_grams == null ? {} : { grams: metadata.estimated_grams }),
                      ...(metadata.estimated_hours == null ? {} : { hours: metadata.estimated_hours }),
                    });
                    setPrice('');
                    setCalcKey((k) => k + 1);
                  }}
                />
                <p>
                  Informe a quantidade de peças produzidas na mesa. O peso e o tempo importados são do lote inteiro; o preço final é por unidade. O arquivo
                  é analisado localmente; são guardados apenas os metadados e a origem.
                </p>
                <PrintCalculator
                  key={calcKey}
                  extended
                  enableBatch
                  initialBasis={importedPlateCosts ? { grams: 'batch', hours: 'batch' } : prefill?.projectDraft?.calculation?.basis}
                  allowImport={false}
                  initialCosts={(!importedPlateCosts && prefill?.projectDraft?.calculation?.inputs) || costs || defaults}
                  initialFavorites={!model&&!prefill?.projectDraft?.calculation&&!prefill?.costs&&!source.metadata?favorites:undefined}
                  initialUnknown={
                    source.metadata
                      ? [
                          ...(source.metadata.estimated_grams == null ? ['grams'] : []),
                          ...(source.metadata.estimated_hours == null ? ['hours'] : []),
                          ...(!defaults ? ['cents_per_gram'] : []),
                        ]
                      : []
                  }
                  urgencyBps={0}
                  initialUnits={prefill?.projectDraft?.calculation?.quantity}
                  initialCycles={prefill?.projectDraft?.calculation?.cycles}
                  onSnapshotChange={s=>{projectSnapshot.current=s;}}
                  onApply={(next, value) => {
                    const s=projectSnapshot.current;
                    if(s?.valid&&s.reviewed){setProjectCalculation({inputs:s.rawCosts,basis:s.basis,quantity:s.units||1,cycles:s.cycles,urgency_bps:s.urgencyBps});projectIds.current=projectSaveIds();}
                    setCosts(next);
                    setPrice((value / 100).toFixed(2));
                    update({ costs: next });
                  }}
                />
              </details>

              <label>
                Preço inicial por unidade (R$)
                <input
                  type="number"
                  min="0"
                  step=".01"
                  value={price}
                  onChange={(e) => {
                    setPrice(e.target.value);
                    update({ costs: null });
                  }}
                />
              </label>
              <p>
                {price === ''
                  ? 'Sem base para calcular? O rascunho pode ficar sem preço definido para revisão.'
                  : 'Preço inicial: ' + moduleMoney(Math.round(Number(price) * 100)) + ' · revise antes de publicar.'}
              </p>
            </>
          )}

          <label>
            Próxima conferência da autorização (opcional)
            <input
              type="date"
              value={source.next_review_on || ''}
              onChange={(e) => update({ next_review_on: e.target.value || null })}
            />
          </label>
          <p>Esta data cria um aviso de revisão; não certifica a licença nem despublica o produto automaticamente.</p>
          {source.metadata && (
            <p>
              Arquivo: {source.metadata.filename} · mesa {source.metadata.plate} · peso e tempo são estimativas do fatiador.
            </p>
          )}
          {error && (
            <p className="p3-error" role="alert">
              {error}
            </p>
          )}

          <div className="p3-row">
            <button type="button" className="primary-button" disabled={busy || photoBusy} onClick={() => void handleSave(false)}>
              {busy ? 'Salvando…' : model ? 'Salvar revisão da permissão' : 'Criar rascunho oculto'}
            </button>
            {model && compliance.readyToPublish && !linkedProduct?.active && (
              <button type="button" className="secondary-button" disabled={busy || photoBusy} onClick={() => void handleSave(true)}>
                <ExternalLink size={16} aria-hidden="true" /> Salvar revisão e publicar na vitrine
              </button>
            )}
          </div>
        </>
      )}
    </PrintingDialog>
  );
}
