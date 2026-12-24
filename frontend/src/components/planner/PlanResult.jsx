import React, { Suspense, lazy, useRef, useState } from 'react';
import {
  IoBulbOutline,
  IoColorPaletteOutline,
  IoCompassOutline,
  IoCubeOutline,
  IoDownloadOutline,
  IoGridOutline,
  IoInformationCircleOutline,
  IoPrintOutline,
  IoRefreshOutline,
  IoWarningOutline,
} from 'react-icons/io5';
import PlanDrawing from './PlanDrawing';
import { ROOM_LOOK, STYLES, isOpen, planCosts, sizeText, sqft } from '../../config/planner';
import { formatRupees, useRupeeRate } from '../../config/currency';

// The 3D view loads its 3D library only when it is opened.
const Plan3D = lazy(() => import('./Plan3D'));

const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const saveFile = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// The drawing as a file of its own, `long` pixels on its longer side.
const svgFile = (svg, long) => {
  const [, , w, h] = svg.getAttribute('viewBox').split(' ').map(Number);
  const scale = long / Math.max(w, h);
  const copy = svg.cloneNode(true);
  copy.setAttribute('width', Math.round(w * scale));
  copy.setAttribute('height', Math.round(h * scale));
  return { text: new XMLSerializer().serializeToString(copy), width: Math.round(w * scale), height: Math.round(h * scale) };
};

const pngBlob = (svg) =>
  new Promise((resolve) => {
    const { text, width, height } = svgFile(svg, 2400);
    const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      context.fillStyle = '#FFFFFF';
      context.fillRect(0, 0, width, height);
      context.drawImage(image, 0, 0, width, height);
      URL.revokeObjectURL(url);
      canvas.toBlob(resolve, 'image/png');
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    image.src = url;
  });

const rupeeRange = ([low, high]) => `${formatRupees(low)} – ${formatRupees(high)}`;
const rateText = ([low, high]) => `₹${low.toLocaleString('en-IN')}–${high.toLocaleString('en-IN')} per sq ft`;

// A designed plan: the drawing of each floor (2D or 3D), its rooms, what it
// might cost, interior ideas, Vastu tips and notes.
const PlanResult = ({ plan, onReset }) => {
  const rate = useRupeeRate();
  const [floorIndex, setFloorIndex] = useState(0);
  const [view, setView] = useState('2d');
  const [furnished, setFurnished] = useState(true);
  const svgRef = useRef(null);
  const floor = plan.floors[Math.min(floorIndex, plan.floors.length - 1)];
  const costs = planCosts(plan);
  const total = costs.build ? [costs.build[0] + costs.interior[0], costs.build[1] + costs.interior[1]] : costs.interior;
  const fileName = `${slug(plan.title) || 'home-plan'}-${slug(floor.name)}`;
  const styleLabel = STYLES.find((style) => style.value === plan.request.style)?.label ?? plan.request.style;
  const facts = [
    `${plan.width}' × ${plan.depth}' ${plan.kind === 'plot' ? 'plot' : 'flat'}`,
    `${plan.sides.front[0].toUpperCase()}${plan.sides.front.slice(1)} facing`,
    plan.kind === 'plot' && `${plan.floors.length} ${plan.floors.length === 1 ? 'floor' : 'floors'}`,
    `${plan.request.bedrooms} BHK`,
    `${styleLabel} style`,
    plan.request.vastu && 'Vastu',
  ].filter(Boolean);

  const downloadSvg = () => {
    if (svgRef.current) saveFile(new Blob([svgFile(svgRef.current, 1600).text], { type: 'image/svg+xml' }), `${fileName}.svg`);
  };
  const downloadPng = async () => {
    const blob = svgRef.current && (await pngBlob(svgRef.current));
    if (blob) saveFile(blob, `${fileName}.png`);
  };

  return (
    <div className="dh-plan-result" data-testid="plan-result">
      <div className="amenity-card dh-plan-card">
        <div className="dh-plan-head">
          <div>
            <p className="dh-eyebrow mb-1">AI concept plan</p>
            <h2 className="dh-plan-title">{plan.title}</h2>
            <ul className="dh-plan-facts">
              {facts.map((fact) => <li key={fact}>{fact}</li>)}
            </ul>
          </div>
          <button type="button" className="btn btn-sm dh-btn-outline dh-no-print" onClick={onReset}>
            <IoRefreshOutline aria-hidden="true" /> New plan
          </button>
        </div>
        {plan.summary && <p className="dh-plan-summary">{plan.summary}</p>}

        {plan.warnings.length > 0 && (
          <div className="dh-plan-warnings" role="note">
            <IoWarningOutline aria-hidden="true" />
            <div>
              <strong>Not everything you asked for fitted:</strong>
              <ul>
                {plan.warnings.map((warning) => <li key={warning}>{warning}</li>)}
              </ul>
            </div>
          </div>
        )}

        <div className="dh-plan-toolbar dh-no-print">
          {plan.floors.length > 1 && (
            <div className="dh-segmented" role="tablist" aria-label="Floor">
              {plan.floors.map((item, index) => (
                <button
                  key={item.name}
                  type="button"
                  role="tab"
                  aria-selected={item === floor}
                  className={item === floor ? 'is-active' : ''}
                  onClick={() => setFloorIndex(index)}
                >
                  {item.name}
                </button>
              ))}
            </div>
          )}
          <div className="dh-segmented" role="group" aria-label="View">
            <button type="button" aria-pressed={view === '2d'} className={view === '2d' ? 'is-active' : ''} onClick={() => setView('2d')}>
              <IoGridOutline aria-hidden="true" /> 2D plan
            </button>
            <button type="button" aria-pressed={view === '3d'} className={view === '3d' ? 'is-active' : ''} onClick={() => setView('3d')}>
              <IoCubeOutline aria-hidden="true" /> 3D view
            </button>
          </div>
          {view === '2d' && (
            <div className="form-check form-switch dh-plan-switch">
              <input className="form-check-input" type="checkbox" role="switch" id="plan-furniture" checked={furnished} onChange={(event) => setFurnished(event.target.checked)} />
              <label className="form-check-label" htmlFor="plan-furniture">Furniture</label>
            </div>
          )}
        </div>

        <div className="dh-plan-canvas">
          {view === '2d' ? (
            <PlanDrawing ref={svgRef} plan={plan} floor={floor} furnished={furnished} title={plan.title} />
          ) : (
            <Suspense fallback={<p className="dh-plan-3d-note">Loading the 3D view…</p>}>
              <Plan3D plan={plan} floorIndex={plan.floors.indexOf(floor)} />
            </Suspense>
          )}
        </div>

        {view === '2d' && (
          <div className="dh-plan-actions dh-no-print">
            <button type="button" className="btn btn-sm dh-btn-outline" onClick={downloadPng}>
              <IoDownloadOutline aria-hidden="true" /> Download PNG
            </button>
            <button type="button" className="btn btn-sm dh-btn-outline" onClick={downloadSvg}>
              <IoDownloadOutline aria-hidden="true" /> Download SVG
            </button>
            <button type="button" className="btn btn-sm dh-btn-outline" onClick={() => window.print()}>
              <IoPrintOutline aria-hidden="true" /> Print
            </button>
          </div>
        )}
      </div>

      <div className="dh-plan-grid">
        <section className="amenity-card dh-plan-card" aria-labelledby="plan-rooms-title">
          <h3 id="plan-rooms-title" className="dh-plan-subtitle">Rooms on the {floor.name.toLowerCase()}</h3>
          <div className="table-responsive">
            <table className="table dh-plan-rooms" data-testid="plan-rooms">
              <thead>
                <tr>
                  <th scope="col">Room</th>
                  <th scope="col">Size</th>
                  <th scope="col" className="text-end">Area</th>
                </tr>
              </thead>
              <tbody>
                {floor.rooms.map((room) => (
                  <tr key={room.id}>
                    <th scope="row">
                      <i className="dh-plan-swatch" style={{ background: ROOM_LOOK[room.type]?.fill }} aria-hidden="true" />
                      {room.name}
                      {isOpen(room) && <span className="dh-plan-open"> (open)</span>}
                    </th>
                    <td>{sizeText(room)}</td>
                    <td className="text-end">{sqft(room.w * room.h)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colSpan={2}>Built-up area of this floor</th>
                  <td className="text-end">{sqft(floor.builtUp)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        <section className="amenity-card dh-plan-card" aria-labelledby="plan-cost-title" data-testid="plan-costs">
          <h3 id="plan-cost-title" className="dh-plan-subtitle">Area and rough cost</h3>
          <dl className="dh-plan-costs">
            <div>
              <dt>{plan.kind === 'plot' ? 'Plot area' : 'Flat area'}</dt>
              <dd>{sqft(plan.plotArea)}</dd>
            </div>
            <div>
              <dt>Built-up area{plan.floors.length > 1 ? ', all floors' : ''}</dt>
              <dd>{sqft(plan.builtUp)}</dd>
            </div>
            {costs.build && (
              <div>
                <dt>Construction <small>{rateText(costs.budget.build)}</small></dt>
                <dd>{rupeeRange(costs.build)}</dd>
              </div>
            )}
            <div>
              <dt>Interiors and furniture <small>{rateText(costs.budget.interior)}</small></dt>
              <dd>{rupeeRange(costs.interior)}</dd>
            </div>
            <div className="dh-plan-total">
              <dt>Total, roughly</dt>
              <dd>
                {rupeeRange(total)}
                {rate && (
                  <small>
                    ≈ ${Math.round(total[0] / rate.rate).toLocaleString('en-US')} – ${Math.round(total[1] / rate.rate).toLocaleString('en-US')}
                  </small>
                )}
              </dd>
            </div>
          </dl>
          <p className="dh-tool-note">
            Rough rates for a {costs.budget.label.toLowerCase()} finish. Real costs vary a lot by city, materials and builder.
          </p>
        </section>
      </div>

      {plan.interior.length > 0 && (
        <section className="amenity-card dh-plan-card" aria-labelledby="plan-interior-title">
          <h3 id="plan-interior-title" className="dh-plan-subtitle">
            <IoColorPaletteOutline aria-hidden="true" /> Interior ideas · {styleLabel}
          </h3>
          <div className="dh-plan-interior">
            {plan.interior.map((item) => (
              <article key={item.room} className="dh-plan-idea">
                <h4>{item.room}</h4>
                {item.colors.length > 0 && (
                  <ul className="dh-plan-colours" aria-label={`Colours for the ${item.room.toLowerCase()}`}>
                    {item.colors.map((colour) => (
                      <li key={colour.hex + colour.name}>
                        <i style={{ background: colour.hex }} aria-hidden="true" />
                        {colour.name}
                      </li>
                    ))}
                  </ul>
                )}
                {item.flooring && <p><b>Flooring:</b> {item.flooring}</p>}
                {item.furniture && <p><b>Furniture:</b> {item.furniture}</p>}
                {item.tip && <p className="dh-plan-tip"><IoBulbOutline aria-hidden="true" /> {item.tip}</p>}
              </article>
            ))}
          </div>
        </section>
      )}

      {(plan.vastu.length > 0 || plan.notes.length > 0) && (
        <div className="dh-plan-grid">
          {plan.vastu.length > 0 && (
            <section className="amenity-card dh-plan-card" aria-labelledby="plan-vastu-title">
              <h3 id="plan-vastu-title" className="dh-plan-subtitle">
                <IoCompassOutline aria-hidden="true" /> Vastu tips
              </h3>
              <ul className="dh-plan-list" data-testid="plan-vastu">
                {plan.vastu.map((tip) => <li key={tip}>{tip}</li>)}
              </ul>
            </section>
          )}
          {plan.notes.length > 0 && (
            <section className="amenity-card dh-plan-card" aria-labelledby="plan-notes-title">
              <h3 id="plan-notes-title" className="dh-plan-subtitle">
                <IoInformationCircleOutline aria-hidden="true" /> Notes from the AI
              </h3>
              <ul className="dh-plan-list">
                {plan.notes.map((note) => <li key={note}>{note}</li>)}
              </ul>
            </section>
          )}
        </div>
      )}

      <p className="dh-plan-disclaimer">
        <IoInformationCircleOutline aria-hidden="true" /> This is an AI concept to explore ideas, not an architect-approved or structural drawing.
        Before you build, have a licensed architect and engineer prepare the plans and check your local building rules.
      </p>
    </div>
  );
};

export default PlanResult;
