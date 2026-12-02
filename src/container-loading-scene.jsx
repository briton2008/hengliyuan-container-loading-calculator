import React, { useId, useMemo, useRef, useState } from 'react';
import { renderScene } from './container-loading-scene-model.mjs';
import { containerCopy } from './container-loading-content.mjs';
import './vendor/anatomy/iso.css';

export default function ContainerScene({ plan, languageCode = 'EN', interactive = true }) {
  const c = containerCopy(languageCode);
  const id = useId();
  const [layer, setLayer] = useState(Infinity);
  const [angle, setAngle] = useState(58);
  const dragRef = useRef(null);
  const view = useMemo(
    () => renderScene(plan, interactive ? layer : Infinity, interactive ? angle : 58, c.scene),
    [plan, layer, angle, interactive, c.scene]
  );
  const shown = Math.min(layer, view.levels.length);
  const n = value => new Intl.NumberFormat('en').format(value);
  const isZh = ['CN', 'TC'].includes(languageCode);

  function onPointerDown(e) {
    if (!interactive) return;
    dragRef.current = { x: e.clientX, startAngle: angle };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }
  function onPointerMove(e) {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.x;
    setAngle(Math.max(25, Math.min(85, Math.round(dragRef.current.startAngle - dx * 0.25))));
  }
  function onPointerUp() {
    dragRef.current = null;
  }

  return (
    <figure className="container-scene iso" data-theme="light">
      <div className="iso-plate">
        <div className="container-scene-heading">
          <span>{c.figure}</span>
          <span>{c.cutaway}</span>
        </div>
        {interactive && (
          <div className="hly-view-pills" translate="no">
            {[
              [58, isZh ? '透视 (58°)' : 'Isometric (58°)'],
              [82, isZh ? '正视端面' : 'Front'],
              [35, isZh ? '侧视剖面' : 'Side'],
            ].map(([presetAngle, label]) => (
              <button
                key={presetAngle}
                type="button"
                className={`hly-view-pill${angle === presetAngle ? ' is-active' : ''}`}
                onClick={() => setAngle(presetAngle)}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              className="hly-view-pill"
              onClick={() => { setLayer(Infinity); setAngle(58); }}
            >
              {isZh ? '全层' : 'All layers'}
            </button>
          </div>
        )}
        <div
          className={`container-scene-art${interactive ? ' hly-3d-stage' : ''}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          title={interactive ? (isZh ? '左右拖拽旋转 3D 视角' : 'Drag horizontally to rotate 3D view') : undefined}
          dangerouslySetInnerHTML={{ __html: view.svg }}
        />
        <p className="container-scene-readout" data-testid="container-scene-readout">
          {c.layers}: {shown} / {view.levels.length} · {c.visibleCartons}: {n(view.visible)}
        </p>
      </div>
      {interactive && (
        <div className="container-scene-controls">
          <label htmlFor={id + '-layers'}>
            {c.layerControl}
            <input id={id + '-layers'} type="range" min="1" max={Math.max(1, view.levels.length)} value={shown || 1} disabled={!view.levels.length} onChange={e => setLayer(Number(e.target.value))} />
          </label>
          <label htmlFor={id + '-angle'}>
            {c.angleControl} ({angle}°)
            <input id={id + '-angle'} aria-label={c.angleControl} type="range" min="25" max="85" value={angle} onChange={e => setAngle(Number(e.target.value))} />
          </label>
        </div>
      )}
      <figcaption>
        {c.cutawayHelp} {view.drawn < plan.packed ? `${c.previewLimit} ${n(view.drawn)} / ${n(plan.packed)}.` : c.fullPreview}
        {interactive && ' ' + c.printView}
      </figcaption>
    </figure>
  );
}
