import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateRawSync } from 'node:zlib';

// Resolve TypeScript extensionless imports and fall back to node:zlib if `three` is not installed offline.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'three/examples/jsm/libs/fflate.module.js') {
      try {
        return nextResolve(specifier, context);
      } catch {
        return {
          shortCircuit: true,
          url: 'data:text/javascript,import{inflateRawSync}from"node:zlib";export const inflateSync=(u)=>new Uint8Array(inflateRawSync(u));export const unzlibSync=inflateSync;',
        };
      }
    }
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z0-9]+$/i.test(specifier) &&
      context.parentURL?.startsWith('file:')
    ) {
      const base = path.dirname(fileURLToPath(context.parentURL));
      for (const ext of ['.ts', '.tsx', '.js', '.mjs']) {
        const candidate = path.resolve(base, specifier + ext);
        if (existsSync(candidate)) {
          return { shortCircuit: true, url: pathToFileURL(candidate).href };
        }
      }
    }
    return nextResolve(specifier, context);
  },
});

const { parse3mfModelMetadata, inspect3mfProject } = await import('../src/modules/printImport.ts');
const { assessModelLicense, buildAttributionText, evaluateExternalCompliance } = await import(
  '../src/printing/licenseCompliance.ts'
);
const {
  costCompositionSlices,
  calculateBatchMetrics,
  calculateBreakEvenUnits,
  draftProductDescription,
  resolveFulfillmentMode,
  fulfillmentFieldsForMode,
  extractSuggestedColorNames,
  splitHoursAndMinutes,
  combineHoursAndMinutes,
  formatDurationHuman,
} = await import('../src/printing/printPresets.ts');
const { computeStlMeshMetrics, estimatePrintFromStlMetrics } = await import('../src/printing/stlInspection.ts');

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const chunks = [];
  const cds = [];
  let offset = 0;
  for (const { name, data, compress = false } of entries) {
    const raw = typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data);
    const body = compress ? deflateRawSync(raw) : raw;
    const method = compress ? 8 : 0;
    const crc = crc32(raw);
    const nameBuf = Buffer.from(name, 'utf8');

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(body.length, 18);
    lfh.writeUInt32LE(raw.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    chunks.push(lfh, nameBuf, body);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(body.length, 20);
    cdh.writeUInt32LE(raw.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt32LE(offset, 42);
    cds.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + body.length;
  }
  const cdBuf = Buffer.concat(cds);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, cdBuf, eocd]);
}

function makeFakeFile(name, bytes) {
  return {
    name,
    size: bytes.length,
    async arrayBuffer() {
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    },
  };
}

const VALID_PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

const SAMPLE_MODEL_XML = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <metadata name="Title">Suporte Articulado</metadata>
  <metadata name="Designer">MakerStudioBR</metadata>
  <metadata name="License">CC BY 4.0</metadata>
  <metadata name="Origin">MakerWorld</metadata>
  <metadata name="DesignModelId">482910</metadata>
  <metadata name="ProfileTitle">Perfil 0.2mm PLA</metadata>
  <metadata name="Application">BambuStudio-01.10.01</metadata>
</model>`;

const SAMPLE_SLICE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <plate>
    <metadata key="index" value="1"/>
    <metadata key="prediction" value="5400"/>
    <metadata key="weight" value="42.5"/>
    <metadata key="printer_model_id" value="Bambu Lab A1"/>
    <filament id="1" type="PLA" color="#4e51ad" used_g="42.5"/>
  </plate>
</config>`;

test('parse3mfModelMetadata extracts MakerWorld fields and rejects XML entities', () => {
  const meta = parse3mfModelMetadata(SAMPLE_MODEL_XML);
  assert.equal(meta.title, 'Suporte Articulado');
  assert.equal(meta.designer, 'MakerStudioBR');
  assert.equal(meta.license, 'CC BY 4.0');
  assert.equal(meta.makerWorldUrl, 'https://makerworld.com/models/482910');
  assert.throws(() => parse3mfModelMetadata('<!DOCTYPE x><model/>'), /Metadados XML inválidos/);
});

test('inspect3mfProject handles sliced 3MF with PNG preview, unsliced 3MF, and invalid PNG signature', async () => {
  const slicedZip = buildZip([
    { name: '3D/3dmodel.model', data: SAMPLE_MODEL_XML, compress: true },
    { name: 'Metadata/slice_info.config', data: SAMPLE_SLICE_XML, compress: true },
    { name: 'Metadata/plate_1.png', data: VALID_PNG, compress: false },
  ]);
  const sliced = await inspect3mfProject(makeFakeFile('suporte.3mf', slicedZip));
  assert.equal(sliced.sliced, true);
  assert.equal(sliced.plates.length, 1);
  assert.equal(sliced.plates[0].hours, 1.5);
  assert.equal(sliced.plates[0].grams, 42.5);
  assert.equal(sliced.metadata?.makerWorldUrl, 'https://makerworld.com/models/482910');
  assert.equal(sliced.previewPlateId, '1');
  assert.deepEqual(sliced.previewPng, VALID_PNG);

  const unslicedZip = buildZip([
    { name: '3D/3dmodel.model', data: SAMPLE_MODEL_XML, compress: false },
    { name: 'Metadata/plate_1.png', data: Buffer.from('NOT_A_PNG_BYTES'), compress: false },
  ]);
  const unsliced = await inspect3mfProject(makeFakeFile('bruto.3mf', unslicedZip));
  assert.equal(unsliced.sliced, false);
  assert.equal(unsliced.plates.length, 0);
  assert.equal(unsliced.previewPng, null);
  assert.equal(unsliced.metadata?.title, 'Suporte Articulado');
});

test('assessModelLicense classifies risk tiers and buildAttributionText formats credit', () => {
  const cc0 = assessModelLicense('CC0 Public Domain');
  assert.equal(cc0.level, 'allowed_public_domain');
  assert.equal(cc0.tone, 'green');
  assert.equal(cc0.requiresAttribution, false);

  const ccBy = assessModelLicense('CC BY-SA 4.0');
  assert.equal(ccBy.level, 'allowed_with_attribution');
  assert.equal(ccBy.requiresAttribution, true);

  const sdfl = assessModelLicense('MakerWorld Standard Digital File License');
  assert.equal(sdfl.level, 'requires_commercial_membership');
  assert.equal(sdfl.tone, 'amber');
  assert.equal(sdfl.requiresPaidMembershipProof, true);

  const nc = assessModelLicense('CC BY-NC-SA 4.0');
  assert.equal(nc.level, 'non_commercial_prohibited');
  assert.equal(nc.tone, 'red');
  assert.equal(nc.suggestedPermission, 'prohibited');

  const unk = assessModelLicense('');
  assert.equal(unk.level, 'unknown');
  assert.equal(unk.tone, 'muted');

  const credit = buildAttributionText({
    author: 'MakerStudioBR',
    licenseName: 'CC BY 4.0',
    sourceUrl: 'https://makerworld.com/models/482910',
  });
  assert.match(credit, /MakerStudioBR/);
  assert.match(credit, /CC BY 4\.0/);
  assert.match(credit, /https:\/\/makerworld\.com\/models\/482910/);
});

test('evaluateExternalCompliance enforces 5-point Anti-Copyright Shield before publish', () => {
  const futureDate = '2099-12-31';
  const base = {
    source_url: 'https://makerworld.com/models/482910-suporte',
    author: 'MakerStudioBR',
    license_name: 'CC BY 4.0',
    permission: 'confirmed',
    evidence_url: 'https://makerworld.com/models/482910-suporte#license',
    attribution: 'Modelo 3D criado por MakerStudioBR sob licença CC BY 4.0.',
    own_images: true,
    price_reviewed: true,
    next_review_on: futureDate,
  };

  const blockedWithoutPhoto = evaluateExternalCompliance(base, false);
  assert.equal(blockedWithoutPhoto.readyToPublish, false);
  assert.equal(blockedWithoutPhoto.completedCount, 4);

  const blockedUnconfirmed = evaluateExternalCompliance({ ...base, permission: 'unknown' }, true);
  assert.equal(blockedUnconfirmed.readyToPublish, false);

  const ready = evaluateExternalCompliance(base, true);
  assert.equal(ready.readyToPublish, true);
  assert.equal(ready.completedCount, 5);
  assert.equal(ready.expiredReview, false);
});

test('printPresets computes cost composition, batch table, break-even, and leak-free customer copy', () => {
  const costs = {
    grams: 100,
    cents_per_gram: 12,
    hours: 2,
    machine_cents_hour: 300,
    energy_cents_kwh: 90,
    watts: 150,
    labor_cents: 500,
    finishing_cents: 200,
    packaging_cents: 150,
    other_cents: 0,
    loss_bps: 1000,
    payment_fee_bps: 500,
    tax_bps: 0,
    fixed_fee_cents: 0,
    margin_bps: 4000,
  };

  const profitSlices = costCompositionSlices(costs, 6500);
  assert.equal(profitSlices.length, 5);
  assert.ok(profitSlices.find((s) => s.id === 'profit').cents > 0);

  const lossSlices = costCompositionSlices(costs, 1500);
  const lossSlice = lossSlices.find((s) => s.id === 'profit');
  assert.ok(lossSlice.cents < 0);
  assert.equal(lossSlice.percent, 0);
  assert.match(lossSlice.label, /Prejuízo/);

  const batch = calculateBatchMetrics(costs, 6500);
  assert.equal(batch.rows.length, 4);
  assert.equal(batch.rows[1].quantity, 5);
  assert.equal(batch.rows[1].gramsTotal, 500);
  assert.ok(batch.profitPerHourCents > 0);

  assert.equal(calculateBreakEvenUnits(2500, 10000), 4);
  assert.equal(calculateBreakEvenUnits(0, 10000), null);

  const desc = draftProductDescription({
    name: 'Organizador de Mesa',
    material: 'PLA Fosco',
    hours: 3,
    madeToOrder: true,
    productionDays: 4,
    dimensions: '12 × 8 × 5 cm',
    specNames: ['Cor', 'Material'],
  });
  assert.match(desc, /Organizador de Mesa/);
  assert.match(desc, /PLA Fosco/);
  assert.match(desc, /12 × 8 × 5 cm/);
  assert.match(desc, /Cor, Material/);
  assert.doesNotMatch(desc, /R\$|custo|margem|lucro|filamento_cents/i);
});

test('computeStlMeshMetrics and estimatePrintFromStlMetrics calculate exact geometry, grams, and hours for binary and ASCII STL', () => {
  const points = [
    [-10, -10, 0],
    [10, -10, 0],
    [10, 10, 0],
    [-10, 10, 0],
    [-10, -10, 20],
    [10, -10, 20],
    [10, 10, 20],
    [-10, 10, 20],
  ];
  const faces = [
    [0, 2, 1],
    [0, 3, 2],
    [4, 5, 6],
    [4, 6, 7],
    [0, 1, 5],
    [0, 5, 4],
    [1, 2, 6],
    [1, 6, 5],
    [2, 3, 7],
    [2, 7, 6],
    [3, 0, 4],
    [3, 4, 7],
  ];
  const bin = Buffer.alloc(84 + faces.length * 50);
  bin.writeUInt32LE(faces.length, 80);
  let offset = 84;
  for (const face of faces) {
    offset += 12;
    for (const idx of face) {
      for (const coord of points[idx]) {
        bin.writeFloatLE(coord, offset);
        offset += 4;
      }
    }
    offset += 2;
  }

  const cubeBuf = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength);
  const metrics = computeStlMeshMetrics(cubeBuf);
  assert.equal(metrics.format, 'binary');
  assert.equal(metrics.triangles, 12);
  assert.deepEqual(metrics.sizeRaw, [20, 20, 20]);
  assert.ok(Math.abs(metrics.surfaceAreaRaw2 - 2400) < 0.01);
  assert.ok(Math.abs(metrics.volumeRaw3 - 8000) < 0.01);
  assert.equal(metrics.openMeshFallback, false);

  const est15 = estimatePrintFromStlMetrics(metrics, { infillPercent: 15, densityGPerCm3: 1.24 });
  const est100 = estimatePrintFromStlMetrics(metrics, { infillPercent: 100, densityGPerCm3: 1.24 });
  assert.equal(est15.solidVolumeCm3, 8);
  assert.equal(est15.dimensionsLabel, '20 × 20 × 20 mm');
  assert.ok(est15.grams > 2 && est15.grams < est100.grams);
  assert.ok(est100.hours >= est15.hours);

  const asciiStl = Buffer.from(
    'solid open_tri\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 20 0 0\nvertex 0 20 0\nendloop\nendfacet\nendsolid open_tri',
    'utf8',
  );
  const openMetrics = computeStlMeshMetrics(
    asciiStl.buffer.slice(asciiStl.byteOffset, asciiStl.byteOffset + asciiStl.byteLength),
  );
  assert.equal(openMetrics.format, 'ascii');
  assert.equal(openMetrics.openMeshFallback, true);
  const openEst = estimatePrintFromStlMetrics(openMetrics);
  assert.ok(openEst.grams >= 0.5);
});

test('fulfillment modes, color suggestions, and duration helpers stay consistent', () => {
  assert.equal(resolveFulfillmentMode({ madeToOrder: true, trackStock: false }), 'made_to_order');
  assert.equal(resolveFulfillmentMode({ madeToOrder: false, trackStock: true }), 'in_stock');
  assert.equal(resolveFulfillmentMode({ madeToOrder: true, trackStock: true }), 'hybrid');

  const stockRule = fulfillmentFieldsForMode('in_stock', 5, 8);
  assert.equal(stockRule.madeToOrder, false);
  assert.equal(stockRule.trackStock, true);
  assert.equal(stockRule.productionDays, 0);
  assert.equal(stockRule.stockQuantity, 8);

  const hybridRule = fulfillmentFieldsForMode('hybrid', 3, 4);
  assert.equal(hybridRule.madeToOrder, true);
  assert.equal(hybridRule.trackStock, true);
  assert.equal(hybridRule.productionDays, 3);
  assert.equal(hybridRule.stockQuantity, 4);

  assert.deepEqual(extractSuggestedColorNames(['PLA Branco', 'PETG Preto Fosco', 'PLA Azul']), [
    'Branco',
    'Preto',
    'Azul',
  ]);
  assert.equal(combineHoursAndMinutes(1, 45), 1.75);
  assert.deepEqual(splitHoursAndMinutes(1.75), { wholeHours: 1, minutes: 45 });
  assert.equal(formatDurationHuman(1.75), '1h 45min');
});


test('totais do lote preservam o preço unitário e o rateio da mesa', () => {
  const costs = { grams: 20, hours: 2, cents_per_gram: 12, watts: 200, energy_cents_kwh: 100, machine_cents_hour: 200, labor_cents: 500, finishing_cents: 100, margin_bps: 3000, payment_fee_bps: 500 };
  const rows = calculateBatchMetrics(costs, 2000, [1, 3, 7]).rows;
  for (const row of rows) {
    assert.equal(row.revenueTotalCents, 2000 * row.quantity);
    assert.equal(row.costTotalCents, rows[0].costTotalCents * row.quantity);
    assert.equal(row.profitTotalCents, rows[0].profitTotalCents * row.quantity);
    assert.equal(row.gramsTotal, 20 * row.quantity);
    assert.equal(row.hoursTotal, 2 * row.quantity);
  }
  const plate = calculateBatchMetrics({...costs, grams: 60 / 3, hours: 6 / 3}, 2000, [3]).rows[0];
  assert.equal(plate.gramsTotal, 60);
  assert.equal(plate.hoursTotal, 6);
  assert.equal(calculateBatchMetrics(costs, 0, [3]).rows[0].profitTotalCents, -rows[1].costTotalCents);
});

test('abre projeto 3MF do Bambu sem autoria, licença ou mesas fatiadas', async () => {
  const zip = buildZip([
    { name: '3D/3dmodel.model', data: '<model unit="millimeter"><resources/><build/></model>', compress: false },
    { name: 'Metadata/slice_info.config', data: '<config><header/></config>', compress: false },
  ]);
  const project = await inspect3mfProject(makeFakeFile('projeto_AMS.3mf', zip));
  assert.equal(project.sliced, false);
  assert.deepEqual(project.plates, []);
  assert.equal(project.metadata?.license, '');
  assert.equal(project.metadata?.designer, '');

  const unrelatedZip = buildZip([{ name: 'readme.txt', data: 'Arquivo comum', compress: false }]);
  await assert.rejects(inspect3mfProject(makeFakeFile('comum.3mf', unrelatedZip)), /modelo 3MF reconhecível/);
});

test('preserva projeto quando a parte do modelo supera a leitura de metadados', async () => {
  const zip = buildZip([
    { name: '3D/3dmodel.model', data: '<model>' + ' '.repeat(4 * 1024 * 1024) + '</model>', compress: false },
    { name: '_rels/.rels', data: '<Relationships><Relationship Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/></Relationships>', compress: false },
  ]);
  const project = await inspect3mfProject(makeFakeFile('maior.3mf', zip));
  assert.equal(project.sliced, false);
  assert.equal(project.metadata, null);
});
