import PrintBatchComparison from '../../printing/PrintBatchComparison';
import PrintProfileTotals from '../../printing/PrintProfileTotals';
import type { ProjectAppearance } from '../printImport';
import '../../discovery/catalog-discovery.css';
import { InfoHint } from '../../components/ui/InfoHint';
import { SmoothCollapse } from '../../components/ui/MotionPrimitives';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  X,
  Disc3,
  FileBox,
  Tag,
  Weight,
  Clock3,
  Coins,
  CreditCard,
  ExternalLink,
  Layers3,
  Package,
  Printer,
  RotateCcw,
  Box,
  ShoppingBag,
  SlidersHorizontal,
  Store,
  Star,
  Trash2,
  TrendingDown,
  TrendingUp,
  Zap,
} from 'lucide-react';
import PrintImportPanel from './PrintImportPanel';
import UnifiedPrintFile, { type CalculatorFile } from '../../printing/UnifiedPrintFile';
import StlEstimatorPanel, { type StlCalculatedPayload } from '../../printing/StlEstimatorPanel';
import { inventoryCostPerGram, missingQuoteInputs, spoolCostPerGram } from '../../printing/quotePreparation';
import { itemsForPartner, splitUnitProfit } from '../../printing/partnership';
import { partnershipApi, type PartnershipData } from '../../printing/partnershipApi';
import {
  CHANNEL_FEE_PRESETS,
  FILAMENT_PRESETS,
  MARGIN_PRESETS,
  PRINTER_PRESETS,
  PRINT_COST_COLORS,
  calculateBreakEvenUnits,
  combineHoursAndMinutes,
  costCompositionSlices,
  formatDurationHuman,
  splitHoursAndMinutes,
} from '../../printing/printPresets';
import type { InventoryItem } from '../../types';
import { captureBatchScenario, type PrintBatchScenario, applyPrintCalibration, noPrintCalibration, type PrintCalibration, allocatePrintCosts, calculateAllocatedPrintPrice, calculatePrintBatch, defaultPrintCosts, moduleMoney, averagePrintBatch, machineHourlyCosts, withCombinedMachineRate, depreciationCentsHour, reusablePrintDefaults, printQuantityFields, type PrintCostBasis, type PrintQuantityField } from '../calculator';
import { printingApi, type PrintSource, type PrintFavoriteKind, type PrintFavorites, type PrintFavoritePatch } from '../printing3d';
import { powerMaterialFor, powerMaterialLabel, printerPowerReference, resolvePrinterPower, type PowerMaterial, type PowerMode } from '../../printing/printerPower';
import EnergyTariffPicker from '../../printing/EnergyTariffPicker';
import PrintLiveSummary from '../../printing/PrintLiveSummary';
import PrintSettingsDock from '../../printing/PrintSettingsDock';
import type { PrintCosts } from '../types';

export type PrintCalculatorPlan = { grams: number; hours: number; materialBasis: 'piece' | 'batch'; timeBasis: 'piece' | 'batch' };

export type PrintCalculatorSnapshot = {
  rawCosts: PrintCosts;
  basis: PrintCostBasis;
  cycles: number;
  urgencyBps: number;
  costs: PrintCosts;
  finalCents: number | null;
  suggestedCents: number | null;
  baseCents: number | null;
  profitCents: number | null;
  reviewed: boolean;
  valid: boolean;
  urgent: boolean;
  units?: number;
  materialLabel?: string;
  batchScenarios?: PrintBatchScenario[];
};

const fields: { key: keyof PrintCosts; label: string; factor?: number }[] = [
  { key: 'grams', label: 'Filamento (g)' },
  { key: 'cents_per_gram', label: 'Custo do filamento por grama (R$)', factor: 100 },
  { key: 'watts', label: 'Potência (W)' },
  { key: 'energy_cents_kwh', label: 'Energia (R$/kWh)', factor: 100 },
  { key: 'hours', label: 'Tempo de máquina (h)' },
  { key: 'machine_cents_hour', label: 'Depreciação e manutenção (R$/h)', factor: 100 },
  { key: 'labor_cents', label: 'Mão de obra por unidade (R$)', factor: 100 },
  { key: 'finishing_cents', label: 'Acabamento (R$)', factor: 100 },
  { key: 'loss_bps', label: 'Risco adicional de perdas (%)', factor: 100 },
  { key: 'packaging_cents', label: 'Embalagem por unidade (R$)', factor: 100 },
  { key: 'other_cents', label: 'Outros custos por unidade (R$)', factor: 100 },
  { key: 'fixed_fee_cents', label: 'Taxa fixa alocada por unidade (R$)', factor: 100 },
  { key: 'payment_fee_bps', label: 'Taxa do pagamento (%)', factor: 100 },
  { key: 'tax_bps', label: 'Impostos sobre venda (%)', factor: 100 },
  { key: 'margin_bps', label: 'Margem sobre venda (%)', factor: 100 },
];

const groups = [
  { title: '1. Material e impressão', keys: ['grams', 'cents_per_gram', 'hours'] },
  { title: '2. Mão de obra e acabamento', keys: ['labor_cents', 'finishing_cents'] },
  {
    title: '3. Taxas, perdas e embalagem',
    keys: ['loss_bps', 'packaging_cents', 'other_cents', 'fixed_fee_cents', 'payment_fee_bps', 'tax_bps'],
  },
  { title: '4. Sua margem de lucro', keys: ['margin_bps'] },
];
const costFieldCategory: Record<keyof PrintCosts, Exclude<keyof typeof PRINT_COST_COLORS, 'loss'>> = {
  grams: 'filament', cents_per_gram: 'filament',
  watts: 'machine', energy_cents_kwh: 'machine', hours: 'machine', machine_cents_hour: 'machine', loss_bps: 'machine',
  labor_cents: 'labor', finishing_cents: 'labor', packaging_cents: 'labor', other_cents: 'labor', fixed_fee_cents: 'labor',
  payment_fee_bps: 'fees', tax_bps: 'fees', margin_bps: 'profit',
};
const costIcons = {
  filament: Layers3,
  machine: Printer,
  labor: Package,
  fees: CreditCard,
};

const formatPercent = (percent: number) =>
  percent.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';

const extraFields = new Set([
  'loss_bps',
  'packaging_cents',
  'other_cents',
  'fixed_fee_cents',
  'payment_fee_bps',
  'tax_bps',
]);

// The office keeps the configured extras as editable suggestions until the
// merchant explicitly includes them in this calculation.
const optionalCostLabels: Partial<Record<keyof PrintCosts, string>> = {
  labor_cents: 'Mão de obra',
  finishing_cents: 'Acabamento',
  packaging_cents: 'Embalagem / acessórios',
  other_cents: 'Outros custos',
  fixed_fee_cents: 'Taxa fixa',
  loss_bps: 'Reserva para perdas',
  payment_fee_bps: 'Taxa do pagamento',
  tax_bps: 'Impostos',
};

const baseGroup = { title: 'Dados da impressão', keys: ['grams', 'cents_per_gram', 'hours', 'margin_bps'] };

const inputIcons: Partial<Record<keyof PrintCosts, typeof Weight>> = { grams: Weight, hours: Clock3, cents_per_gram: Disc3, margin_bps: TrendingUp };

function CalculatorDisclosure({ enabled, label, icon, children }: {
  enabled: boolean;
  label: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  if (!enabled) return children;
  return (
    <SmoothCollapse className="p3-calc-disclosure" variant="bare" title={<>{icon}<span>{label}</span></>}>
      <div>{children}</div>
    </SmoothCollapse>
  );
}

export default function PrintCalculator({
  urgencyBps,
  onApply,
  initialCosts,
  initialFavorites,
  locationCity,
  locationState,
  onFavoriteSaved,
  onSaveDefaults,
  extended = false,
  items = [],
  allowImport = false,
  allowStlEstimate,
  initialUnknown = [],
  applyLabel = 'Usar no orçamento',
  initialMaterialId = '',
  storeId,
  onImportedSource,
  onStlEstimate,
  onSnapshotChange,
  onReset,
  batchQuantity,
  initialBasis,
  initialUnits = 1,
  initialCycles = 1,
  initialUrgent = false,
  initialFinalCents,
  onProjectFile,
  enableBatch,
  simplifiedView = false,
  productionComparison,
}: {
  batchQuantity?: number;
  initialBasis?: PrintCostBasis;
  initialUnits?: number;
  initialCycles?: number;
  initialUrgent?: boolean;
  initialFinalCents?: number;
  onProjectFile?: (file: File | undefined) => void;
  enableBatch?: boolean;
  simplifiedView?: boolean;
  productionComparison?: {
    catalogPrice?: number;
    availableStock?: number;
    scenarios?: PrintBatchScenario[];
    onChange?: (scenarios: PrintBatchScenario[]) => void;
    onSave?: () => void;
    saveBusy?: boolean;
  };
  applyLabel?: string;
  initialUnknown?: string[];
  items?: InventoryItem[];
  allowImport?: boolean;
  allowStlEstimate?: boolean;
  urgencyBps: number;
  initialCosts?: Partial<PrintCosts>;
  initialFavorites?: PrintFavorites;
  locationCity?: string;
  locationState?: string;
  onFavoriteSaved?: () => void;
  extended?: boolean;
  onSaveDefaults?: (costs: PrintCosts) => Promise<boolean>;
  onApply: (costs: PrintCosts, finalCents: number, urgent: boolean, plan: PrintCalculatorPlan) => void;
  initialMaterialId?: string;
  storeId?: string;
  onImportedSource?: (info: { filename: string; plateName: string; source: PrintSource }) => void;
  onStlEstimate?: (payload: StlCalculatedPayload | undefined) => void;
  onSnapshotChange?: (state: PrintCalculatorSnapshot) => void;
  onReset?: () => void;
}) {
  const hintId = useId();
  const [localScenarios, setLocalScenarios] = useState<PrintBatchScenario[]>([]);
  const batchScenarios = productionComparison?.scenarios ?? localScenarios;
  const showStlEstimator = allowStlEstimate ?? allowImport;
  const unifiedImport = simplifiedView && allowImport && showStlEstimator;
  const [calculatorFile, setCalculatorFile] = useState<CalculatorFile>();
  const [profileAppearance, setProfileAppearance] = useState<ProjectAppearance>();
  const [appearanceFile, setAppearanceFile] = useState<File>();
  const profileFile = unifiedImport
    ? calculatorFile?.kind === 'model' && /\.3mf$/i.test(calculatorFile.file.name) ? calculatorFile.file : undefined
    : appearanceFile;
  const showBatch = enableBatch ?? (showStlEstimator || allowImport || batchQuantity !== undefined);
  const initialMaterial = initialMaterialId
    ? items.find((i) => i.id === initialMaterialId && i.active && inventoryCostPerGram(i) !== null)
    : undefined;
  const initialMaterialCost = initialMaterial ? inventoryCostPerGram(initialMaterial) : null;

  const [favorites, setFavorites] = useState<PrintFavorites>(initialFavorites || {});
  const [favoriteDefaults, setFavoriteDefaults] = useState<Partial<PrintCosts>>({});
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [favoriteMessage, setFavoriteMessage] = useState('');
  const [activeInspector, setActiveInspector] = useState<'printer'|'filament'|'energy'|'margin'|'extras'|'advanced'|null>(null);
  const [activeExtra, setActiveExtra] = useState<keyof PrintCosts>();
  const inspectorRef=useRef<HTMLElement>(null);
  useEffect(()=>{
    if(!activeInspector)return;
    const editor=inspectorRef.current;
    const dock=document.querySelector('.p3-setting-list-docked');
    if(dock&&editor){
      const top=dock.getBoundingClientRect().bottom+8;
      const rect=editor.getBoundingClientRect();
      if(rect.top<top||rect.top>window.innerHeight-100){editor.style.scrollMarginTop=`${top}px`;editor.scrollIntoView({block:'start'});editor.style.scrollMarginTop='';}
    }else if(window.matchMedia('(max-width:600px)').matches)editor?.scrollIntoView({block:'nearest'});
  },[activeInspector]);
  const printerDrafts = useRef<Record<string,{machine_cents_hour:number;value:string;hours:string;maintenance:string;calibration:PrintCalibration}>>({});
  const filamentDrafts = useRef<Record<string,number>>({});

  const manualPowerByPair=useRef<Record<string,number|null>>({});
  const initialPowerMaterial=powerMaterialFor(initialMaterial?.name || initialFavorites?.filament);
  const initialPrinterPreset=PRINTER_PRESETS.find(p=>p.id===initialFavorites?.printer);
  const initialPower=initialPrinterPreset?resolvePrinterPower({printerId:initialPrinterPreset.id,material:initialPowerMaterial,baseline:initialPrinterPreset.watts,saved:initialFavorites?.printer_power,legacyWatts:initialCosts?.watts,legacyMaterial:powerMaterialFor(initialFavorites?.filament)}):undefined;
  const [powerMaterial,setPowerMaterial]=useState<PowerMaterial>(initialPowerMaterial);
  const [powerMode,setPowerMode]=useState<PowerMode>(initialPower?.mode||'auto');
  const tariffTouched = useRef(false);
  const automaticTariff = useRef<number | undefined>(undefined);

  const [costs, setCosts] = useState<PrintCosts>(() => ({
    ...defaultPrintCosts,
    ...(simplifiedView ? { labor_cents: 0, finishing_cents: 0, machine_cents_hour: 0 } : {}),
    ...initialCosts,
    ...(initialPower && !(initialCosts?.watts===0&&initialCosts?.energy_cents_kwh===0) ? {watts:initialPower.watts}:{}),
    ...(simplifiedView ? { grams: 0, hours: 0 } : {}),
    ...(initialMaterialCost !== null ? { cents_per_gram: initialMaterialCost } : {}),
  }));
  const [known, setKnown] = useState(() => {
    const base = initialCosts
      ? (simplifiedView ? ['cents_per_gram'] : ['grams', 'hours', 'cents_per_gram']).filter(
          (k) => !initialUnknown.includes(k) && Number.isFinite(initialCosts[k as keyof PrintCosts]),
        )
      : [];
    const set = new Set(base);
    if (initialMaterialCost !== null) set.add('cents_per_gram');
    return set;
  });
  const [sources, setSources] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      fields.map(({ key }) => {
        if (key === 'cents_per_gram' && initialMaterial && initialMaterialCost !== null) {
          return [key, `Estoque: ${initialMaterial.name}`];
        }
        return [
          key,
          simplifiedView && (key === 'grams' || key === 'hours') ? 'Não informado' : initialCosts && Object.hasOwn(initialCosts, key) && !initialUnknown.includes(key)
            ? 'Padrão da loja / orçamento'
            : ['grams', 'hours', 'cents_per_gram'].includes(key)
              ? 'Não informado'
              : 'Referência inicial — revise',
        ];
      }),
    ),
  );
  const [reviewed, setReviewed] = useState(false);
  const [reviewedUnits, setReviewedUnits] = useState<number>();
  const [localUnits, setUnits] = useState(initialUnits);
  const [basis, setBasis] = useState<PrintCostBasis>(() => initialBasis || {});
  const [detailed, setDetailed] = useState(false);
  const [includedExtras, setIncludedExtras] = useState<Set<keyof PrintCosts>>(() => new Set());
  const [calibration, setCalibration] = useState<PrintCalibration>(() => initialFavorites?.printer
    ? initialFavorites.printer_calibration ?? noPrintCalibration : noPrintCalibration);
  const [measuredInputs, setMeasuredInputs] = useState(false);
  const calibratedCosts = useMemo(() => measuredInputs ? costs : applyPrintCalibration(costs, calibration),
    [costs, calibration, measuredInputs]);
  const pricedCosts = useMemo<PrintCosts>(() => {
    if (!simplifiedView) return calibratedCosts;
    const inactive = Object.keys(optionalCostLabels).filter(key => !detailed || !includedExtras.has(key as keyof PrintCosts));
    return { ...calibratedCosts, ...Object.fromEntries(inactive.map(key => [key, 0])) };
  }, [calibratedCosts, detailed, includedExtras, simplifiedView]);
  const calculationBasis = useMemo<PrintCostBasis>(() => {
    if (!simplifiedView) return basis;
    return Object.fromEntries(Object.entries(basis).filter(([key]) =>
      !optionalCostLabels[key as keyof PrintCosts] || (detailed && includedExtras.has(key as keyof PrintCosts))));
  }, [basis, detailed, includedExtras, simplifiedView]);
  const [cycleCount, setCycleCount] = useState(initialCycles);
  const units = batchQuantity ?? localUnits;
  const hasCycle = Object.values(calculationBasis).includes('cycle');
  const hasSharedCosts = Object.values(calculationBasis).some(value => value && value !== 'piece');
  const cycles = hasCycle ? cycleCount : 1;
  const validUnits = Number.isInteger(units) && units >= 1 && units <= 100000 &&
    Number.isInteger(cycles) && cycles >= 1 && cycles <= units;
  const unitCosts = useMemo(() => validUnits ? allocatePrintCosts(pricedCosts, units, calculationBasis, cycles) : pricedCosts,
    [pricedCosts, units, calculationBasis, cycles, validUnits]);
  const [rollPrice, setRollPrice] = useState('');
  const [rollGrams, setRollGrams] = useState('1000');
  const [inputError, setInputError] = useState('');
  const [imported, setImported] = useState<{ grams: number | null; hours: number | null; label: string }>();
  const [stlResetKey, setStlResetKey] = useState(0);
  const [importResetKey, setImportResetKey] = useState(0);
  const [selectedStockItemId, setSelectedStockItemId] = useState(() => initialMaterial?.id || '');
  const [selectedPrinterId, setSelectedPrinterId] = useState(initialFavorites?.printer || '');
  const [selectedFilamentPresetId, setSelectedFilamentPresetId] = useState(initialMaterial ? '' : initialFavorites?.filament || '');
  const [selectedChannelId, setSelectedChannelId] = useState('');
  const [breakEvenReais, setBreakEvenReais] = useState('45');
  const [partnership, setPartnership] = useState<PartnershipData>();
  const [selectedPartnerId, setSelectedPartnerId] = useState('');
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [urgent, setUrgent] = useState(initialUrgent);
  const [final, setFinal] = useState(initialFinalCents === undefined ? '' : (initialFinalCents/100).toFixed(2));
  const [resetNotice, setResetNotice] = useState('');
  const combinedRate = costs.watts === 0 && costs.energy_cents_kwh === 0;
  const hourly = machineHourlyCosts(costs);
  const previousEnergy = useRef({ watts: defaultPrintCosts.watts, energy_cents_kwh: defaultPrintCosts.energy_cents_kwh });
  const [printerValue, setPrinterValue] = useState(() => PRINTER_PRESETS.find(p=>p.id===initialFavorites?.printer)?.purchaseReais?.toString() || '');
  const [usefulHours, setUsefulHours] = useState(() => PRINTER_PRESETS.find(p=>p.id===initialFavorites?.printer)?.usefulHours?.toString() || '');
  const [maintenanceValue, setMaintenanceValue] = useState('');
  const estimatedDepreciation = printerValue !== '' && usefulHours !== '' && Number(printerValue) >= 0
    && Number(maintenanceValue) >= 0 && Number(usefulHours) > 0
    ? (Number(printerValue) + Number(maintenanceValue)) * 100 / Number(usefulHours) : null;

  const setMachineRateMode = (combined: boolean) => {
    if (combined === combinedRate) return;
    if (combined) {
      previousEnergy.current = { watts: costs.watts, energy_cents_kwh: costs.energy_cents_kwh };
      setCosts(c => withCombinedMachineRate(c, machineHourlyCosts(c).totalCents));
    } else {
      const watts = previousEnergy.current.watts || defaultPrintCosts.watts;
      const energy = watts / 1000 * previousEnergy.current.energy_cents_kwh;
      const tariff = energy <= costs.machine_cents_hour ? previousEnergy.current.energy_cents_kwh : 0;
      setCosts(c => ({ ...c, watts, energy_cents_kwh: tariff, machine_cents_hour: Math.max(0, c.machine_cents_hour - watts / 1000 * tariff) }));
    }
    setSources(s => ({ ...s, watts: combined ? 'Incluída no custo por hora' : 'Revise a potência',
      energy_cents_kwh: combined ? 'Incluída no custo por hora' : 'Revise a tarifa',
      machine_cents_hour: combined ? 'Custo completo por hora' : 'Depreciação / manutenção — revise' }));
    setSelectedPrinterId('');
    setReviewed(false);
    setFinal('');
    setSaved('');
  };

  useEffect(() => {
    if (!storeId) return;
    let active = true;
    void partnershipApi
      .load(storeId)
      .then((res) => {
        if (!active) return;
        setPartnership(res);
        if (!simplifiedView && res.settings.enabled && res.partners.length > 0 && !selectedPartnerId) {
          const first = res.partners.find((p) => p.active) || res.partners[0];
          setSelectedPartnerId(first.id);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [storeId]);

  const activePartners = useMemo(
    () => (partnership?.settings.enabled ? partnership.partners.filter((p) => p.active) : []),
    [partnership],
  );
  const partnerItems = useMemo(() => {
    if (!partnership?.settings.enabled || !selectedPartnerId) return items;
    return itemsForPartner(items, partnership.owners, selectedPartnerId);
  }, [items, partnership, selectedPartnerId]);

  const stockFilaments = useMemo(
    () => partnerItems.filter((i) => i.active && inventoryCostPerGram(i) !== null),
    [partnerItems],
  );

  const change = (key: keyof PrintCosts, value: number, source = 'Informado por você') => {
    if (key === 'energy_cents_kwh') tariffTouched.current = true;
    if(key==='watts'&&selectedPrinterId){manualPowerByPair.current[`${selectedPrinterId}:${powerMaterial}`]=value;setPowerMode('manual');}
    if (key === 'grams' || key === 'hours') setImported(undefined);
    setCosts((c) => ({ ...c, [key]: value }));
    setKnown((k) => new Set(k).add(key));
    setSources((s) => ({ ...s, [key]: source }));
    setReviewed(false);
    setFinal('');
    setSaved('');
    setResetNotice('');
  };

  const currentPowerReference=printerPowerReference(selectedPrinterId,powerMaterial);
  const resolvePower=(printerId:string,material:PowerMaterial,defaults= favoriteDefaults,stored=favorites)=>{
    const preset=PRINTER_PRESETS.find(p=>p.id===printerId);
    if(!preset)return undefined;
    return resolvePrinterPower({printerId,material,baseline:preset.watts,
      saved:stored.printer===printerId?stored.printer_power:undefined,
      legacyWatts:stored.printer===printerId?(defaults.watts??initialCosts?.watts):undefined,
      legacyMaterial:powerMaterialFor(stored.filament),
      sessionWatts:manualPowerByPair.current[`${printerId}:${material}`]});
  };
  const applyPowerMaterial=(material:PowerMaterial)=>{
    setPowerMaterial(material);
    if(combinedRate||!selectedPrinterId)return;
    const next=resolvePower(selectedPrinterId,material);
    if(!next)return;
    setPowerMode(next.mode);
    setCosts(c=>({...c,watts:next.watts}));
    setSources(s=>({...s,watts:next.mode==='manual'?'Medição personalizada desta combinação':next.reference.watts===null?'Sem referência específica':`Referência ${powerMaterialLabel[material]}`}));
    setReviewed(false);setFinal('');setSaved('');
  };
  const restoreReferencePower=()=>{
    if(!selectedPrinterId || currentPowerReference.watts===null)return;
    manualPowerByPair.current[`${selectedPrinterId}:${powerMaterial}`]=null;
    setPowerMode('auto');setCosts(c=>({...c,watts:currentPowerReference.watts!}));
    setSources(s=>({...s,watts:`Referência ${powerMaterialLabel[powerMaterial]}`}));
    setReviewed(false);setFinal('');setSaved('');
  };
  // Persist only reusable rates, not project measurements, quantity or opt-in extras.
  useEffect(()=>{
    if (!simplifiedView || !locationCity || !locationState || initialCosts?.energy_cents_kwh !== undefined) return;
    let live=true;
    const norm=(v:string)=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
    void import('../../printing/energyTariffs.json').then(({default:data})=>{
      if(!live || tariffTouched.current) return;
      const city=data.cities.find(c=>norm(String(c[0]))===norm(locationCity)&&norm(String(c[1]))===norm(locationState));
      if(city?.length!==3) return;
      const provider=data.providers[Number(city[2])];
      const tariff=provider?.B1;
      if(!tariff || String(tariff[1])<new Date().toISOString().slice(0,10))return;
      const rate=Math.round(Number(tariff[0])*100000)/1000;
      automaticTariff.current=rate;
      setCosts(c=>c.watts===0&&c.energy_cents_kwh===0?c:{...c,energy_cents_kwh:rate});
      setSources(v=>({...v,energy_cents_kwh:`ANEEL · ${provider.name} B1, sem tributos`}));
      setReviewed(false);setFinal('');
    }).catch(()=>{ /* manual tariff remains available */ });
    return ()=>{live=false;};
  },[simplifiedView,locationCity,locationState,initialCosts?.energy_cents_kwh]);
  const favorite = (kind: PrintFavoriteKind, id: string, patch: Partial<PrintCosts>, label: string) => {
    const same = favorites[kind] === id;
    const valuesMatch = Object.entries(patch).every(([k,v]) => (kind==='printer'&&k==='watts'&&favorites.printer_power?.mode==='auto'&&powerMode==='auto') || (favoriteDefaults[k as keyof PrintCosts] ?? initialCosts?.[k as keyof PrintCosts]) === v);
    const powerMatch=kind!=='printer'||(favorites.printer_power?.mode===powerMode&&(powerMode==='auto'||(favorites.printer_power?.material===powerMaterial&&favorites.printer_power.watts===costs.watts)));
    const savedCalibration = favorites.printer_calibration ?? noPrintCalibration;
    const calibrationMatch = kind !== 'printer' || (
      calibration.filament_bps === savedCalibration.filament_bps && calibration.time_bps === savedCalibration.time_bps
    );
    const active = same && valuesMatch && powerMatch && calibrationMatch;
    return <button type="button" className="p3-favorite-star" aria-label={active ? `Remover favorito: ${label}` : `Definir como padrão: ${label}`}
      title={active ? 'Remover estrela (mantém os valores salvos)' : same ? 'Atualizar valores deste favorito' : 'Salvar seleção e valor atual para novos cálculos'}
      aria-pressed={same} disabled={!storeId || initialFavorites===undefined || favoriteBusy || !id || (kind==='filament' && !known.has('cents_per_gram')) || (kind==='printer'&&powerMaterial!=='unknown'&&currentPowerReference.watts===null&&powerMode!=='manual')}
      onClick={async ()=>{
        if (!storeId || favoriteBusy) return;
        setFavoriteBusy(true);
        setFavoriteMessage('');
        try {
          const saveCalibration = same ? !calibrationMatch : calibration.filament_bps !== 0 || calibration.time_bps !== 0;
          const payload: PrintFavoritePatch = kind === 'printer' ? {
            ...patch,
            power_material: powerMaterial,
            power_mode: powerMode,
            ...(saveCalibration ? { printer_calibration: calibration } : {}),
          } : patch;
          const response = await printingApi.saveFavorite(storeId,kind,active?null:id,active?{}:payload);
          setFavorites(response.favorites);
          setFavoriteDefaults(response.costs);
          onFavoriteSaved?.();
          setFavoriteMessage(active?'Estrela removida. Os valores salvos permanecem.':'Padrão da loja salvo.');
        } catch(e) { setFavoriteMessage('Não foi possível salvar o padrão. '+(e instanceof Error?e.message:'')); }
        finally { setFavoriteBusy(false); }
      }}><Star size={19} fill={same?'currentColor':'none'} aria-hidden="true"/></button>;
  };
  const toggleExtra = (key: keyof PrintCosts, enabled: boolean) => {
    setIncludedExtras(current => {
      const next = new Set(simplifiedView && enabled && !detailed ? [] : current);
      if (enabled) next.add(key);
      else next.delete(key);
      return next;
    });
    if (enabled && key === 'packaging_cents') {
      setBasis(current => current.packaging_cents ? current : { ...current, packaging_cents: 'batch' });
    }
    setReviewed(false);
    setFinal('');
    setSaved('');
  };

  const handleResetCalculator = () => {
    const cleanCosts: PrintCosts = {
      ...defaultPrintCosts,
      ...(simplifiedView ? { labor_cents: 0, finishing_cents: 0, machine_cents_hour: 0 } : {}),
      ...initialCosts,
      ...(automaticTariff.current!==undefined && initialCosts?.energy_cents_kwh===undefined ? {energy_cents_kwh:automaticTariff.current} : {}),
      ...favoriteDefaults,
      grams: 0,
      hours: 0,
      ...(initialMaterialCost !== null ? { cents_per_gram: initialMaterialCost } : {}),
    };
    manualPowerByPair.current={};
    const nextMaterial=powerMaterialFor(initialMaterial?.name||favorites.filament);
    const nextPower=resolvePower(favorites.printer||'',nextMaterial);
    if(nextPower&&!(cleanCosts.watts===0&&cleanCosts.energy_cents_kwh===0))cleanCosts.watts=nextPower.watts;
    setPowerMaterial(nextMaterial);setPowerMode(nextPower?.mode||'auto');
    setCosts(cleanCosts);
    setCalibration(favorites.printer ? favorites.printer_calibration ?? noPrintCalibration : noPrintCalibration);
    setMeasuredInputs(false);
    setActiveInspector(null); setActiveExtra(undefined); printerDrafts.current={}; filamentDrafts.current={};
    setPrinterValue(PRINTER_PRESETS.find(p=>p.id===favorites.printer)?.purchaseReais?.toString() || '');
    setUsefulHours(PRINTER_PRESETS.find(p=>p.id===favorites.printer)?.usefulHours?.toString() || '');
    setMaintenanceValue('');
    if (simplifiedView) { setDetailed(false); setIncludedExtras(new Set()); }
    previousEnergy.current = { watts: defaultPrintCosts.watts, energy_cents_kwh: defaultPrintCosts.energy_cents_kwh };
    const nextKnown = new Set<string>();
    if (
      initialMaterialCost !== null ||
      (Number.isFinite(favoriteDefaults.cents_per_gram ?? initialCosts?.cents_per_gram) && !initialUnknown.includes('cents_per_gram'))
    ) {
      nextKnown.add('cents_per_gram');
    }
    setKnown(nextKnown);
    setSources(
      Object.fromEntries(
        fields.map(({ key }) => {
          if (key === 'cents_per_gram' && nextKnown.has('cents_per_gram')) {
            return [key, initialMaterial ? `Estoque: ${initialMaterial.name}` : 'Padrão da loja / orçamento'];
          }
          if (key === 'grams' || key === 'hours' || key === 'cents_per_gram') {
            return [key, 'Não informado'];
          }
          return [key, initialCosts && Object.hasOwn(initialCosts, key) ? 'Padrão da loja' : 'Referência inicial — revise'];
        }),
      ),
    );
    setReviewed(false);
    setUnits(1);
    setBasis(initialBasis || {});
    setCycleCount(1);
    setRollPrice('');
    setRollGrams('1000');
    setInputError('');
    setImported(undefined);
    setStlResetKey((k) => k + 1);
    setCalculatorFile(undefined);
    setLocalScenarios([]);
    setAppearanceFile(undefined);
    setProfileAppearance(undefined);
    setImportResetKey((k) => k + 1);
    setSelectedPrinterId(favorites.printer || '');
    setSelectedFilamentPresetId(initialMaterial ? '' : favorites.filament || '');
    setSelectedChannelId('');
    setSelectedStockItemId(initialMaterial?.id || '');
    setUrgent(false);
    setFinal('');
    setSaved('');
    setResetNotice('Cálculo limpo. Pronto para iniciar um novo projeto do zero.');
    onStlEstimate?.(undefined);
    onProjectFile?.(undefined);
    onReset?.();
  };

  const selectStockFilament = (item: InventoryItem) => {
    const value = inventoryCostPerGram(item);
    if (value === null) return;
    setSelectedStockItemId(item.id);
    setSelectedFilamentPresetId('');
    applyPowerMaterial(powerMaterialFor(item.name));
    change('cents_per_gram', value, `Estoque: ${item.name}`);
  };

  const applyPrinterPreset = (presetId: string) => {
    const preset = PRINTER_PRESETS.find((p) => p.id === presetId);
    if (!preset || (simplifiedView && presetId===selectedPrinterId)) return;
    if (simplifiedView && selectedPrinterId) printerDrafts.current[selectedPrinterId]={machine_cents_hour:costs.machine_cents_hour,value:printerValue,hours:usefulHours,maintenance:maintenanceValue,calibration};
    const draft=simplifiedView?printerDrafts.current[presetId]:undefined;
    const nextPower=resolvePower(presetId,powerMaterial);
    setPowerMode(nextPower?.mode||'auto');
    setSelectedPrinterId(preset.id);
    setCalibration(draft?.calibration ?? (favorites.printer === presetId ? favorites.printer_calibration : undefined) ?? noPrintCalibration);
    if (simplifiedView) {
      setPrinterValue(draft?.value ?? preset.purchaseReais?.toString() ?? '');
      setUsefulHours(draft?.hours ?? preset.usefulHours?.toString() ?? '');
      setMaintenanceValue(draft?.maintenance ?? '');
    }
    setCosts((c) => ({ ...c, watts: nextPower?.watts ?? preset.watts, energy_cents_kwh: combinedRate ? (automaticTariff.current ?? defaultPrintCosts.energy_cents_kwh) : c.energy_cents_kwh, machine_cents_hour: draft?.machine_cents_hour ?? (favorites.printer===presetId ? (favoriteDefaults.machine_cents_hour ?? initialCosts?.machine_cents_hour ?? preset.machineCentsHour) : preset.machineCentsHour) }));
    setSources((s) => ({
      ...s,
      watts: nextPower?.mode==='manual'?'Medição personalizada desta combinação':`Referência ${preset.label} · ${powerMaterialLabel[powerMaterial]}`,
      machine_cents_hour: `Impressora ${preset.label}`,
    }));
    setReviewed(false);
    setFinal('');
    setSaved('');
    setResetNotice('');
  };

  const applyFilamentPreset = (presetId: string) => {
    const preset = FILAMENT_PRESETS.find((p) => p.id === presetId);
    if (!preset || (simplifiedView && presetId===selectedFilamentPresetId)) return;
    if(simplifiedView && selectedFilamentPresetId && known.has('cents_per_gram'))filamentDrafts.current[selectedFilamentPresetId]=costs.cents_per_gram;
    setSelectedStockItemId('');
    setSelectedFilamentPresetId(preset.id);
    applyPowerMaterial(powerMaterialFor(preset.id));
    change('cents_per_gram', (simplifiedView?filamentDrafts.current[presetId]:undefined) ?? (favorites.filament===presetId ? (favoriteDefaults.cents_per_gram ?? initialCosts?.cents_per_gram ?? preset.centsPerGram) : preset.centsPerGram), favorites.filament===presetId ? `Padrão da loja: ${preset.label}` : `Referência ${preset.label} (${preset.note})`);
  };

  const applyChannelPreset = (presetId: string) => {
    const preset = CHANNEL_FEE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedChannelId(preset.id);
    if (simplifiedView) {
      setDetailed(true);
      setIncludedExtras(current => new Set(current).add('payment_fee_bps'));
    }
    change('payment_fee_bps', preset.paymentFeeBps, `Canal ${preset.label}`);
  };

  const appliedMaterialRef = useRef(initialMaterial ? initialMaterial.id : '');
  useEffect(() => {
    if (!initialMaterialId || initialMaterialId === appliedMaterialRef.current) return;
    const found = items.find((i) => i.id === initialMaterialId && i.active && inventoryCostPerGram(i) !== null);
    if (!found) return;
    const value = inventoryCostPerGram(found);
    if (value === null) return;
    appliedMaterialRef.current = found.id;
    setSelectedStockItemId(found.id);
    setSelectedFilamentPresetId('');
    applyPowerMaterial(powerMaterialFor(found.name));
    change('cents_per_gram', value, `Estoque: ${found.name}`);
  }, [initialMaterialId, items]);

  const missing = [...missingQuoteInputs(costs, known),...(selectedPrinterId&&powerMaterial!=='unknown'&&!combinedRate&&currentPowerReference.watts===null&&powerMode!=='manual'?['potência medida para essa combinação']:[])];
  const applyImport = (grams: number | null, hours: number | null, label: string) => {
    setCosts((c) => ({ ...c, grams: grams ?? 0, hours: hours ?? 0 }));
    setMeasuredInputs(false);
    setBasis(b => ({ ...b, grams: 'batch', hours: 'batch' }));
    setKnown((k) => {
      const next = new Set(k);
      for (const [key, value] of [
        ['grams', grams],
        ['hours', hours],
      ] as const) {
        if (value === null) next.delete(key);
        else next.add(key);
      }
      return next;
    });
    setSources((s) => ({
      ...s,
      grams: grams === null ? 'Ausente no arquivo' : label,
      hours: hours === null ? 'Ausente no arquivo' : label,
    }));
    setReviewed(false);
    setFinal('');
    setResetNotice('');
  };

  const changeUnits = (next: number) => {
    if (batchQuantity !== undefined) return;
    setUnits(next);
    setReviewed(false);
    if (hasSharedCosts) setFinal('');
  };

  // Quantity supplied by the parent must invalidate a previously reviewed quote too.
  const lastUnits = useRef(units);
  useEffect(() => {
    if (lastUnits.current === units) return;
    lastUnits.current = units;
    setReviewed(false);
    if (hasSharedCosts) setFinal('');
  }, [units, hasSharedCosts]);

  const finalCents = final === '' ? null : Math.round(Number(final) * 100);
  const validFinal =
    finalCents === null || (Number.isSafeInteger(finalCents) && finalCents >= 0 && finalCents <= 100_000_000);
  const result = useMemo(() => {
    try {
      return { price: missing.length || !validUnits ? null : calculateAllocatedPrintPrice(pricedCosts, units, calculationBasis, cycles, urgent ? urgencyBps : 0), error: '' };
    } catch (error) {
      return { price: null, error: (error as Error).message };
    }
  }, [pricedCosts, units, calculationBasis, cycles, urgent, urgencyBps, missing.join(), validUnits]);
  const chosenCents = finalCents ?? result.price?.suggestedCents;
  const validChosen =
    chosenCents !== undefined && Number.isSafeInteger(chosenCents) && chosenCents >= 0 && chosenCents <= 100_000_000;

  const visualInsights = useMemo(() => {
    if (!result.price || !validFinal) return null;
    const sale = final === '' ? result.price.suggestedCents : finalCents!;
    try {
      const selectedBatch = calculatePrintBatch(pricedCosts, units, sale, calculationBasis, cycles);
      const profit = averagePrintBatch(selectedBatch);
      const slices = costCompositionSlices(unitCosts, sale, profit);
      const quantities = hasSharedCosts ? [units] : [...new Set([1, 5, 10, 25, units])].sort((a, b) => a - b);
      const batch = {
        rows: quantities.map(q => calculatePrintBatch(pricedCosts, q, sale, calculationBasis, cycles)),
        profitPerHourCents: selectedBatch.hoursTotal > 0 ? Math.round(selectedBatch.profitTotalCents / selectedBatch.hoursTotal) : null,
      };
      return { sale, profit, slices, batch, selectedBatch };
    } catch {
      return null;
    }
  }, [pricedCosts, unitCosts, final, finalCents, result.price, validFinal, units, calculationBasis, cycles, hasSharedCosts]);

  const onSnapshotChangeRef = useRef(onSnapshotChange);
  onSnapshotChangeRef.current = onSnapshotChange;
  useEffect(() => {
    const valid = Boolean(
      result.price && visualInsights &&
        validChosen &&
        validFinal &&
        !missing.length &&
        validUnits,
    );
    onSnapshotChangeRef.current?.({
      costs: unitCosts,
      rawCosts: pricedCosts, basis: calculationBasis, cycles, urgencyBps: urgent ? urgencyBps : 0,
      finalCents: chosenCents ?? null,
      suggestedCents: result.price?.suggestedCents ?? null,
      baseCents: visualInsights?.profit.baseCents ?? null,
      profitCents: visualInsights?.profit.profitCents ?? null,
      reviewed: reviewed && reviewedUnits === units,
      valid,
      urgent,
      units,
      batchScenarios: productionComparison ? batchScenarios : undefined,
      materialLabel: powerMaterial!=='unknown'&&powerMaterialFor(selectedFilamentPresetId)!==powerMaterial?powerMaterialLabel[powerMaterial]:FILAMENT_PRESETS.find(p=>p.id===selectedFilamentPresetId)?.label,
    });
  }, [
    unitCosts,
    pricedCosts, calculationBasis, cycles,
    chosenCents,
    result.price,
    visualInsights?.profit.profitCents,
    visualInsights?.profit.baseCents,
    reviewed,
    reviewedUnits,
    validChosen,
    validFinal,
    missing.length,
    imported,
    units,
    urgencyBps,
    urgent,
    selectedFilamentPresetId, powerMaterial, batchScenarios, Boolean(productionComparison),
  ]);

  const currentIsTable = (units === 1 || (calculationBasis.grams === 'batch' && calculationBasis.hours === 'batch')) &&
    cycles === 1 && ![sources.grams, sources.hours].some(source => /geometria 3D|STL fatiado no navegador/i.test(source || ''));
  const supportedPower = !missing.includes('potência medida para essa combinação');
  const captureScenario = (manual?: { quantity: number; grams: number; hours: number }) => {
    if (manual) {
      if (!known.has('cents_per_gram') || !supportedPower) throw new Error('Confira os custos da oficina antes de comparar.');
      const manualCosts = applyPrintCalibration({ ...pricedCosts, grams: manual.grams, hours: manual.hours }, calibration);
      return captureBatchScenario(manualCosts, manual.quantity, calculationBasis);
    }
    if (!currentIsTable || !visualInsights) throw new Error('Use os dados de uma mesa real ou informe os totais do fatiador.');
    return captureBatchScenario(pricedCosts, units, calculationBasis);
  };

  const useBatchScenario = ({ quantity, totals }: PrintBatchScenario, unitPrice: number | null) => {
    lastUnits.current = quantity;
    setUnits(quantity);
    setCycleCount(1);
    setCosts(totals);
    setBasis(Object.fromEntries(printQuantityFields.map(field => [field, 'batch'])));
    setKnown(new Set(['grams', 'hours', 'cents_per_gram']));
    setSources(Object.fromEntries(fields.map(({ key }) => [key, 'Mesa registrada na comparação'])));
    setIncludedExtras(new Set(Object.keys(optionalCostLabels).filter(field => (totals[field as keyof PrintCosts] ?? 0) > 0) as (keyof PrintCosts)[]));
    setDetailed(true);
    setMeasuredInputs(true);
    setSelectedStockItemId('');
    setSelectedFilamentPresetId('');
    setSelectedPrinterId('');
    setImported(undefined);
    setReviewed(false);
    setFinal(unitPrice === null ? '' : (unitPrice / 100).toFixed(2));
    setResetNotice(`Mesa de ${quantity} peça(s) aplicada. Confira o custo unitário e o preço antes de salvar.`);
    setSaved('');
  };

  const breakEvenCents =
    breakEvenReais !== '' && Number.isFinite(Number(breakEvenReais)) && Number(breakEvenReais) > 0
      ? Math.round(Number(breakEvenReais) * 100)
      : 0;
  const breakEvenUnits =
    visualInsights && breakEvenCents > 0
      ? calculateBreakEvenUnits(visualInsights.profit.profitCents, breakEvenCents)
      : null;

  const durationParts = useMemo(
    () => (known.has('hours') ? splitHoursAndMinutes(costs.hours) : { wholeHours: 0, minutes: 0 }),
    [costs.hours, known],
  );
  const kiloPriceEquivalent = known.has('cents_per_gram')
    ? ((costs.cents_per_gram ?? 0) * 10).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    : null;

  const estimate = showBatch ? visualInsights : null;
  const hasLoss = (estimate?.profit.profitCents ?? 0) < 0;
  const ProfitIcon = hasLoss ? TrendingDown : TrendingUp;
  const margin = estimate?.profit.marginBps;
  const marginOfSale = margin == null ? '—' : `${formatPercent(margin / 100)} da venda`;
  const chartSlices = estimate?.slices.filter(slice => slice.cents > 0) ?? [];
  const chartTotal = chartSlices.reduce((total, slice) => total + slice.cents, 0);
  let start = 0;
  const stops = chartSlices.map(slice => {
    const end = start + slice.cents / chartTotal * 100;
    const stop = `${slice.color} ${start}% ${end}%`;
    start = end;
    return stop;
  });

  const priceInputs = (
      <div className="p3-price-decision">
        <div className="p3-price-decision__top">
          <div>
            <h3><Coins size={16} aria-hidden="true" /> Preço de venda</h3>
            {simplifiedView ? (
              result.price && <p>Sugerido <strong>{moduleMoney(result.price.suggestedCents)}</strong></p>
            ) : result.price ? (
              <p>
                Custo médio por peça: <strong>{moduleMoney(visualInsights?.profit.baseCents ?? result.price.baseCents)}</strong> · Sugerido pela margem:{' '}
                <strong>{moduleMoney(result.price.suggestedCents)}</strong>
              </p>
            ) : (
              <p>Informe peso, tempo e custo do filamento acima para liberar o diagnóstico de lucro.</p>
            )}
          </div>
          {urgencyBps > 0 && (
            <label className="module-check p3-urgent-toggle">
              <input
                type="checkbox"
                checked={urgent}
                onChange={(e) => {
                  setUrgent(e.target.checked);
                  setReviewed(false);
                }}
              />
              <span>Urgência (+{urgencyBps / 100}%)</span>
            </label>
          )}
        </div>

        <div className="p3-final-price-row">
          <div className="p3-sale-price-field">
            <label>
              <span>
                <Coins size={14} aria-hidden="true" /> Preço final por unidade (R$)
              </span>
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder={result.price ? (result.price.suggestedCents / 100).toFixed(2) : '0.00'}
                value={final}
                aria-describedby={`${hintId}-price`}
                onChange={(e) => {
                  setFinal(e.target.value);
                  setReviewed(false);
                }}
              />
            </label>
            <small id={`${hintId}-price`}>Deixe em branco para usar o preço sugerido.</small>
          </div>
          {final !== '' && result.price && (
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                setFinal('');
                setReviewed(false);
              }}
            >
              <RotateCcw size={15} aria-hidden="true" /> Usar sugerido ({moduleMoney(result.price.suggestedCents)})
            </button>
          )}
        </div>

        {!validUnits && <p role="alert" className="p3-error">Informe de 1 a 100.000 peças e de 1 até a quantidade de peças em ciclos.</p>}

        {!validFinal && (
          <p role="alert" className="p3-error">
            Informe um preço final entre R$ 0 e R$ 1.000.000.
          </p>
        )}
      </div>
  );

  const saveDefaultsControl = (
    <>
        {onSaveDefaults && (detailed || simplifiedView) && (
          <div className="p3-save-defaults-row">
            <button
              type="button"
              className="button"
              disabled={!result.price || saving}
              onClick={async () => {
                setSaving(true);
                setSaved('');
                try {
                  if (await onSaveDefaults(reusablePrintDefaults(costs, initialCosts, basis))) {
                    setSaved('Padrões salvos nesta loja para os próximos cálculos.');
                  }
                } catch (e) {
                  setInputError((e as Error).message);
                } finally {
                  setSaving(false);
                }
              }}
            >
              Salvar padrões de custo da loja
            </button>
            <small>{simplifiedView ? 'Salva as referências da loja. Os adicionais continuam opcionais em cada projeto.' : 'Salva as tarifas e custos reutilizáveis, sem transformar o peso, tempo ou custos compartilhados deste projeto em padrão por peça.'}</small>
            {saved && (
              <p role="status" className="p3-success">
                {saved}
              </p>
            )}
          </div>
        )}
    </>
  );

  const confirmation = (
        <div className="p3-confirm-box">
          <label className="module-check">
            <input type="checkbox" checked={reviewed && reviewedUnits === units} onChange={(e) => { setReviewed(e.target.checked); setReviewedUnits(units); }} />
            <span>{simplifiedView ? 'Conferi os dados e custos da peça' : 'Conferi peso, tempo, fontes e todos os custos desta estimativa.'}</span>
          </label>
          <div className="p3-confirm-actions">
            <button
              type="button"
              className="button button-primary p3-apply-btn"
              disabled={
                !result.price || !visualInsights ||
                !validChosen ||
                (!reviewed || reviewedUnits !== units) ||
                !validUnits ||
                !validFinal
              }
              onClick={() =>
                reviewed && reviewedUnits === units &&
                validChosen &&
                validFinal &&
                validUnits &&
                !missing.length &&
                result.price && visualInsights &&
                onApply(unitCosts, final === '' ? result.price.suggestedCents : finalCents!, urgent, {
                  grams: basis.grams && basis.grams !== 'piece' ? visualInsights.selectedBatch.gramsTotal : unitCosts.grams,
                  hours: basis.hours && basis.hours !== 'piece' ? visualInsights.selectedBatch.hoursTotal : unitCosts.hours,
                  materialBasis: basis.grams && basis.grams !== 'piece' ? 'batch' : 'piece',
                  timeBasis: basis.hours && basis.hours !== 'piece' ? 'batch' : 'piece',
                })
              }
            >
              <CheckCircle2 size={17} aria-hidden="true" />
              {applyLabel}
            </button>
            <button type="button" className="button p3-cancel-calc-btn" onClick={handleResetCalculator}>
              <Trash2 size={16} aria-hidden="true" /> {simplifiedView ? 'Limpar' : 'Cancelar / Limpar cálculo'}
            </button>
          </div>
        </div>
  );

  const hasCalibration = calibration.filament_bps !== 0 || calibration.time_bps !== 0;
  const invalidateCalibrationReview = () => {
    setReviewed(false);
    setFinal('');
    setSaved('');
  };
  const changeCalibration = (field: keyof PrintCalibration, value: string) => {
    const percent = Number(value);
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) return;
    setCalibration(current => ({ ...current, [field]: Math.round(percent * 100) }));
    invalidateCalibrationReview();
  };
  const calibrationControls = (
    <SmoothCollapse
      className="p3-inspector-detail"
      variant="bare"
      title={`Ajustes de tempo e filamento${hasCalibration && !measuredInputs
        ? ` · +${formatPercent(calibration.time_bps / 100)} tempo · +${formatPercent(calibration.filament_bps / 100)} filamento`
        : ''}`}
    >
      <div className="p3-inspector-grid">
        <label>Tempo extra (%)<input type="number" min="0" max="100" step=".01" value={calibration.time_bps / 100}
          onChange={event => changeCalibration('time_bps', event.target.value)} /></label>
        <label>Filamento extra (%)<input type="number" min="0" max="100" step=".01" value={calibration.filament_bps / 100}
          onChange={event => changeCalibration('filament_bps', event.target.value)} /></label>
      </div>
      {hasCalibration && <label className="p3-calibration-measured">
        <input type="checkbox" checked={measuredInputs} onChange={event => {
          setMeasuredInputs(event.target.checked);
          invalidateCalibrationReview();
        }} /> Peso e tempo já medidos neste cálculo
      </label>}
      <small>Compare o total medido com o total do fatiador. Se 100 g previstos consumirem 108 g, informe 8% de filamento extra.</small>
      {simplifiedView && (selectedPrinterId && storeId && initialFavorites !== undefined) && <small>Use a estrela da impressora para guardar os ajustes como padrão da loja.</small>}
    </SmoothCollapse>
  );
  const printerPreset=PRINTER_PRESETS.find(p=>p.id===selectedPrinterId);
  const filamentPreset=FILAMENT_PRESETS.find(p=>p.id===selectedFilamentPresetId);
  const inspectorRows=[
    {id:'printer',label:'Impressora',value:printerPreset?.label||'Valores atuais',detail:`${costs.watts} W · ${moduleMoney(hourly.totalCents)}/h`,icon:Printer},
    {id:'filament',label:'Filamento',value:filamentPreset?.label||stockFilaments.find(p=>p.id===selectedStockItemId)?.name||(known.has('cents_per_gram')?'Preço manual':'Selecionar material'),detail:kiloPriceEquivalent?`${kiloPriceEquivalent}/kg`:'Sem preço',icon:Disc3},
    {id:'energy',label:'Energia',value:combinedRate?'Incluída na máquina':`R$ ${(costs.energy_cents_kwh/100).toLocaleString('pt-BR',{maximumFractionDigits:5})}/kWh`,detail:combinedRate?'':'Tarifa',icon:Zap},
    {id:'margin',label:'Margem',value:formatPercent(costs.margin_bps/100),detail:'',icon:TrendingUp},
    {id:'extras',label:'Adicionais',value:detailed&&includedExtras.size?`${includedExtras.size} incluído(s)`:'Nenhum incluído',detail:'',icon:Package},
    {id:'advanced',label:'Mais opções',value:'Estoque, taxas e fontes',detail:'',icon:SlidersHorizontal},
  ] as const;
  const compactSettings=(
    <section className="p3-compact-settings" aria-label="Configurações rápidas do cálculo">
      <PrintSettingsDock>
        {inspectorRows.map(({id,label,value,detail,icon:Icon})=><button type="button" className="p3-setting-row" key={id} aria-expanded={activeInspector===id} aria-controls={`${hintId}-inspector`} onClick={()=>{setActiveInspector(current=>current===id?null:id);setFavoriteMessage('');}}>
          <Icon size={17} aria-hidden="true"/><span><strong>{label}</strong><small>{value}</small></span>{detail&&<small className="p3-setting-detail">{detail}</small>}<ChevronRight size={15} aria-hidden="true"/>
        </button>)}
      </PrintSettingsDock>
      {activeInspector && activeInspector!=='advanced' && <section ref={inspectorRef} id={`${hintId}-inspector`} className="p3-inspector-card" aria-label={`Editar ${inspectorRows.find(r=>r.id===activeInspector)?.label.toLocaleLowerCase('pt-BR')}`}>
        <header><strong>{inspectorRows.find(r=>r.id===activeInspector)?.label}</strong><button type="button" className="p3-inspector-close" aria-label="Fechar edição" onClick={()=>setActiveInspector(null)}><X size={18}/></button></header>
        {activeInspector==='printer' && <>
          <div className="p3-inspector-options" role="group" aria-label="Impressoras disponíveis">
            {[...PRINTER_PRESETS].sort((a,b)=>Number(b.id===favorites.printer)-Number(a.id===favorites.printer)).map(p=><button key={p.id} type="button" aria-pressed={selectedPrinterId===p.id} onClick={()=>applyPrinterPreset(p.id)}><span>{p.label}</span>{favorites.printer===p.id&&<Star size={15} fill="currentColor" aria-label="Favorita"/>}{selectedPrinterId===p.id&&<CheckCircle2 size={15} aria-hidden="true"/>}</button>)}
          </div>
          <div className="p3-selected-config">
            <div className="p3-selected-config-head"><strong>{printerPreset?.label||'Máquina personalizada'}</strong>{printerPreset&&favorite('printer',selectedPrinterId,{watts:costs.watts,machine_cents_hour:costs.machine_cents_hour},printerPreset.label)}</div>
            <div className="p3-inspector-grid">
              {combinedRate?<label>Custo completo (R$/h)<input type="number" min="0" step=".01" value={costs.machine_cents_hour/100} onChange={e=>change('machine_cents_hour',Number(e.target.value)*100)}/></label>:<>
                <label>Potência média (W)<input type="number" min="0" step="1" value={costs.watts} onChange={e=>change('watts',Number(e.target.value))}/></label>
                <label>Depreciação e manutenção (R$/h)<input type="number" min="0" step=".01" value={costs.machine_cents_hour/100} onChange={e=>change('machine_cents_hour',Number(e.target.value)*100)}/></label>
              </>}
            </div>
            {printerPreset&&!combinedRate&&<div className="p3-power-reference">
              <small><strong>{powerMaterialLabel[powerMaterial]}</strong> · {powerMode==='manual'?'Medição personalizada':currentPowerReference.kind==='manufacturer'?'Referência do fabricante':currentPowerReference.kind==='measurement'?'Teste independente':currentPowerReference.kind==='estimate'?'Estimativa térmica':'Sem referência específica'} {currentPowerReference.watts!==null&&`· ${currentPowerReference.watts} W`}</small>
              {powerMaterial!=='unknown'&&currentPowerReference.watts===null&&<small role="status">{currentPowerReference.note} Informe potência medida.</small>}
              {powerMode==='manual'&&currentPowerReference.watts!==null&&<button type="button" className="button" onClick={restoreReferencePower}>Usar referência ({currentPowerReference.watts} W)</button>}
              {currentPowerReference.watts!==null&&<SmoothCollapse className="p3-inspector-detail" variant="bare" title="Base da potência"><small>{currentPowerReference.note} {currentPowerReference.source&&<a href={currentPowerReference.source} target="_blank" rel="noreferrer">Fonte</a>}. Temperatura e ambiente alteram o consumo.</small></SmoothCollapse>}
            </div>}
            <small>Energia {moduleMoney(hourly.energyCents)}/h · Reserva {moduleMoney(hourly.machineCents)}/h · Total <strong>{moduleMoney(hourly.totalCents)}/h</strong></small>
            {calibrationControls}
            <SmoothCollapse className="p3-inspector-detail" variant="bare" title="Calcular reposição e manutenção">
              <div className="p3-inspector-grid">
                <label>Valor da impressora (R$)<input type="number" min="0" step=".01" value={printerValue} onChange={e=>setPrinterValue(e.target.value)}/></label>
                <label>Vida útil estimada (horas)<input type="number" min="1" step="1" value={usefulHours} onChange={e=>setUsefulHours(e.target.value)}/></label>
                <label>Manutenção prevista nesse período (R$)<input type="number" min="0" step=".01" value={maintenanceValue} onChange={e=>setMaintenanceValue(e.target.value)}/></label>
              </div>
              <button type="button" className="button" disabled={combinedRate||estimatedDepreciation===null||!Number.isFinite(estimatedDepreciation)} onClick={()=>change('machine_cents_hour',depreciationCentsHour((Number(printerValue)+Number(maintenanceValue))*100,Number(usefulHours)),'Valor e manutenção ÷ vida útil estimada')}>{estimatedDepreciation!==null&&Number.isFinite(estimatedDepreciation)?'Usar '+moduleMoney(estimatedDepreciation)+'/h de reserva da máquina':'Calcular depreciação'}</button>
              {printerPreset&&printerValue&&<button type="button" className="button" disabled={combinedRate} onClick={()=>{const maintenance=Number(printerValue)*.1;setUsefulHours('3000');setMaintenanceValue(String(maintenance));change('machine_cents_hour',depreciationCentsHour((Number(printerValue)+maintenance)*100,3000),'Cenário cauteloso');}}>Cenário cauteloso</button>}
            </SmoothCollapse>
            <SmoothCollapse className="p3-inspector-detail" variant="bare" title="Forma de cálculo e fontes">
              <div role="group" aria-label="Forma de calcular o custo da impressora" className="p3-segmented-modes print-calculator-modes"><button type="button" className="button" aria-pressed={combinedRate} onClick={()=>setMachineRateMode(true)}>Custo completo</button><button type="button" className="button" aria-pressed={!combinedRate} onClick={()=>setMachineRateMode(false)}>Energia + desgaste</button></div>
              {printerPreset&&<small>{printerPreset.note} {printerPreset.sourceUrl&&<a href={printerPreset.sourceUrl} target="_blank" rel="noreferrer">Consumo</a>} {printerPreset.priceUrl&&<a href={printerPreset.priceUrl} target="_blank" rel="noreferrer">Preço</a>}</small>}
            </SmoothCollapse>
          </div>
        </>}
        {activeInspector==='filament' && <>
          <div className="p3-inspector-options" role="group" aria-label="Materiais disponíveis">
            {[...FILAMENT_PRESETS].sort((a,b)=>Number(b.id===favorites.filament)-Number(a.id===favorites.filament)).map(p=><button type="button" key={p.id} aria-pressed={selectedFilamentPresetId===p.id} onClick={()=>applyFilamentPreset(p.id)}><span>{p.label}</span>{favorites.filament===p.id&&<Star size={15} fill="currentColor" aria-label="Favorito"/>}{selectedFilamentPresetId===p.id&&<CheckCircle2 size={15} aria-hidden="true"/>}</button>)}
          </div>
          <div className="p3-selected-config">
            <div className="p3-selected-config-head"><strong>{filamentPreset?.label||'Material informado'}</strong>{filamentPreset&&favorite('filament',selectedFilamentPresetId,{cents_per_gram:costs.cents_per_gram},filamentPreset.label)}</div>
            <label>Custo do filamento por grama (R$)<input type="number" min="0" step=".001" value={known.has('cents_per_gram')?costs.cents_per_gram/100:''} onChange={e=>{setSelectedStockItemId('');change('cents_per_gram',Number(e.target.value)*100);if(e.target.value==='')setKnown(k=>{const n=new Set(k);n.delete('cents_per_gram');return n;});}}/></label>
            {kiloPriceEquivalent&&<small>{kiloPriceEquivalent}/kg</small>}
            {powerMaterial!=='unknown'&&selectedFilamentPresetId&&powerMaterialFor(selectedFilamentPresetId)!==powerMaterial&&<small role="status">Material do projeto: {powerMaterialLabel[powerMaterial]}. Confira o preço do filamento.</small>}
            <SmoothCollapse className="p3-inspector-detail" variant="bare" title="Calcular pelo rolo / estoque">
              {stockFilaments.length>0&&<label>Usar material do estoque<select value={selectedStockItemId} onChange={e=>{const item=stockFilaments.find(i=>i.id===e.target.value);if(item)selectStockFilament(item);}}><option value="">Selecione o material</option>{stockFilaments.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</select></label>}
              <div className="p3-inspector-grid"><label>Preço pago no rolo (R$)<input type="number" min="0" step=".01" value={rollPrice} onChange={e=>setRollPrice(e.target.value)}/></label><label>Peso líquido (g)<input type="number" min=".001" step="any" value={rollGrams} onChange={e=>setRollGrams(e.target.value)}/></label></div>
              <button type="button" className="button" disabled={rollPrice===''} onClick={()=>{try{setSelectedStockItemId('');change('cents_per_gram',spoolCostPerGram(Number(rollPrice),Number(rollGrams)),'Preço do rolo ÷ peso líquido');setInputError('');}catch(e){setInputError((e as Error).message);}}}>Usar custo deste rolo</button>
            </SmoothCollapse>
          </div>
        </>}
        {activeInspector==='energy' && <div className="p3-selected-config">
          <div className="p3-selected-config-head"><strong>Tarifa da loja</strong>{!combinedRate&&favorite('energy','manual',{energy_cents_kwh:costs.energy_cents_kwh},'tarifa de energia')}</div>
          {combinedRate?<small>A energia já está incluída no custo completo da máquina. Edite a forma de cálculo na impressora.</small>:<><label>Tarifa de energia (R$/kWh)<input type="number" min="0" step=".00001" value={costs.energy_cents_kwh/100} onChange={e=>change('energy_cents_kwh',Number(e.target.value)*100)}/></label><small>{sources.energy_cents_kwh} · {moduleMoney(hourly.energyCents)}/h</small><SmoothCollapse className="p3-inspector-detail" variant="bare" title="Consultar tarifa por cidade"><EnergyTariffPicker city={locationCity} state={locationState} onApply={(rate,source)=>change('energy_cents_kwh',rate,source)}/></SmoothCollapse></>}
        </div>}
        {activeInspector==='margin'&&<div className="p3-selected-config"><div className="p3-selected-config-head"><strong>Margem de venda</strong>{favorite('margin','manual',{margin_bps:costs.margin_bps},'margem')}</div><label>Margem sobre venda (%)<input type="number" min="0" step=".01" value={costs.margin_bps/100} onChange={e=>change('margin_bps',Number(e.target.value)*100)}/></label><div className="p3-inline-margin-chips">{MARGIN_PRESETS.map(p=><button key={p.bps} type="button" className="p3-mini-chip" aria-pressed={costs.margin_bps===p.bps} onClick={()=>change('margin_bps',p.bps)}>{p.bps/100}%</button>)}</div></div>}
        {activeInspector==='extras'&&<>
          <label className="p3-extra-cost-switch"><input type="checkbox" checked={detailed} onChange={e=>{setDetailed(e.target.checked);setReviewed(false);setFinal('');setSaved('');}}/><span>Incluir custos adicionais</span></label>
          <div className="p3-extra-list">{fields.filter(f=>optionalCostLabels[f.key]&&(extended||!extraFields.has(f.key))).map(({key,label,factor=1})=><div className="p3-extra-item" key={key}>
            <label className="p3-extra-cost-switch"><input type="checkbox" checked={detailed&&includedExtras.has(key)} aria-label={`Incluir ${optionalCostLabels[key]?.toLocaleLowerCase('pt-BR')}`} onChange={e=>{if(e.target.checked){setDetailed(true);setActiveExtra(key);}else if(activeExtra===key)setActiveExtra(undefined);toggleExtra(key,e.target.checked);}}/><span>{optionalCostLabels[key]}</span></label>
            <button type="button" aria-label={`Editar ${optionalCostLabels[key]}`} aria-expanded={activeExtra===key} onClick={()=>setActiveExtra(current=>current===key?undefined:key)}><ChevronRight size={16}/></button>
            {detailed&&includedExtras.has(key)&&activeExtra!==key&&<small className="p3-extra-current">{key.endsWith('_bps')?formatPercent((costs[key]??0)/100):moduleMoney(costs[key]??0)}</small>}
            {activeExtra===key&&<div className="p3-extra-value"><label>{label.replace(' por unidade','')}<input type="number" min="0" step=".01" value={(costs[key]??0)/factor} onChange={e=>change(key,Number(e.target.value)*factor)}/></label>
              {showBatch&&printQuantityFields.includes(key as PrintQuantityField)&&<select aria-label={`Base de ${label}`} value={basis[key as PrintQuantityField]||'piece'} onChange={e=>{setBasis(b=>({...b,[key]:e.target.value as NonNullable<PrintCostBasis[PrintQuantityField]>}));setReviewed(false);setFinal('');}}><option value="piece">Por peça</option><option value="batch">Lote inteiro</option><option value="cycle">Por ciclo de impressão</option></select>}
              {key==='packaging_cents'&&validUnits&&detailed&&includedExtras.has(key)&&<small>{moduleMoney(unitCosts.packaging_cents??0)} por peça</small>}
              {!includedExtras.has(key)&&<small>Valor só entra no cálculo quando marcado.</small>}
            </div>}
          </div>)}</div>
        </>}
        {favoriteMessage&&<small role="status">{favoriteMessage}</small>}
        {initialFavorites===undefined&&activeInspector!=='extras'&&<small role="status">Favoritos indisponíveis até a atualização do banco da loja.</small>}
      </section>}
    </section>
  );

  const advancedSettings = (
      <CalculatorDisclosure enabled={false} label="Ferramentas avançadas" icon={<Printer size={22} aria-hidden="true" />}>
      {activePartners.length > 0 && (
        <fieldset className="print-cost-group p3-calc-group">
          <legend>
            <Printer size={16} aria-hidden="true" /> Impressora e sócio responsável
          </legend>
          <div className="p3-preset-chips" role="group" aria-label="Sócio e impressora">
            {activePartners.map((p) => (
              <button
                key={p.id}
                type="button"
                className="p3-preset-chip"
                aria-pressed={selectedPartnerId === p.id}
                onClick={() => {
                  setSelectedPartnerId(p.id);
                  setCalibration(noPrintCalibration);
                  if (simplifiedView) {
                    setSelectedPrinterId('');
                    setPrinterValue('');
                    setUsefulHours('');
                    setMaintenanceValue('');
                    setSources(current => ({
                      ...current,
                      ...(p.printer_watts > 0 ? { watts: `Cadastro de ${p.name}` } : {}),
                      ...(p.machine_cents_hour > 0 ? { machine_cents_hour: `Cadastro de ${p.name}` } : {}),
                    }));
                  }
                  setReviewed(false);
                  setFinal('');
                  if (p.printer_watts > 0 || p.machine_cents_hour > 0) {
                    setCosts((c) => ({
                      ...c,
                      ...(p.printer_watts > 0 ? { watts: p.printer_watts, energy_cents_kwh: combinedRate ? defaultPrintCosts.energy_cents_kwh : c.energy_cents_kwh } : {}),
                      ...(p.machine_cents_hour > 0 ? { machine_cents_hour: p.machine_cents_hour } : {}),
                    }));
                  }
                }}
              >
                {p.name} · {p.printer_label || 'Impressora'}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <SmoothCollapse
        className="print-cost-group p3-calc-accordion"
        variant="bare"
        title={
          <div className="p3-calc-accordion__header-row">
            <span className="p3-calc-accordion__title">
              <Package size={16} aria-hidden="true" />
              <span>2. Calcular o custo pelo rolo ou estoque</span>
            </span>
            <small>{kiloPriceEquivalent ? `Atual: ${kiloPriceEquivalent}/kg` : 'Converta o valor pago no carretel'}</small>
          </div>
        }
      >
        <div className="p3-calc-accordion__body">
          {stockFilaments.length > 0 && (
            <label>
              Usar custo médio de um filamento do estoque
              <select
                value={selectedStockItemId}
                onChange={(e) => {
                  const item = stockFilaments.find((i) => i.id === e.target.value);
                  if (item) selectStockFilament(item);
                }}
              >
                <option value="">Selecione o material cadastrado</option>
                {stockFilaments.map((i) => {
                  const cpg = inventoryCostPerGram(i);
                  return (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.currentQuantity.toLocaleString('pt-BR')} {i.unit} ·{' '}
                      {cpg !== null ? `R$ ${(cpg * 10).toFixed(0)}/kg` : 'sem custo'})
                    </option>
                  );
                })}
              </select>
            </label>
          )}
          <div className="module-grid">
            <label>
              Preço pago no rolo (R$)
              <input
                type="number"
                min="0"
                step=".01"
                placeholder="Ex.: 110.00"
                value={rollPrice}
                onChange={(e) => setRollPrice(e.target.value)}
              />
            </label>
            <label>
              Peso líquido do filamento no rolo (g)
              <input
                type="number"
                min=".001"
                step="any"
                value={rollGrams}
                onChange={(e) => setRollGrams(e.target.value)}
              />
            </label>
          </div>
          <button
            type="button"
            className="button"
            disabled={rollPrice === ''}
            onClick={() => {
              try {
                setSelectedStockItemId('');
                if (!simplifiedView) setSelectedFilamentPresetId('');
                change(
                  'cents_per_gram',
                  spoolCostPerGram(Number(rollPrice), Number(rollGrams)),
                  'Preço do rolo ÷ peso líquido',
                );
                setInputError('');
              } catch (e) {
                setInputError((e as Error).message);
              }
            }}
          >
            Usar custo deste rolo
          </button>
          <p className="p3-calc-hint">
            Se o fatiador mostrar a purga ou a torre separadamente, some esse peso ao filamento da mesma base (peça, lote ou ciclo).
          </p>
        </div>
      </SmoothCollapse>

      <div className="p3-quick-assist-box" aria-label="Atalhos rápidos de preenchimento">
        {stockFilaments.length > 0 && (
          <div className="p3-preset-section">
            <span className="p3-preset-label">
              <Package size={14} aria-hidden="true" /> Seus filamentos em estoque (1 clique)
            </span>
            <div className="p3-preset-chips" role="group" aria-label="Filamentos do estoque">
              {stockFilaments.slice(0, 6).map((item) => {
                const cpg = inventoryCostPerGram(item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="p3-preset-chip"
                    aria-pressed={selectedStockItemId === item.id}
                    onClick={() => selectStockFilament(item)}
                  >
                    {item.name}
                    {cpg !== null && <small>R$ {(cpg * 10).toFixed(0)}/kg</small>}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="p3-preset-section">
          <span className="p3-preset-label">
            <Layers3 size={14} aria-hidden="true" /> Material de referência{' '}
            {stockFilaments.length > 0 ? '(se ainda não cadastrou no estoque)' : '(1 clique)'}
          </span>
          <div className="p3-preset-chips" role="group" aria-label="Referências de material">
            {FILAMENT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="p3-preset-chip"
                aria-pressed={selectedFilamentPresetId === preset.id}
                title={preset.note}
                onClick={() => applyFilamentPreset(preset.id)}
              >
                <span className="p3-color-dot" style={{ backgroundColor: preset.colorHex }} aria-hidden="true" />
                {preset.label}
                <small>R$ {preset.rollPriceReais}/kg</small>
              </button>
            ))}
          </div>
        </div>

        <SmoothCollapse
          className="p3-more-presets"
          variant="bare"
          title={<><Zap size={15} aria-hidden="true" /> {simplifiedView ? 'Atalhos de taxas e margem' : 'Atalhos de impressora, canal de venda e margem'}</>}
        >
          <div className="p3-more-presets__body">
            {!simplifiedView && (
            <div className="p3-preset-section">
              <span className="p3-preset-label">
                <Printer size={14} aria-hidden="true" /> Impressora (potência + depreciação/hora)
              </span>
              <div className="p3-preset-chips" role="group" aria-label="Atalhos de impressora">
                {PRINTER_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="p3-preset-chip"
                    aria-pressed={selectedPrinterId === preset.id}
                    title={preset.note}
                    onClick={() => applyPrinterPreset(preset.id)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            )}
            <div className="p3-preset-section">
              <span className="p3-preset-label">
                <Store size={14} aria-hidden="true" /> Canal de venda (taxa de pagamento)
              </span>
              <div className="p3-preset-chips" role="group" aria-label="Canais de venda">
                {CHANNEL_FEE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="p3-preset-chip"
                    aria-pressed={selectedChannelId === preset.id}
                    title={preset.note}
                    onClick={() => applyChannelPreset(preset.id)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="p3-preset-section">
              <span className="p3-preset-label">
                <TrendingUp size={14} aria-hidden="true" /> Margem desejada sobre venda
              </span>
              <div className="p3-preset-chips" role="group" aria-label="Atalhos de margem">
                {MARGIN_PRESETS.map((preset) => (
                  <button
                    key={preset.bps}
                    type="button"
                    className="p3-preset-chip"
                    aria-pressed={costs.margin_bps === preset.bps}
                    onClick={() => change('margin_bps', preset.bps, `Atalho de margem (${preset.bps / 100}%)`)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </SmoothCollapse>
      </div>

      <fieldset className="print-cost-group p3-calc-group">
        <legend><Printer size={16} aria-hidden="true" /> Custo da impressora por hora</legend>
        {simplifiedView && selectedPrinterId && <p className="p3-calc-hint">{PRINTER_PRESETS.find(p => p.id === selectedPrinterId)?.note}</p>}
        <p className="p3-calc-hint">Escolha uma forma de informar o custo. A energia só será cobrada uma vez.</p>
        <div className="p3-segmented-modes print-calculator-modes" role="group" aria-label="Forma de calcular o custo da impressora">
          <button type="button" className="button" aria-pressed={combinedRate} onClick={() => setMachineRateMode(true)}>Já sei o custo por hora</button>
          <button type="button" className="button" aria-pressed={!combinedRate} onClick={() => setMachineRateMode(false)}>Calcular energia e desgaste</button>
        </div>
        <div className="module-grid p3-calc-inputs-grid">
          {combinedRate ? (
            <div className="p3-calc-field-wrap p3-cost-field-colored" style={{borderInlineStartColor:PRINT_COST_COLORS.machine}}>
              <label>Custo completo (R$/h)
                <input type="number" min="0" step="0.01" value={costs.machine_cents_hour / 100}
                  onChange={e => change('machine_cents_hour', Number(e.target.value) * 100, 'Custo completo por hora')} />
              </label>
              <small className="p3-field-live-note">Ex.: R$ 0,77/h já inclui energia e desgaste. Não somaremos energia novamente.</small>
            </div>
          ) : (
            <>
              <div className="p3-calc-field-wrap p3-cost-field-colored" style={{borderInlineStartColor:PRINT_COST_COLORS.machine}}>
                <label>Potência média (W)
                  <input type="number" min="0" step="1" value={costs.watts} onChange={e => change('watts', Number(e.target.value))} />
                </label>
              </div>
              <div className="p3-calc-field-wrap p3-cost-field-colored" style={{borderInlineStartColor:PRINT_COST_COLORS.machine}}>
                <div className="p3-favorite-row"><label>Tarifa de energia (R$/kWh)
                  <input type="number" min="0" step="0.00001" value={costs.energy_cents_kwh / 100} onChange={e => change('energy_cents_kwh', Number(e.target.value) * 100)} />
                </label></div>
                {simplifiedView && <SmoothCollapse className="p3-batch-details" variant="bare" title="Consultar tarifa por cidade"><EnergyTariffPicker city={locationCity} state={locationState} onApply={(rate,source)=>change('energy_cents_kwh',rate,source)}/></SmoothCollapse>}
              </div>
              <div className="p3-calc-field-wrap p3-cost-field-colored" style={{borderInlineStartColor:PRINT_COST_COLORS.machine}}>
                <label>Depreciação e manutenção (R$/h)
                  <input type="number" min="0" step="0.01" value={costs.machine_cents_hour / 100} onChange={e => change('machine_cents_hour', Number(e.target.value) * 100)} />
                </label>
                <small className="p3-field-live-note">Não inclua energia neste valor.</small>
              </div>
            </>
          )}
        </div>
        {!combinedRate && <SmoothCollapse className="p3-batch-details" variant="bare" title={simplifiedView ? 'Calcular reposição e manutenção' : 'Não sei a depreciação por hora'}>
          <div className="module-grid p3-calc-inputs-grid">
            <label>Valor da impressora (R$)<input type="number" min="0" step="0.01" placeholder="3100" value={printerValue} onChange={e => setPrinterValue(e.target.value)} /></label>
            <label>Vida útil estimada (horas)<input type="number" min="1" step="1" placeholder="5000" value={usefulHours} onChange={e => setUsefulHours(e.target.value)} /></label>
            {simplifiedView && <label>Manutenção prevista nesse período (R$)<input type="number" min="0" step="0.01" placeholder="0" value={maintenanceValue} onChange={e => setMaintenanceValue(e.target.value)} /></label>}
          </div>
          {simplifiedView && selectedPrinterId && printerValue && <button type="button" className="button" onClick={()=>{const maintenance=Number(printerValue)*.1;setUsefulHours('3000');setMaintenanceValue(String(maintenance));change('machine_cents_hour',depreciationCentsHour((Number(printerValue)+maintenance)*100,3000),'Cenário cauteloso: 3.000 h + 10% manutenção');}}>Cenário cauteloso (3.000 h + 10%)</button>}
          <p className="p3-calc-hint">{simplifiedView ? '(Valor da máquina + manutenção prevista) ÷ horas de uso estimadas. A energia é calculada separadamente.' : 'Valor da máquina ÷ vida útil. Não inclui manutenção adicional.'}</p>
          <button type="button" className="button" disabled={estimatedDepreciation === null || !Number.isFinite(estimatedDepreciation)}
            onClick={() => change('machine_cents_hour', depreciationCentsHour((Number(printerValue) + Number(maintenanceValue)) * 100, Number(usefulHours)), 'Valor e manutenção ÷ vida útil estimada')}>
            {estimatedDepreciation !== null && Number.isFinite(estimatedDepreciation) ? 'Usar ' + moduleMoney(estimatedDepreciation) + '/h de reserva da máquina' : 'Calcular depreciação'}
          </button>
        </SmoothCollapse>}
        {!simplifiedView && calibrationControls}
        <div className="p3-calc-kpis" aria-live="polite">
          {!combinedRate && <article><span>Energia / hora</span><strong>{moduleMoney(hourly.energyCents)}</strong></article>}
          {!combinedRate && <article><span>Desgaste / hora</span><strong>{moduleMoney(hourly.machineCents)}</strong></article>}
          <article><span>Custo completo / hora</span><strong>{moduleMoney(hourly.totalCents)}</strong></article>
          {known.has('hours') && validUnits && <article><span>Máquina no lote (sem perdas)</span><strong>{moduleMoney(allocatePrintCosts(calibratedCosts, units, basis, cycles, 'batch').hours * hourly.totalCents)}</strong></article>}
        </div>
      </fieldset>

      {!simplifiedView && !detailed && extended && (
        <div className={`p3-basic-extras${showBatch ? " p3-cost-field-colored" : ""}`} style={showBatch ? {borderInlineStartColor:PRINT_COST_COLORS.labor} : undefined}>
          <label>
            <span>
              <ShoppingBag size={14} aria-hidden="true" /> Acessórios ou embalagem {showBatch ? '' : 'por peça'} (argola, ímã, caixa… R$)
            </span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={((costs.packaging_cents ?? 0) / 100).toString()}
              onChange={(e) =>
                change('packaging_cents', Math.round(Number(e.target.value || 0) * 100), 'Acessórios / embalagem')
              }
            />
            {showBatch && <select aria-label="Base de embalagem" value={basis.packaging_cents || 'piece'} onChange={e => {
              setBasis(b => ({ ...b, packaging_cents: e.target.value as NonNullable<PrintCostBasis['packaging_cents']> }));
              setReviewed(false);
              setFinal('');
            }}>
              <option value="piece">Por peça</option><option value="batch">Lote inteiro</option><option value="cycle">Por ciclo</option>
            </select>}
          </label>
        </div>
      )}

      <SmoothCollapse className="p3-sources-disclosure" variant="bare" title="Conferir origem de todos os parâmetros de custo">
        <dl className="print-cost-breakdown">
          {fields.map((f) => (
            <div key={f.key}>
              <dt>{combinedRate && f.key === 'machine_cents_hour' ? 'Custo completo da máquina (R$/h)' : f.label}</dt>
              <dd>{simplifiedView && optionalCostLabels[f.key] && (!detailed || !includedExtras.has(f.key)) ? 'Não incluído neste cálculo' : sources[f.key]}</dd>
            </div>
          ))}
        </dl>
      </SmoothCollapse>

      {simplifiedView && saveDefaultsControl}
      </CalculatorDisclosure>

  );

  const calculatorInputs = (
    <>
      {!showBatch && (
        <div className="p3-calc-pillars" aria-label="Pilares do cálculo por peça">
          <div className={'p3-calc-pillar ' + (known.has('grams') && costs.grams > 0 ? 'is-ok' : 'is-pending')}>
            <span className="p3-calc-pillar__label">
              <Box size={14} aria-hidden="true" /> Peso / {basis.grams === 'batch' ? 'lote' : basis.grams === 'cycle' ? 'ciclo' : 'peça'}
            </span>
            <strong>
              {known.has('grams') ? `${costs.grams.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} g` : 'Falta informar'}
            </strong>
            <small>{sources.grams}</small>
          </div>
          <div className={'p3-calc-pillar ' + (known.has('hours') && costs.hours > 0 ? 'is-ok' : 'is-pending')}>
            <span className="p3-calc-pillar__label">
              <Clock3 size={14} aria-hidden="true" /> Tempo / {basis.hours === 'batch' ? 'lote' : basis.hours === 'cycle' ? 'ciclo' : 'peça'}
            </span>
            <strong>{known.has('hours') ? formatDurationHuman(costs.hours) : 'Falta informar'}</strong>
            <small>{sources.hours}</small>
          </div>
          <div className={'p3-calc-pillar ' + (known.has('cents_per_gram') ? 'is-ok' : 'is-pending')}>
            <span className="p3-calc-pillar__label">
              <Layers3 size={14} aria-hidden="true" /> Filamento
            </span>
            <strong>
              {known.has('cents_per_gram')
                ? `R$ ${(costs.cents_per_gram / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}/g`
                : 'Falta informar'}
            </strong>
            <small>
              {kiloPriceEquivalent ? `${kiloPriceEquivalent}/kg · ${sources.cents_per_gram}` : sources.cents_per_gram}
            </small>
          </div>
        </div>
      )}

      <CalculatorDisclosure enabled={simplifiedView} label="Importar imagem ou projeto 3D" icon={<FileBox size={22} aria-hidden="true" />}>
      {unifiedImport && <UnifiedPrintFile key={`picker-${importResetKey}`} onReady={file => {
        setProfileAppearance(undefined);
        setImported(undefined);
        applyImport(null,null,file.file.name);
        setInputError('');
        onStlEstimate?.(undefined);
        onProjectFile?.(undefined);
        setCalculatorFile(file);
      }} />}
      {showStlEstimator && (!unifiedImport || calculatorFile?.kind === 'model') && (
        <StlEstimatorPanel
          key={stlResetKey}
          incomingFile={calculatorFile?.kind === 'model' ? calculatorFile.file : undefined}
          hidePicker={unifiedImport}
          onAppearance={(appearance, file) => {
            setProfileAppearance(appearance);
            if (!unifiedImport) setAppearanceFile(file);
          }}
          preferredMaterial={selectedFilamentPresetId}
          units={units}
          onUnitsChange={batchQuantity === undefined ? changeUnits : undefined}
          onProjectFile={onProjectFile}
          onApplyEstimate={(payload) => {
            const label =
              payload.method === 'slicer'
                ? `${payload.filename} · STL fatiado no navegador`
                : `${payload.filename} · geometria 3D STL (${payload.dimensionsLabel})`;
            setImported(undefined);
            if(powerMaterialFor(payload.materialLabel)!=='unknown')applyPowerMaterial(powerMaterialFor(payload.materialLabel));
            setBasis(b => ({ ...b, grams: 'piece', hours: 'piece' }));
            setCosts((c) => ({ ...c, grams: payload.grams, hours: payload.hours }));
            setKnown((k) => {
              const next = new Set(k);
              next.add('grams');
              next.add('hours');
              return next;
            });
            setSources((s) => ({
              ...s,
              grams: label,
              hours: label,
            }));
            setReviewed(false);
            setFinal('');
            setInputError('');
            setResetNotice('');
            onStlEstimate?.(payload);
          }}
          onClearEstimate={() => {
            setImported(undefined);
            setCosts((c) => ({ ...c, grams: 0, hours: 0 }));
            setKnown((k) => {
              const next = new Set(k);
              next.delete('grams');
              next.delete('hours');
              return next;
            });
            setSources((s) => ({ ...s, grams: 'Não informado', hours: 'Não informado' }));
            setReviewed(false);
            setFinal('');
            onStlEstimate?.(undefined);
          }}
        />
      )}
      {profileFile && (
        <PrintProfileTotals key={`${profileFile.name}-${profileFile.lastModified}`}
          filaments={profileAppearance?.filaments ?? []}
          units={units}
          fixedUnits={batchQuantity !== undefined}
          changeUnits={changeUnits}
          defaultCentsPerGram={known.has('cents_per_gram') ? costs.cents_per_gram : undefined}
          onApply={({ grams, hours, centsPerGram }) => {
            const label = `${profileFile.name} · totais informados do perfil`;
            const types = new Set(profileAppearance?.filaments.map(filament => powerMaterialFor(filament.type)));
            if (types.size === 1) {
              const [material] = types;
              if (material !== 'unknown') applyPowerMaterial(material);
            }
            if (centsPerGram !== undefined) {
              setSelectedStockItemId('');
              setSelectedFilamentPresetId('');
              change('cents_per_gram', centsPerGram, 'Custo médio ponderado das cores da mesa');
            }
            setImported({ grams, hours, label });
            applyImport(grams, hours, label);
            onStlEstimate?.(undefined);
            onProjectFile?.(profileFile);
            setInputError('');
          }}
        />
      )}

      {allowImport && (!unifiedImport || calculatorFile?.kind === 'sliced') && (
        <SmoothCollapse
          className="print-cost-group p3-calc-accordion"
          variant="bare"
          open={unifiedImport || undefined}
          title={
            <div className="p3-calc-accordion__header-row">
              <span className="p3-calc-accordion__title">
                <Layers3 size={16} aria-hidden="true" />
                <span>{unifiedImport ? 'Mesa fatiada · tempo e material' : '1. Preencher pelo arquivo do projeto'}</span>
              </span>
              <small>
                {imported
                  ? `Importado · rateado por ${units} un.`
                  : 'Opcional · leia .3mf fatiado ou .gcode do Bambu Studio'}
              </small>
            </div>
          }
        >
          <div className="p3-calc-accordion__body">
            <div className="p3-import-plate-row">
              <label>
                Peças produzidas na mesa
                <input
                  type="number"
                  min="1"
                  max="100000"
                  value={units}
                  readOnly={batchQuantity !== undefined}
                  onChange={(e) => changeUnits(Number(e.target.value))}
                />
                <small>Se a mesa imprime várias unidades iguais de uma vez, dividimos peso e tempo por peça.</small>
              </label>
              <a
                className="secondary-button"
                href="https://makerworld.com/en"
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={15} aria-hidden="true" />
                Abrir MakerWorld
              </a>
            </div>
            <PrintImportPanel
              key={importResetKey}
              prepared={calculatorFile?.kind === 'sliced' ? calculatorFile : undefined}
              onApply={(_, source, plateName, file) => {
                if (!Number.isInteger(units) || units < 1 || units > 100000) {
                  setInputError('Informe quantas peças essa mesa produz.');
                  return;
                }
                const next = {
                  grams: source.estimated_grams ?? null,
                  hours: source.estimated_hours ?? null,
                  label: `${source.filename} · mesa ${source.plate}`,
                };
                setImported(next);
                const materialFamilies=[...new Set(source.filaments.map(f=>powerMaterialFor(f.type)))];
                if(materialFamilies.length===1&&materialFamilies[0]!=='unknown')applyPowerMaterial(materialFamilies[0]);
                applyImport(next.grams, next.hours, next.label);
                setInputError('');
                onImportedSource?.({ filename: source.filename, plateName, source });
                onProjectFile?.(file);
              }}
            />
          </div>
        </SmoothCollapse>
      )}
      </CalculatorDisclosure>

      {!simplifiedView && (
        <div className="p3-calc-mode-bar">
          <div role="group" aria-label="Modo da calculadora" className="print-calculator-modes p3-segmented-modes">
            <button type="button" className="button" aria-pressed={!detailed} onClick={() => setDetailed(false)}>
              Cálculo básico
            </button>
            <button type="button" className="button" aria-pressed={detailed} onClick={() => setDetailed(true)}>
              <SlidersHorizontal size={15} aria-hidden="true" /> Detalhar custos
            </button>
          </div>
          <small className="p3-calc-mode-caption">
            {detailed
              ? 'Todos os custos operacionais visíveis (energia, máquina, mão de obra, perdas e taxas).'
              : 'Preencha peso, tempo, filamento, margem e confira o custo por hora da máquina abaixo.'}
          </small>
        </div>
      )}

      {(simplifiedView ? [baseGroup] :
        detailed ? groups : [{ title: 'Dados da peça e margem', keys: ['grams', 'cents_per_gram', 'hours', 'margin_bps'] }]).map(
        (group) => {
          const visible = fields.filter(
            (f) =>
              group.keys.includes(f.key) && (!simplifiedView || ['grams','hours'].includes(f.key)) &&
              (extended || !extraFields.has(f.key)) &&
              (detailed || ['grams', 'cents_per_gram', 'hours', 'margin_bps'].includes(f.key)),
          );
          return visible.length ? (
            <fieldset className="print-cost-group p3-calc-group" key={group.title}>
              <legend>
                {showBatch && (group === groups[0] || !detailed ? <Layers3 size={16} aria-hidden="true" /> : <Coins size={16} aria-hidden="true" />)}
                {group.title}
              </legend>
              {showBatch && (simplifiedView ? group === baseGroup : !detailed || group === groups[0]) && (
                <div className="p3-production-quantity">
                  <div>
                    <label>
                      <span className={simplifiedView ? 'p3-input-caption' : undefined}>
                        {simplifiedView && <span className="p3-input-figure"><Box size={20} aria-hidden="true" /></span>}
                        Quantidade de peças do lote
                      </span>
                      <input type="number" min="1" max="100000" step="1" value={units || ''}
                        readOnly={batchQuantity !== undefined}
                        aria-describedby={batchQuantity === undefined ? undefined : `${hintId}-quantity`}
                        onChange={e => changeUnits(Number(e.target.value))} />
                    </label>
                    {batchQuantity !== undefined && <small id={`${hintId}-quantity`}>Quantidade definida no orçamento ou na produção.</small>}
                  </div>
                  {hasCycle && (
                    <div>
                      <label>
                        Quantidade de ciclos de impressão
                        <input type="number" min="1" max={units} step="1" value={cycleCount || ''}
                          aria-describedby={`${hintId}-cycles`}
                          onChange={e => {
                            setCycleCount(Number(e.target.value));
                            setReviewed(false);
                            setFinal('');
                          }} />
                      </label>
                      <small id={`${hintId}-cycles`}>Quantas vezes a placa será impressa.</small>
                    </div>
                  )}
                </div>
              )}
              <div className="module-grid p3-calc-inputs-grid">
                {visible.map(({ key, label, factor = 1 }) => {
                  const Icon = inputIcons[key];
                  const extraLabel = simplifiedView ? optionalCostLabels[key] : undefined;
                  return (
                    <div
                      className={`p3-calc-field-wrap${showBatch ? ' p3-cost-field-colored' : ''}`}
                      key={key}
                      style={showBatch ? { borderInlineStartColor: costFieldCategory[key] === 'profit' && (visualInsights?.profit.profitCents ?? 0) < 0
                        ? PRINT_COST_COLORS.loss : PRINT_COST_COLORS[costFieldCategory[key]] } : undefined}
                      data-cost-category={showBatch ? costFieldCategory[key] : undefined}
                    >
                      {extraLabel && (
                        <label className="p3-extra-cost-switch">
                          <input type="checkbox" checked={includedExtras.has(key)} onChange={e => toggleExtra(key, e.target.checked)} />
                          <span>Incluir {extraLabel.toLocaleLowerCase('pt-BR')}</span>
                        </label>
                      )}
                      {(!extraLabel || includedExtras.has(key)) && <>
                      <label>
                        {simplifiedView && Icon ? (
                          <span className="p3-input-caption">
                            <span className="p3-input-figure"><Icon size={20} aria-hidden="true" /></span>
                            {label}
                          </span>
                        ) : showBatch ? label.replace(' por unidade', '') : label}
                        <input
                          type="number"
                          min="0"
                          step={key === 'cents_per_gram' ? '0.001' : '0.01'}
                          placeholder={
                            key === 'grams'
                              ? 'Ex.: 45'
                              : key === 'hours'
                                ? 'Ex.: 1.5'
                                : key === 'cents_per_gram'
                                  ? 'Ex.: 0.11'
                                  : undefined
                          }
                          value={
                            ['grams', 'hours', 'cents_per_gram'].includes(key) && !known.has(key)
                              ? ''
                              : (costs[key] ?? 0) / factor
                          }
                          onChange={(e) => {
                            if (key === 'cents_per_gram') {
                              setSelectedStockItemId('');
                              if (!simplifiedView) setSelectedFilamentPresetId('');
                            }
                            change(key, Number(e.target.value) * factor);
                            if (e.target.value === '') {
                              setKnown((k) => {
                                const n = new Set(k);
                                n.delete(key);
                                return n;
                              });
                            }
                          }}
                        />
                      </label>

                      {showBatch && printQuantityFields.includes(key as PrintQuantityField) && (
                        <label>
                          {!simplifiedView && 'Base do valor'}
                          <select aria-label={`Base de ${label}`} value={basis[key as PrintQuantityField] || 'piece'} onChange={e => {
                            setBasis(b => ({ ...b, [key]: e.target.value as NonNullable<PrintCostBasis[PrintQuantityField]> }));
                            if (key === 'grams' || key === 'hours') setImported(undefined);
                            setReviewed(false);
                            setFinal('');
                          }}>
                            <option value="piece">Por peça</option>
                            <option value="batch">Lote inteiro</option>
                            <option value="cycle">Por ciclo de impressão</option>
                          </select>
                        </label>
                      )}

                      {key === 'hours' && (
                        <CalculatorDisclosure enabled={simplifiedView} label="Horas e minutos" icon={<Clock3 size={15} aria-hidden="true" />}>
                          <div className="p3-duration-helper" aria-label="Conversor rápido de horas e minutos">
                            {!simplifiedView && <span>Ou em h + min:</span>}
                            <div className="p3-duration-inputs">
                              <label>
                                <input
                                  type="number"
                                  min="0"
                                  max="999"
                                  step="1"
                                  aria-label="Horas inteiras de impressão"
                                  placeholder="0"
                                  value={known.has('hours') ? durationParts.wholeHours : ''}
                                  onChange={(e) => {
                                    const h = e.target.value === '' ? 0 : Number(e.target.value);
                                    change('hours', combineHoursAndMinutes(h, durationParts.minutes), 'Informado em h + min');
                                  }}
                                />
                                <small>h</small>
                              </label>
                              <label>
                                <input
                                  type="number"
                                  min="0"
                                  max="59"
                                  step="1"
                                  aria-label="Minutos adicionais de impressão"
                                  placeholder="0"
                                  value={known.has('hours') ? durationParts.minutes : ''}
                                  onChange={(e) => {
                                    const m = e.target.value === '' ? 0 : Number(e.target.value);
                                    change('hours', combineHoursAndMinutes(durationParts.wholeHours, m), 'Informado em h + min');
                                  }}
                                />
                                <small>min</small>
                              </label>
                            </div>
                          </div>
                        </CalculatorDisclosure>
                      )}

                      {key === 'cents_per_gram' && kiloPriceEquivalent && (
                        <small className="p3-field-live-note">{kiloPriceEquivalent}/kg</small>
                      )}

                      {simplifiedView && key === 'grams' && validUnits && known.has('grams') && known.has('cents_per_gram') && (
                        <small className="p3-field-live-note">{moduleMoney(unitCosts.grams * unitCosts.cents_per_gram)} de filamento por peça</small>
                      )}

                      {!simplifiedView && key === 'grams' && known.has('grams') && known.has('cents_per_gram') && (
                        <small className="p3-field-live-note">
                          {showBatch ? 'Custo de material na base informada:' : 'Custo de material nesta peça:'} {moduleMoney(Math.round(costs.grams * costs.cents_per_gram))}
                        </small>
                      )}

                      {simplifiedView && key === 'packaging_cents' && validUnits && (
                        <small className="p3-field-live-note">
                          {moduleMoney(unitCosts.packaging_cents ?? 0)} por peça
                          {basis.packaging_cents === 'batch' && ' · Informe o total das embalagens do lote.'}
                        </small>
                      )}

                      {!simplifiedView && key === 'margin_bps' && (
                        <div className="p3-inline-margin-chips" role="group" aria-label="Sugestões rápidas de margem">
                          {MARGIN_PRESETS.map((preset) => (
                            <button
                              key={preset.bps}
                              type="button"
                              className="p3-mini-chip"
                              aria-pressed={costs.margin_bps === preset.bps}
                              onClick={() => change('margin_bps', preset.bps, `Margem ${preset.bps / 100}%`)}
                            >
                              {preset.bps / 100}%
                            </button>
                          ))}
                        </div>
                      )}
                      </>}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          ) : null;
        },
      )}

      {simplifiedView && missing.length > 0 && (
        <p role="status" className="p3-calc-hint">Dados insuficientes: {missing.join(', ')}.</p>
      )}
      {!simplifiedView && advancedSettings}
      {inputError && (
        <p role="alert" className="p3-error">
          {inputError}
        </p>
      )}

      {!simplifiedView && missing.length > 0 && (
        <p role="status" className="print-alert p3-calc-missing-banner">
          Dados insuficientes: {missing.join(', ')}. Abra um modelo .STL acima, importe um arquivo fatiado ou digite nos campos abaixo.
        </p>
      )}

      {result.error && (
        <p role="alert" className="p3-error">
          {result.error}
        </p>
      )}

      {priceInputs}

    </>
  );

  return (
    <section className={`module-card p3-calc-surface${showBatch ? ' p3-calc-dashboard' : ''}${simplifiedView ? ' p3-calc-simple' : ''}`}>
      <header className="p3-calc-header">
        <div>
          <div className="p3-calc-title-row">
            <h2>Calculadora de impressão 3D</h2>
            <InfoHint label="Sobre Calculadora de impressão 3D">
              Informe a base de cada custo: peça, lote ou ciclo. Margem sobre o preço de venda. A urgência depende de aceite da loja.
            </InfoHint>
          </div>
          {!simplifiedView && <p>
            Valide o modelo 3D em <code>.STL</code> (ou importe <code>.3mf</code> / digite medidas) e veja custo, margem
            e lucro por peça em tempo real.
          </p>}
        </div>
        {!simplifiedView && <button
          type="button"
          className="secondary-button p3-calc-reset-btn"
          onClick={handleResetCalculator}
        >
          <RotateCcw size={15} aria-hidden="true" /> Limpar e começar do zero
        </button>}
      </header>

      {resetNotice && (
        <p role="status" className="p3-success p3-reset-toast">
          {resetNotice}
        </p>
      )}

      {showBatch && !simplifiedView && (
        <section className="p3-dashboard-summary" aria-label="Resumo visual do preço">
          <article>
            <span><Coins size={16} aria-hidden="true" /> Custo por peça</span>
            <strong key={estimate?.profit.baseCents}>{estimate ? moduleMoney(estimate.profit.baseCents) : '—'}</strong>
            <small>Inclui a reserva de perdas</small>
          </article>
          <article className={estimate ? (hasLoss ? 'is-loss' : 'is-profit') : undefined}>
            <span><ProfitIcon size={16} aria-hidden="true" /> {hasLoss ? 'Prejuízo' : 'Lucro líquido'} por peça</span>
            <strong key={estimate?.profit.profitCents}>{estimate ? moduleMoney(estimate.profit.profitCents) : '—'}</strong>
            <small>{marginOfSale}</small>
          </article>
          <article className="p3-dashboard-revenue">
            <span><ShoppingBag size={16} aria-hidden="true" /> Venda total do lote</span>
            <strong key={estimate?.selectedBatch.revenueTotalCents}>{estimate ? moduleMoney(estimate.selectedBatch.revenueTotalCents) : '—'}</strong>
            <small>{estimate ? `${units.toLocaleString('pt-BR')} × ${moduleMoney(estimate.sale)}` : 'Quantidade × preço por peça'}</small>
          </article>
          <article>
            <span><Clock3 size={16} aria-hidden="true" /> Retorno por hora</span>
            <strong key={estimate?.batch.profitPerHourCents}>{estimate?.batch.profitPerHourCents != null ? `${moduleMoney(estimate.batch.profitPerHourCents)}/h` : '—'}</strong>
            <small>{estimate ? `${formatDurationHuman(estimate.selectedBatch.hoursTotal)} de impressão no lote` : 'Lucro líquido ÷ tempo de impressão'}</small>
          </article>
        </section>
      )}

      {simplifiedView && <PrintLiveSummary>
        <div><span><Tag size={14} aria-hidden="true"/> Venda / peça</span><strong>{estimate?moduleMoney(estimate.sale):'—'}</strong>{estimate&&<small>Venda do lote {moduleMoney(estimate.selectedBatch.revenueTotalCents)}</small>}</div>
        <div><dl><dt><Coins size={14} aria-hidden="true"/> Custo por peça</dt><dd>{estimate?moduleMoney(estimate.profit.baseCents):'—'}</dd></dl></div>
        <div className={hasLoss?'is-loss':'is-profit'}><dl><dt><ProfitIcon size={14} aria-hidden="true"/> {hasLoss?'Prejuízo':'Lucro estimado'}</dt><dd>{estimate?moduleMoney(estimate.profit.profitCents):'—'}</dd></dl>{estimate && <small>{marginOfSale}</small>}</div>
      </PrintLiveSummary>}
      <div className="p3-dashboard-layout">
        <div className="p3-dashboard-inputs">{calculatorInputs}</div>
        <div className="p3-dashboard-results">
          {simplifiedView && compactSettings}
          {productionComparison && <PrintBatchComparison
            scenarios={batchScenarios}
            onChange={productionComparison.onChange ?? setLocalScenarios}
            capture={captureScenario}
            canCapture={Boolean(currentIsTable && visualInsights)}
            canEnterTotals={known.has('cents_per_gram') && supportedPower}
            defaultPrice={productionComparison.catalogPrice ?? (validChosen ? chosenCents ?? null : null)}
            fixedPrice={productionComparison.catalogPrice !== undefined}
            availableStock={productionComparison.availableStock}
            onUse={batchQuantity === undefined ? useBatchScenario : undefined}
            onSave={productionComparison.onSave}
            saveBusy={productionComparison.saveBusy}
          />}
          {simplifiedView && activeInspector==='advanced' && <section ref={inspectorRef} className="p3-inspector-card" aria-label="Ferramentas avançadas"><SmoothCollapse variant="bare" defaultOpen title="Ferramentas avançadas">{advancedSettings}</SmoothCollapse></section>}
          {simplifiedView && hasLoss && <p className="print-loss-warning" role="status">Preço abaixo dos custos e taxas.</p>}
          {showBatch && !simplifiedView && !visualInsights && (
            <section className="p3-cost-composition" aria-label="Composição do preço por peça">
              <header>
                <h4>Composição do preço por peça</h4>
                <p>Quando o cálculo estiver pronto, veja quanto vai para cada custo e quanto sobra de lucro.</p>
              </header>
            </section>
          )}
          {result.price && validFinal && visualInsights && (
            <CalculatorDisclosure enabled={simplifiedView} label="Ver detalhes do cálculo" icon={<Layers3 size={22} aria-hidden="true" />}>
              {!showBatch && (
                <div className="p3-calc-kpis" aria-label="Resumo visual do preço">
                <article>
                  <span>Custo médio / un.</span>
                  <strong>{moduleMoney(visualInsights.profit.baseCents)}</strong>
                </article>
                <article>
                  <span>Venda / un.</span>
                  <strong>{moduleMoney(visualInsights.sale)}</strong>
                </article>
                <article className={visualInsights.profit.profitCents < 0 ? 'is-loss' : 'is-profit'}>
                  <span>Lucro / un.</span>
                  <strong>{moduleMoney(visualInsights.profit.profitCents)}</strong>
                  <small>{marginOfSale}{visualInsights.profit.markupBps !== null
                    ? ` · ${formatPercent(visualInsights.profit.markupBps / 100)} sobre o custo` : ''}</small>
                </article>
                <article>
                  <span>Retorno / hora</span>
                  <strong>
                    {visualInsights.batch.profitPerHourCents !== null
                      ? `${moduleMoney(visualInsights.batch.profitPerHourCents)}/h`
                      : '—'}
                  </strong>
                </article>
              </div>
              )}

              {estimate && (
                <section className="p3-cost-composition" aria-label="Composição do preço por peça">
                  <header>
                    <h4>Composição do preço por peça</h4>
                    <p>{hasLoss ? 'O gráfico mostra a distribuição dos custos e taxas.' : 'Veja onde entra cada parte do preço de venda.'}</p>
                  </header>
                  <div className="p3-composition-layout">
                    <div className="p3-composition-ring" aria-hidden="true"
                      style={{ backgroundImage: chartTotal ? `conic-gradient(${stops.join(', ')})` : undefined }}>
                      <div>
                        <small>{hasLoss ? 'Custos + taxas' : 'Venda / peça'}</small>
                        <strong>{moduleMoney(hasLoss ? estimate.profit.baseCents + estimate.profit.feesCents : estimate.sale)}</strong>
                      </div>
                    </div>
                    <div className="p3-cost-composition-cards">
                      {estimate.slices.map(slice => {
                        const Icon = slice.id === 'profit' ? ProfitIcon : costIcons[slice.id];
                        return (
                          <article className={`p3-cost-component${slice.id === 'profit' && hasLoss ? ' is-loss' : ''}`}
                            key={slice.id} data-cost-category={slice.id} style={{ borderInlineStartColor: slice.color }}>
                            <Icon size={17} aria-hidden="true" />
                            <h5>{slice.label}</h5>
                            <strong>{moduleMoney(slice.cents)}</strong>
                          </article>
                        );
                      })}
                    </div>
                  </div>
                </section>
              )}

              {showBatch && validUnits && visualInsights.selectedBatch && (
                <section className="p3-dashboard-batch" aria-label="Total do lote">
                  <h4><Box size={16} aria-hidden="true" /> Total do lote · {units.toLocaleString('pt-BR')} peça(s)</h4>
                  <div className="p3-calc-kpis">
                    <article><span>Custo total</span><strong>{moduleMoney(visualInsights.selectedBatch.costTotalCents)}</strong></article>
                    <article><span>Venda total</span><strong>{moduleMoney(visualInsights.selectedBatch.revenueTotalCents)}</strong></article>
                    <article className={`${visualInsights.selectedBatch.profitTotalCents < 0 ? 'is-loss' : 'is-profit'} p3-kpi-profit-border`}
                      style={{borderInlineStartColor:visualInsights.selectedBatch.profitTotalCents < 0 ? PRINT_COST_COLORS.loss : PRINT_COST_COLORS.profit}}><span>{visualInsights.selectedBatch.profitTotalCents < 0 ? 'Prejuízo total' : 'Lucro total'}</span><strong>{moduleMoney(visualInsights.selectedBatch.profitTotalCents)}</strong></article>
                    <article><span>Filamento e tempo totais</span><strong>{visualInsights.selectedBatch.gramsTotal.toLocaleString('pt-BR')} g · {formatDurationHuman(visualInsights.selectedBatch.hoursTotal)}</strong></article>
                  </div>
                  <p>Taxas do lote: {moduleMoney(visualInsights.selectedBatch.feesTotalCents)} · Margem do lote: {visualInsights.selectedBatch.revenueTotalCents > 0
                    ? (visualInsights.selectedBatch.profitTotalCents / visualInsights.selectedBatch.revenueTotalCents * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%' : '—'}</p>
                  {simplifiedView && visualInsights.batch.profitPerHourCents !== null && (
                    <p>Retorno por hora de impressão <strong>{moduleMoney(visualInsights.batch.profitPerHourCents)}/h</strong></p>
                  )}
                  <small>O lote é calculado uma vez. Os valores por peça são médias do lote, exibidas em centavos; multiplicá-las pode gerar pequena diferença de arredondamento.</small>
                </section>
              )}

              {!showBatch && (
                <div className="p3-composition-bar" aria-label="Distribuição visual do preço">
                <div className="p3-composition-track">
                  {visualInsights.slices
                    .filter((slice) => slice.percent > 0)
                    .map((slice) => (
                      <span
                        key={slice.id}
                        style={{ width: `${slice.percent}%`, backgroundColor: slice.color }}
                        title={`${slice.label}: ${moduleMoney(slice.cents)} (${slice.percent}%)`}
                      />
                    ))}
                </div>
                <ul className="p3-composition-legend">
                  {visualInsights.slices.map((slice) => (
                    <li key={slice.id}>
                      <span className="p3-color-dot" style={{ backgroundColor: slice.color }} aria-hidden="true" />
                      <span>{slice.label}</span>
                      <strong>{moduleMoney(slice.cents)}</strong>
                    </li>
                  ))}
                </ul>
              </div>

              )}

              {!simplifiedView && visualInsights.profit.profitCents < 0 && (
                <p className="print-loss-warning" role="status">
                  Este preço fica abaixo dos custos informados. Ajuste o valor final ou revise os custos antes de vender.
                </p>
              )}

              <p className="p3-profit-caption" aria-label="Resultado estimado">
                Taxas e impostos estimados: {moduleMoney(visualInsights.profit.feesCents)} · Sobram por peça:{' '}
                <strong>{moduleMoney(visualInsights.profit.profitCents)}</strong>
                {visualInsights.profit.marginBps !== null &&
                  ` (${(visualInsights.profit.marginBps / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% da venda)`}
                .
              </p>

              {activePartners.length > 0 && partnership && (
                <p className="p3-partner-split" aria-label="Divisão do lucro por peça">
                  Divisão societária:{' '}
                  {(() => {
                    const split = splitUnitProfit(
                      visualInsights.profit.profitCents,
                      activePartners,
                      partnership.settings.company_reserve_bps,
                    );
                    return [
                      `Reserva empresa ${moduleMoney(split.reserveCents)}`,
                      ...split.partners.map((p) => `${p.name} ${moduleMoney(p.cents)}`),
                    ].join(' · ');
                  })()}
                </p>
              )}

              {showBatch && !hasSharedCosts && (
                <section className="p3-dashboard-scale" aria-label="Comparar tamanhos de lote">
                  <h4><Layers3 size={16} aria-hidden="true" /> Comparar tamanhos de lote</h4>
                  <p>Compara quantidades mantendo o preço e os custos por peça.</p>
                  <div className="p3-batch-table-wrap">
                    <table className="p3-batch-table">
                      <thead>
                        <tr>
                          <th scope="col">Peças</th>
                          <th scope="col">Custo / peça</th>
                          <th scope="col">Lucro do lote</th>
                          <th scope="col">Margem</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visualInsights.batch.rows.map(row => (
                          <tr key={row.quantity} aria-current={row.quantity === units ? 'true' : undefined}>
                            <th scope="row">{row.quantity.toLocaleString('pt-BR')}{row.quantity === units && <small>Lote atual</small>}</th>
                            <td>{moduleMoney(row.costTotalCents / row.quantity)}</td>
                            <td className={row.profitTotalCents < 0 ? 'is-loss-text' : 'is-profit-text'}>{moduleMoney(row.profitTotalCents)}</td>
                            <td>{row.revenueTotalCents > 0 ? formatPercent(row.profitTotalCents / row.revenueTotalCents * 100) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              <SmoothCollapse className="p3-batch-details" variant="bare" title={`Composição detalhada, ${hasSharedCosts ? 'lote informado' : 'simulação de lote'} e ponto de equilíbrio`}>
                <dl className="print-cost-breakdown">
                  {([
                    ['Filamento', result.price.filamentCents, 'filament'],
                    [combinedRate ? 'Energia (já incluída)' : 'Energia elétrica', result.price.energyCents, 'machine'],
                    [combinedRate ? 'Máquina: custo completo' : 'Máquina: depreciação e manutenção', result.price.machineCents, 'machine'],
                    ['Margem de perdas / falhas', result.price.lossCents, 'machine'],
                    ['Mão de obra', unitCosts.labor_cents, 'labor'],
                    ['Acabamento', unitCosts.finishing_cents, 'labor'],
                    ['Embalagem / acessórios', result.price.packagingCents, 'labor'],
                    ['Outros custos', result.price.otherCents, 'labor'],
                    ['Taxa fixa alocada', result.price.fixedFeeCents, 'labor'],
                  ] as const).map(([label, value, category]) => (
                    <div key={label} className={showBatch ? 'p3-cost-detail-colored' : undefined} style={showBatch ? {borderInlineStartColor:PRINT_COST_COLORS[category]} : undefined}>
                      <dt>{label}</dt>
                      <dd>{moduleMoney(Number(value))}</dd>
                    </div>
                  ))}
                </dl>
                <div className="p3-batch-table-wrap">
                  <table className="p3-batch-table">
                    <thead>
                      <tr>
                        <th>Qtd.</th>
                        <th>Filamento</th>
                        <th>Tempo</th>
                        <th>Custo</th>
                        <th>Receita</th>
                        <th>Lucro est.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visualInsights.batch.rows.map((row) => (
                        <tr key={row.quantity} aria-current={row.quantity === units ? 'true' : undefined}>
                          <td>{row.quantity}×</td>
                          <td>{row.gramsTotal.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} g</td>
                          <td>{formatDurationHuman(row.hoursTotal)}</td>
                          <td>{moduleMoney(row.costTotalCents)}</td>
                           <td>{moduleMoney(row.revenueTotalCents)}</td>
                          <td className={row.profitTotalCents < 0 ? 'is-loss-text' : 'is-profit-text'}>
                            {moduleMoney(row.profitTotalCents)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="p3-breakeven-box">
                  <label>
                    Investimento ou custo fixo mensal (R$)
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={breakEvenReais}
                      onChange={(e) => setBreakEvenReais(e.target.value)}
                    />
                  </label>
                  <p>
                    {breakEvenUnits !== null
                      ? `Com o lucro atual por unidade, ${breakEvenUnits} peça(s) pagam esse valor.`
                      : 'Defina um lucro unitário positivo para calcular quantas peças cobrem o investimento.'}
                  </p>
                </div>
              </SmoothCollapse>
            </CalculatorDisclosure>
          )}

          {simplifiedView && confirmation}
        </div>
      </div>

      {!simplifiedView && (
        <div className="p3-dashboard-actions">
          {saveDefaultsControl}
          {confirmation}
        </div>
      )}
    </section>
  );
}
