import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, Clipboard, Plus, Printer, RotateCcw, Trash2, Truck } from 'lucide-react';
import {
  CONTAINER_PRESETS,
  containerPresets,
  containerSource,
  extendedContainerPresets,
  newContainerData,
  palletPresets,
} from './container-loading-model.mjs';
import { containerCopy } from './container-loading-content.mjs';
import { toolsPath, toolsContentLanguage } from './sweetener-tools-locale.mjs';
import { translateProjectText } from './project-tools-locale.mjs';
import ContainerScene from './container-loading-scene.jsx';
import CompanyToolDocument from './company-tool-document.jsx';
import { consumeToolHandoff, downloadCsv, downloadJson, readJsonFile } from './tool-suite-utils.mjs';
import { ToolFileActions, ToolHandoffBanner, ToolMobileStickyBar, ToolPresetBar, ToolSuiteBar } from './tool-suite-bar.jsx';
import './oem-configurator.css';
import './carton-packing.css';
import './container-loading.css';
import './tool-suite-v2.css';

const n = v => new Intl.NumberFormat('en', { maximumFractionDigits: 3 }).format(v);

function Field({ label, value, onChange, unit = 'mm', error, zero = false, step = '1' }) {
  const id = useId();
  return (
    <div className="packing-field">
      <label htmlFor={id}>{label}</label>
      <div className="packing-number">
        <input id={id} type="number" min={zero ? 0 : step} step={step} inputMode="decimal" value={value} onChange={e => onChange(e.target.value)} aria-invalid={!!error} aria-describedby={error ? id + '-error' : undefined} />
        <span>{unit}</span>
      </div>
      {error && <small className="packing-error" id={id + '-error'}>{error}</small>}
    </div>
  );
}

export default function ContainerLoading({ languageCode = 'EN', onInquiry }) {
  const c = containerCopy(languageCode);
  const isZh = ['CN', 'TC'].includes(languageCode);
  const [data, setData] = useState(newContainerData);
  const [output, setOutput] = useState(null);
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [handoff, setHandoff] = useState(null);
  const job = useRef(null), timer = useRef(null);
  const stop = () => { job.current?.terminate(); job.current = null; clearTimeout(timer.current); };

  useEffect(() => {
    const incoming = consumeToolHandoff('container-loading-calculator');
    if (incoming?.payload) {
      setHandoff(incoming);
      setData(cur => ({
        ...cur,
        project: incoming.payload.project || cur.project,
        cargo: {
          ...cur.cargo,
          length: incoming.payload.length ? String(incoming.payload.length) : cur.cargo.length,
          width: incoming.payload.width ? String(incoming.payload.width) : cur.cargo.width,
          height: incoming.payload.height ? String(incoming.payload.height) : cur.cargo.height,
          gross: incoming.payload.gross ? String(incoming.payload.gross) : cur.cargo.gross,
          net: incoming.payload.net ? String(incoming.payload.net) : cur.cargo.net,
          units: incoming.payload.units ? String(incoming.payload.units) : cur.cargo.units,
        },
        rotation: incoming.payload.rotation || cur.rotation || 'upright',
        stacking: incoming.payload.stacking || cur.stacking || 'stack',
        order: incoming.payload.order ? String(incoming.payload.order) : cur.order,
      }));
    }
    return () => stop();
  }, []);

  function edit(next) { stop(); setBusy(false); setData(next); setOutput(null); setErrors([]); setStatus(''); }
  const error = key => errors.includes(key) ? c.invalid : null;
  const field = (key, label, unit = 'mm', step = '1', zero = false) => {
    const parts = key.split('.');
    const value = parts.length === 2 ? data[parts[0]][parts[1]] : data[key];
    return <Field key={key} label={label} unit={unit} step={step} zero={zero} error={error(key)} value={value} onChange={v => edit(parts.length === 2 ? { ...data, [parts[0]]: { ...data[parts[0]], [parts[1]]: v } } : { ...data, [key]: v })} />;
  };

  function calculate(e) {
    e.preventDefault();
    stop();
    setBusy(true);
    setOutput(null);
    setStatus('');
    setErrors([]);
    const worker = new Worker(new URL('./container-loading.worker.mjs', import.meta.url), { type: 'module' });
    job.current = worker;
    const failed = () => { stop(); setBusy(false); setStatus(c.failed); };
    worker.onerror = failed;
    timer.current = setTimeout(failed, 15000);
    worker.onmessage = ({ data: answer }) => {
      stop();
      setBusy(false);
      if (answer.failed) { setStatus(c.failed); return; }
      setErrors(answer.errors || []);
      if (answer.result) { setOutput(answer); setStatus(''); }
      else setStatus(c.check);
    };
    worker.postMessage(data);
  }

  function applyPreset(preset) {
    edit({
      ...data,
      mode: 'loose',
      cargo: { ...preset.cargo },
      rotation: preset.rotation,
      stacking: preset.stacking,
      maxLayers: preset.maxLayers || '',
      order: preset.order || '',
    });
    setStatus(isZh ? `已载入示例：${preset.labelZh}` : `Loaded example preset: ${preset.label}`);
  }

  function handleExportJson() {
    downloadJson('hengliyuan-container-project', { tool: 'container-loading-calculator', data });
    setStatus(isZh ? '装柜工程 (.json) 已保存到本地。' : 'Container project (.json) downloaded locally.');
  }

  async function handleImportJson(file) {
    const res = await readJsonFile(file);
    if (!res.ok || !res.data?.data?.container) {
      setStatus(isZh ? 'JSON 格式不匹配装柜工程文件。' : 'Invalid container project JSON file.');
      return;
    }
    edit({ ...newContainerData(), ...res.data.data });
    setStatus(isZh ? '已导入本地装柜工程。' : 'Local container project imported.');
  }

  const plan = output?.result;
  const known = v => v === null || v === undefined ? c.unknown : n(v);
  const lines = plan ? [
    c.pdfTitle,
    c.limits,
    '',
    c.project + ': ' + data.project,
    c.type + ': ' + data.type + ` (${data.mode || 'loose'})`,
    ...['length', 'width', 'height', 'doorWidth', 'doorHeight', 'payload'].map(k => c[k] + ': ' + data.container[k] + (k === 'payload' ? ' kg' : ' mm')),
    ...['reserveLength', 'reserveWidth', 'reserveHeight', 'dunnage'].map(k => c[k] + ': ' + data[k] + (k === 'dunnage' ? ' kg' : ' mm')),
    ...(data.mode === 'mixed'
      ? (plan.itemSummary || []).map(it => `${it.name}: ${it.packed} / ${it.requested} packed (${it.gross} kg/ctn)`)
      : [
          c.cargoLength + ': ' + data.cargo.length + ' mm',
          c.cargoWidth + ': ' + data.cargo.width + ' mm',
          c.cargoHeight + ': ' + data.cargo.height + ' mm',
          c.gross + ': ' + data.cargo.gross + ' kg',
          c.rotation + ': ' + c[data.rotation],
          c.stack + ': ' + c[data.stacking === 'floor' ? 'floor' : 'stacked'] + (data.maxLayers ? ` (max ${data.maxLayers} layers)` : ''),
        ]),
    ...(plan.mode === 'pallet' ? [`Pallet: ${plan.pallet.label} · ${plan.pallets} pallets × ${plan.perPallet} cartons/pallet`] : []),
    '',
    c.perContainer + ': ' + n(plan.packed),
    c.cargoGross + ': ' + n(plan.loadGross) + ' kg',
    c.cargoNet + ': ' + known(plan.loadNet) + (plan.loadNet === null ? '' : ' kg'),
    c.totalUnits + ': ' + known(plan.totalUnits),
    c.cbm + ': ' + n(plan.packed * plan.cargoVolume) + ' m³',
    c.space + ': ' + n(plan.utilization) + '%',
    `Load profile: ${plan.bottleneck} (${n(plan.payloadRatio)}% weight / ${n(plan.volumeRatio)}% volume · CoG X ${plan.cogFrontPct}%)`,
    c.order + ': ' + known(plan.order),
    c.containers + ': ' + known(plan.containers),
    c.last + ': ' + known(plan.last),
    plan.optimized ? c.optimized : c.grid,
    plan.doorBlocked ? c.doorBlocked : '',
    '',
    c.comparison,
    ...output.comparison.map(row => row.type + ': ' + (row.result ? n(row.result.packed) + ' ' + c.perContainer : c.check)),
    c.comparisonHelp,
    '',
    c.sources,
    ...Object.keys(containerPresets).map(type => containerSource(type)),
    'https://github.com/morrowfactory/open-cargo-planner',
  ] : [];
  const report = lines.join('\n');
  const preview = { packed: 0, method: 'grid', cells: [0, 0, 0], d: [0, 0, 0], scene: { bin: [data.container.length, data.container.height, data.container.width].map((v, i) => Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : [5900, 2395, 2352][i]), placements: [] } };

  function handleExportCsv() {
    if (!plan) return;
    downloadCsv(
      'hengliyuan-container-loading.csv',
      ['Container Type', 'Mode', 'Cartons / Container', 'Loaded Gross (kg)', 'Loaded Net (kg)', 'Volume Utilization (%)', 'Bottleneck'],
      (output?.comparison || []).map(row => [
        row.type,
        data.mode || 'loose',
        row.result ? row.result.packed : 0,
        row.result ? row.result.loadGross.toFixed(2) : '',
        row.result?.loadNet !== null && row.result?.loadNet !== undefined ? row.result.loadNet.toFixed(2) : '',
        row.result ? row.result.utilization.toFixed(1) : '',
        row.result ? row.result.bottleneck : '',
      ])
    );
    setStatus(isZh ? '装柜对比 CSV 已导出。' : 'CSV exported.');
  }

  async function copy() { try { await navigator.clipboard.writeText(report); setStatus(c.copied); } catch { setStatus(c.copyFail); } }
  function reset() { if (window.confirm(c.clear)) edit(newContainerData()); }

  const updateMixed = (idx, patch) => {
    const next = (data.mixedItems || []).map((it, i) => i === idx ? { ...it, ...patch } : it);
    edit({ ...data, mixedItems: next });
  };

  return (
    <div className="sweetener-tools-page oem-page packing-page container-loading-page" lang={toolsContentLanguage(languageCode)} dir="ltr">
      <div className="blend-container">
        <nav className="blend-breadcrumb" aria-label={c.tools}><a href={languageCode === 'EN' ? '/' : toolsPath(languageCode).split('tools/')[0]}>{c.home}</a><span>/</span><a href={toolsPath(languageCode)}>{c.tools}</a><span>/</span><span aria-current="page">{c.title}</span></nav>
        <ToolSuiteBar activeSlug="container-loading-calculator" languageCode={languageCode} />
        <header className="packing-hero"><p className="blend-eyebrow">{c.eyebrow}</p><h1>{c.title}</h1><p>{c.intro}</p><span>{c.free}</span></header>
        {languageCode === 'EN' && <a className="tool-workspace-jump" href="#container-workspace">Enter cargo dimensions</a>}
        <div className="oem-intro"><Truck size={24} aria-hidden="true" /><p>{c.description}</p></div>
        <ToolHandoffBanner handoff={handoff} onDismiss={() => setHandoff(null)} languageCode={languageCode} />
        <ToolPresetBar presets={CONTAINER_PRESETS} onSelect={applyPreset} languageCode={languageCode} />

        <div className="packing-workspace" id={languageCode === 'EN' ? 'container-workspace' : undefined}>
          <form className="packing-form" onSubmit={calculate} noValidate>
            <div className="packing-toolbar"><strong>{c.basis}</strong><button type="button" onClick={reset}><RotateCcw size={16} aria-hidden="true" />{c.reset}</button></div>
            <section className="packing-section" translate="no">
              <div className="hly-mode-tabs" role="tablist">
                {[
                  ['loose', isZh ? '单品散箱装柜' : 'Single SKU Loose'],
                  ['pallet', isZh ? '打托装柜模式' : 'Palletized Load'],
                  ['mixed', isZh ? '多箱规混装' : 'Mixed SKUs (2–6)'],
                ].map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={(data.mode || 'loose') === m}
                    className={`hly-mode-tab${(data.mode || 'loose') === m ? ' is-active' : ''}`}
                    onClick={() => edit({ ...data, mode: m })}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {data.mode === 'pallet' && (
                <div className="hly-v2-grid">
                  <label>
                    {isZh ? '托盘规格' : 'Pallet standard'}
                    <select value={data.palletType || 'eur'} onChange={e => edit({ ...data, palletType: e.target.value })}>
                      {Object.values(palletPresets).map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                    </select>
                  </label>
                  <label>
                    {isZh ? '托盘含货限高 (mm)' : 'Max loaded pallet height (mm)'}
                    <input type="number" min="300" step="10" value={data.palletMaxHeight || '2100'} onChange={e => edit({ ...data, palletMaxHeight: e.target.value })} />
                  </label>
                </div>
              )}
            </section>

            {data.mode !== 'mixed' ? (
              <section className="packing-section">
                <h2>{c.cargo}</h2>
                <p className="packing-help">{c.cargoHelp}</p>
                <div className="packing-dimensions">{['length', 'width', 'height'].map(k => field('cargo.' + k, c['cargo' + k[0].toUpperCase() + k.slice(1)]))}</div>
                {field('cargo.gross', c.gross, 'kg', '0.0001')}
                <label className="packing-text">{c.rotation}<select value={data.rotation} aria-invalid={!!error('rotation')} onChange={e => edit({ ...data, rotation: e.target.value })}><option value="">{c.choose}</option>{['fixed', 'upright', 'any'].map(k => <option key={k} value={k}>{c[k]}</option>)}</select>{error('rotation') && <small className="packing-error">{c.invalid}</small>}</label>
                <label className="packing-text">{c.stack}<select value={data.stacking} aria-invalid={!!error('stacking')} onChange={e => edit({ ...data, stacking: e.target.value, maxLayers: e.target.value === 'floor' ? '1' : '' })}><option value="">{c.choose}</option><option value="floor">{c.floor}</option><option value="stack">{c.stacked}</option></select>{error('stacking') && <small className="packing-error">{c.invalid}</small>}</label>
                {data.stacking === 'stack' && (
                  <div translate="no">{field('maxLayers', isZh ? '最大允许堆码层数（留空按柜高满排）' : 'Max stack layers (optional)', isZh ? '层' : 'layers', '1')}</div>
                )}
                <details><summary>{c.optional}</summary>{field('cargo.net', c.net, 'kg', '0.0001')}{field('cargo.units', c.units, '', '1')}{field('order', c.order, '', '1')}</details>
              </section>
            ) : (
              <section className="packing-section" translate="no">
                <h2>{isZh ? '多规格纸箱混装（2–6 种）' : 'Mixed-SKU Cartons (2–6 SKUs)'}</h2>
                {(data.mixedItems || []).map((it, idx) => (
                  <fieldset className="packing-sku" key={idx}>
                    <legend>{it.name || `SKU ${idx + 1}`}</legend>
                    <label className="packing-text">{isZh ? 'SKU 名称' : 'SKU Name'}<input value={it.name} onChange={e => updateMixed(idx, { name: e.target.value })} /></label>
                    <div className="packing-dimensions">
                      <Field label={c.cargoLength} value={it.length} onChange={v => updateMixed(idx, { length: v })} />
                      <Field label={c.cargoWidth} value={it.width} onChange={v => updateMixed(idx, { width: v })} />
                      <Field label={c.cargoHeight} value={it.height} onChange={v => updateMixed(idx, { height: v })} />
                    </div>
                    <div className="packing-pair">
                      <Field label={c.gross} value={it.gross} unit="kg" step="0.01" onChange={v => updateMixed(idx, { gross: v })} />
                      <Field label={isZh ? '计划箱数' : 'Cartons qty'} value={it.quantity} unit="ctns" step="1" onChange={v => updateMixed(idx, { quantity: v })} />
                    </div>
                    {(data.mixedItems || []).length > 2 && (
                      <button type="button" className="packing-remove" onClick={() => edit({ ...data, mixedItems: data.mixedItems.filter((_, j) => j !== idx) })}>
                        <Trash2 size={14} aria-hidden="true" /> {isZh ? '删除' : 'Remove'}
                      </button>
                    )}
                  </fieldset>
                ))}
                {(data.mixedItems || []).length < 6 && (
                  <button type="button" className="packing-add" onClick={() => edit({ ...data, mixedItems: [...(data.mixedItems || []), { name: `SKU ${(data.mixedItems?.length || 0) + 1}`, length: '', width: '', height: '', gross: '', quantity: '', rotation: 'upright' }] })}>
                    <Plus size={15} aria-hidden="true" /> {isZh ? '添加箱规' : 'Add SKU'}
                  </button>
                )}
              </section>
            )}

            <details className="container-advanced" open={errors.some(k => k.startsWith('container.') || k.startsWith('reserve') || k === 'dunnage') || undefined}>
              <summary>{c.advanced}</summary>
              <section className="packing-section">
                <h2>{c.container}</h2>
                <label className="packing-text">{c.project}<input value={data.project} maxLength={120} onChange={e => edit({ ...data, project: e.target.value })} /></label>
                <label className="packing-text">
                  {c.type}
                  <select value={data.type} onChange={e => edit({ ...data, type: e.target.value, container: { ...extendedContainerPresets[e.target.value] } })}>
                    {Object.keys(extendedContainerPresets).map(type => <option key={type} value={type}>{c[type] || type} ({type})</option>)}
                  </select>
                </label>
                <p className="packing-help">{c.presets}</p>
                <details><summary>{c.edit}</summary><div className="packing-dimensions">{['length', 'width', 'height', 'doorWidth', 'doorHeight'].map(k => field('container.' + k, c[k]))}</div>{field('container.payload', c.payload, 'kg', '0.0001')}</details>
              </section>
              <section className="packing-section">
                <h2>{c.reserve}</h2>
                <p className="packing-help">{c.allowances}</p>
                <div className="packing-dimensions">{['reserveLength', 'reserveWidth', 'reserveHeight'].map(k => field(k, c[k], 'mm', '1', true))}</div>
                {field('dunnage', c.dunnage, 'kg', '0.0001', true)}
              </section>
            </details>

            <section className="packing-section">
              <ToolFileActions onExportJson={handleExportJson} onImportJson={handleImportJson} onExportCsv={plan ? handleExportCsv : null} languageCode={languageCode} />
              {errors.length > 0 && <p className="packing-alert" role="alert">{c.check}</p>}
              <button className="packing-calculate" type="submit" disabled={busy}>{busy ? c.busy : c.calculate}<ArrowRight size={18} aria-hidden="true" /></button>
            </section>
          </form>

          <section className="packing-result" id="container-result" aria-labelledby="container-result-title" aria-busy={busy}>
            <p className="blend-eyebrow">{c.result}</p>
            <h2 id="container-result-title">{plan ? c.comparison : c.start}</h2>
            {plan ? (
              <>
                <p className="packing-help">{c.comparisonHelp}</p>
                <div className="container-comparison">
                  {output.comparison.map(row => (
                    <article key={row.type}>
                      <strong>{c[row.type] || row.type}</strong>
                      <small>{row.type}</small>
                      <span>{row.result ? n(row.result.packed) : '—'}</span>
                      <small>{c.perContainer}</small>
                      {row.result && (
                        <>
                          <small>{c.cargoGross}: {n(row.result.loadGross)} kg</small>
                          {row.result.loadNet !== null && <small>{c.cargoNet}: {n(row.result.loadNet)} kg</small>}
                          {row.result.totalUnits !== null && <small>{c.totalUnits}: {n(row.result.totalUnits)}</small>}
                          {row.result.order !== null && <small>{c.containers}: {known(row.result.containers)}</small>}
                        </>
                      )}
                    </article>
                  ))}
                </div>
                <h3>{c[data.type] || data.type} · {data.type}</h3>
                <ContainerScene plan={plan} languageCode={languageCode} />
                <div className="packing-big-number"><strong data-testid="container-count">{n(plan.packed)}</strong><span>{c.perContainer}</span></div>
                {plan.packed === 0 && <p className="packing-alert">{plan.doorBlocked ? c.doorBlocked : c.zero}</p>}
                {plan.mode === 'pallet' && (
                  <p className="packing-help" translate="no">
                    {isZh
                      ? `打托明细：${plan.pallets} 个 ${plan.pallet.label} × 每托 ${plan.perPallet} 箱（每层 ${plan.perLayer} 箱 × ${plan.palletLayers} 层）`
                      : `Palletized: ${plan.pallets} × ${plan.pallet.label} · ${plan.perPallet} cartons/pallet (${plan.perLayer}/layer × ${plan.palletLayers} layers)`}
                  </p>
                )}
                {plan.mode === 'mixed' && plan.itemSummary && (
                  <div className="packing-legend" translate="no">
                    {plan.itemSummary.map((it, idx) => (
                      <div key={idx}>
                        <span style={{ background: '#0c745f' }} aria-hidden="true" />
                        <strong>{it.name}</strong>
                        <small>{it.packed} / {it.requested} {isZh ? '已装入' : 'packed'}</small>
                      </div>
                    ))}
                  </div>
                )}
                <div className="hly-v2-box" translate="no" style={{ marginTop: 10, marginBottom: 14 }}>
                  <strong style={{ fontSize: 12, color: '#063b33' }}>
                    {isZh ? '装柜平衡与重抛判定' : 'Payload vs Volume & Center-of-Gravity Check'}
                  </strong>
                  <p style={{ fontSize: 12, margin: '6px 0 0', color: '#526557' }}>
                    {plan.bottleneck === 'weight-limited'
                      ? (isZh ? `重货受限：载荷占用 ${n(plan.payloadRatio)}% · 容积占用 ${n(plan.volumeRatio)}%` : `Weight-limited: ${n(plan.payloadRatio)}% payload vs ${n(plan.volumeRatio)}% volume`)
                      : plan.bottleneck === 'volume-limited'
                        ? (isZh ? `抛货受限：容积占用 ${n(plan.volumeRatio)}% · 载荷占用 ${n(plan.payloadRatio)}%` : `Volume-limited: ${n(plan.volumeRatio)}% volume vs ${n(plan.payloadRatio)}% payload`)
                        : (isZh ? `均衡装载：载荷 ${n(plan.payloadRatio)}% · 容积 ${n(plan.volumeRatio)}%` : `Balanced load: ${n(plan.payloadRatio)}% payload · ${n(plan.volumeRatio)}% volume`)}
                    {' · '}
                    {isZh ? `纵向重心 ${plan.cogFrontPct}%` : `Longitudinal CoG ${plan.cogFrontPct}%`}
                    {(plan.cogFrontPct < 38 || plan.cogFrontPct > 62) ? (isZh ? '（提示：货量纵向偏载，请注意加固配平）' : ' (Advisory: off-center load, review weight distribution)') : ''}
                  </p>
                </div>
                <dl className="packing-metrics">
                  {[[c.cargoGross, n(plan.loadGross) + ' kg'], [c.cargoNet, known(plan.loadNet) + (plan.loadNet === null ? '' : ' kg')], [c.totalUnits, known(plan.totalUnits)], [c.cbm, n(plan.packed * plan.cargoVolume) + ' m³'], [c.space, n(plan.utilization) + '%'], [c.containers, known(plan.containers)], [c.last, known(plan.last)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                </dl>
                <p className="packing-help">{plan.optimized ? c.optimized : c.grid}</p>
                <div className="oem-actions"><button type="button" onClick={copy}><Clipboard size={16} aria-hidden="true" />{c.copy}</button><button type="button" onClick={() => window.print()}><Printer size={16} aria-hidden="true" />{c.print}</button></div>
                <label className="oem-brief-label">{c.record}<textarea readOnly value={report} rows={10} /></label>
                {onInquiry && <button type="button" className="oem-contact" aria-haspopup="dialog" onClick={() => onInquiry(c.title, report)}>{translateProjectText('Request Sample / Quote with This Calculation', languageCode)}</button>}
                <p className="packing-help">{c.limits}</p>
              </>
            ) : (
              <div className="packing-empty"><ContainerScene plan={preview} languageCode={languageCode} interactive={false} /><p>{busy ? c.busy : c.empty}</p></div>
            )}
            <p role="status" className="oem-status">{status}</p>
          </section>
        </div>

        <section className="packing-method"><h2>{c.method}</h2><p>{c.methodText}</p><p>{c.limits}</p><h3>{c.sources}</h3><ul>{Object.keys(containerPresets).map(type => <li key={type}><a href={containerSource(type)} target="_blank" rel="noreferrer">Hapag-Lloyd · {type}</a></li>)}</ul><p><a href="https://github.com/morrowfactory/open-cargo-planner" target="_blank" rel="noreferrer">Open Cargo Planner</a> · <a href="/licenses/open-cargo-planner-MIT.txt">{c.license}</a></p><a href={toolsPath(languageCode, 'carton-packing-planner')}>{c.cartonLink}<ArrowRight size={16} aria-hidden="true" /></a></section>
        <section className="blend-faq"><h2>{c.faqHeading}</h2>{[1, 2, 3, 4].map(i => <details key={i}><summary>{c['q' + i]}</summary><p>{c['a' + i]}</p></details>)}</section>
      </div>
      <ToolMobileStickyBar
        ready={Boolean(plan)}
        summaryText={plan ? `${n(plan.packed)} ${c.perContainer} · ${n(plan.loadGross)} kg` : ''}
        targetHref="#container-result"
        onPrint={() => window.print()}
        onInquiry={onInquiry ? () => onInquiry(c.title, report) : null}
        languageCode={languageCode}
      />
      {plan && <CompanyToolDocument languageCode={languageCode} title={c.pdfTitle} category={data.type} text={report} figure={<ContainerScene languageCode={languageCode} plan={plan} interactive={false} />} />}
    </div>
  );
}
