import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  IoAlertCircleOutline,
  IoBusinessOutline,
  IoCameraOutline,
  IoCashOutline,
  IoCloseOutline,
  IoColorPaletteOutline,
  IoCompassOutline,
  IoCubeOutline,
  IoGridOutline,
  IoInformationCircleOutline,
  IoLockClosedOutline,
  IoMapOutline,
  IoSparklesOutline,
} from 'react-icons/io5';
import NavBar from './NavBar';
import PageHeader from '../common/PageHeader';
import PlanResult from '../planner/PlanResult';
import { api } from '../../config/api';
import { getUser } from '../../config/auth';
import { formatPlace } from '../../config/property';
import {
  BUDGETS,
  EXTRAS,
  FACINGS,
  KINDS,
  LIMITS,
  MAX_NOTES,
  MAX_PHOTO_BYTES,
  MAX_ROOMS,
  PHOTO_TYPES,
  STYLES,
  loadForm,
  loadPlan,
  requestPlan,
  saveForm,
  savePlan,
  shrinkPhoto,
  sizeForArea,
  useAiEnabled,
} from '../../config/planner';

const DEFAULT_FORM = {
  kind: 'plot',
  width: '30',
  depth: '40',
  facing: 'east',
  floors: '2',
  bedrooms: '3',
  bathrooms: '3',
  extras: ['parking', 'puja'],
  style: 'modern',
  budget: 'standard',
  vastu: true,
  notes: '',
};

const FLOORS = [
  { value: '1', label: 'Ground only' },
  { value: '2', label: 'Ground + 1' },
  { value: '3', label: 'Ground + 2' },
];
const COUNTS = Array.from({ length: MAX_ROOMS }, (_, i) => String(i + 1));
const capital = (word) => word[0].toUpperCase() + word.slice(1);
const plotOnly = (value) => EXTRAS.find((extra) => extra.value === value)?.plotOnly;

// A saved draft, with anything that is no longer a choice put back to the default.
const restoreForm = (saved) => {
  if (!saved || typeof saved !== 'object') return DEFAULT_FORM;
  const pick = (key, choices) => (choices.includes(saved[key]) ? saved[key] : DEFAULT_FORM[key]);
  const text = (key) => (typeof saved[key] === 'string' ? saved[key] : DEFAULT_FORM[key]);
  return {
    kind: pick('kind', KINDS.map((kind) => kind.value)),
    width: text('width'),
    depth: text('depth'),
    facing: pick('facing', FACINGS),
    floors: pick('floors', FLOORS.map((floor) => floor.value)),
    bedrooms: pick('bedrooms', COUNTS),
    bathrooms: pick('bathrooms', COUNTS),
    extras: Array.isArray(saved.extras) ? saved.extras.filter((value) => EXTRAS.some((extra) => extra.value === value)) : DEFAULT_FORM.extras,
    style: pick('style', STYLES.map((style) => style.value)),
    budget: pick('budget', BUDGETS.map((budget) => budget.value)),
    vastu: typeof saved.vastu === 'boolean' ? saved.vastu : DEFAULT_FORM.vastu,
    notes: text('notes').slice(0, MAX_NOTES),
  };
};

// What is wrong with the size, the same way the API would say it, or ''.
const sizeProblem = (form) => {
  const { side: [low, high], area: most } = LIMITS[form.kind];
  const width = Number(form.width);
  const depth = Number(form.depth);
  if (!form.width || !form.depth || !(width >= low && width <= high && depth >= low && depth <= high)) {
    return `Width and depth must be ${low} to ${high} feet.`;
  }
  if (width * depth > most) {
    return `That is ${Math.round(width * depth).toLocaleString('en-IN')} sq ft. The planner takes ${form.kind}s up to ${most.toLocaleString('en-IN')} sq ft.`;
  }
  return '';
};

// The form as the API takes it.
const requestFields = (form) => ({
  kind: form.kind,
  width: form.width,
  depth: form.depth,
  facing: form.facing,
  ...(form.kind === 'plot' ? { floors: form.floors } : {}),
  bedrooms: form.bedrooms,
  bathrooms: form.bathrooms,
  extras: form.extras.filter((value) => form.kind === 'plot' || !plotOnly(value)),
  style: form.style,
  budget: form.budget,
  vastu: form.vastu,
  notes: form.notes.trim(),
});

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const rateText = ([low, high]) => `₹${low.toLocaleString('en-IN')}–${high.toLocaleString('en-IN')}`;

// Radio buttons drawn as a row of pills.
const Pills = ({ name, legend, options, value, onChange, hint }) => (
  <fieldset className="dh-planner-field">
    <legend className="form-label">{legend}</legend>
    <div className="dh-pills">
      {options.map((option) => (
        <label key={option.value} className={`dh-pill ${value === option.value ? 'is-active' : ''}`}>
          <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} />
          {option.label}
        </label>
      ))}
    </div>
    {hint && <p className="dh-planner-hint">{hint}</p>}
  </fieldset>
);

const BENEFITS = [
  { icon: <IoGridOutline />, title: 'Furnished floor plan', text: 'Every room drawn to scale, with doors, windows and furniture.' },
  { icon: <IoCubeOutline />, title: '3D view', text: 'Turn the house around and look into each floor.' },
  { icon: <IoColorPaletteOutline />, title: 'Interior ideas', text: 'Colours, flooring and furniture for the main rooms.' },
  { icon: <IoCompassOutline />, title: 'Vastu tips', text: 'Where the door, kitchen, bedrooms and puja room go.' },
  { icon: <IoCashOutline />, title: 'Rough cost', text: 'Building and interiors at typical rates per sq ft.' },
];

// The AI Home Planner: describe an empty plot or flat (and add a photo of
// it if you like), and the AI designs a furnished home for it.
const HomePlanner = () => {
  const [searchParams] = useSearchParams();
  const fromId = searchParams.get('from');
  const [user] = useState(getUser);
  const aiEnabled = useAiEnabled();
  const [form, setForm] = useState(() => restoreForm(loadForm()));
  const [plan, setPlan] = useState(() => (fromId ? null : loadPlan()));
  const [lastPlan, setLastPlan] = useState(loadPlan);
  const [listing, setListing] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [photoError, setPhotoError] = useState('');
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');
  const controllerRef = useRef(null);
  const resultRef = useRef(null);
  const formRef = useRef(null);
  const showResult = useRef(false);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const toggleExtra = (value) =>
    setForm((current) => ({
      ...current,
      extras: current.extras.includes(value) ? current.extras.filter((item) => item !== value) : [...current.extras, value],
    }));

  // Keep the form in this browser, so it survives a trip to the login page.
  useEffect(() => {
    saveForm(form);
  }, [form]);

  // Coming from a listing: plan its land or flat.
  useEffect(() => {
    if (!fromId) return undefined;
    let live = true;
    api.get(`/api/property/${fromId}`).then((response) => {
      const property = response?.data?.code == 200 ? response.data.data : null;
      if (!live || !property || !['land', 'flat'].includes(property.propertyType)) return;
      const kind = property.propertyType === 'land' ? 'plot' : 'flat';
      const limits = LIMITS[kind];
      const [width, depth] = property.area > 0 ? sizeForArea(property.area) : [];
      const fits = width >= limits.side[0] && Math.max(width, depth) <= limits.side[1] && width * depth <= limits.area;
      setListing({ property, guessed: fits });
      setForm((current) => ({
        ...current,
        kind,
        ...(fits ? { width: String(width), depth: String(depth) } : {}),
        ...(kind === 'flat' && property.bedrooms > 0 && property.bedrooms <= MAX_ROOMS ? { bedrooms: String(property.bedrooms) } : {}),
        ...(kind === 'flat' && property.bathrooms > 0 && property.bathrooms <= MAX_ROOMS ? { bathrooms: String(property.bathrooms) } : {}),
      }));
    });
    return () => {
      live = false;
    };
  }, [fromId]);

  // The clock while the AI works.
  useEffect(() => {
    if (!busy) return undefined;
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [busy]);

  // Stop asking when the visitor leaves the page.
  useEffect(() => () => controllerRef.current?.abort(), []);

  // Free the photo's preview when it is replaced or removed.
  useEffect(() => () => photo && URL.revokeObjectURL(photo.url), [photo]);

  // Bring a new plan into view.
  useEffect(() => {
    if (plan && showResult.current) {
      showResult.current = false;
      resultRef.current?.focus({ preventScroll: true });
      resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [plan]);

  const choosePhoto = async (file) => {
    setPhotoError('');
    if (!file) return;
    if (!PHOTO_TYPES.split(',').includes(file.type)) {
      setPhotoError('Choose a JPG, PNG, WEBP or GIF photo.');
      return;
    }
    const small = await shrinkPhoto(file);
    if (small.size > MAX_PHOTO_BYTES) {
      setPhotoError('That photo is too big. Please choose one under 5 MB.');
      return;
    }
    setPhoto({ file: small, url: URL.createObjectURL(small), name: file.name });
  };

  const submit = async (event) => {
    event.preventDefault();
    const problem = sizeProblem(form);
    if (problem) {
      setError(problem);
      formRef.current?.querySelector('#plan-width')?.focus();
      return;
    }
    setError('');
    setElapsed(0);
    setBusy(true);
    const controller = new AbortController();
    controllerRef.current = controller;
    const result = await requestPlan(requestFields(form), photo?.file, controller.signal);
    // Cancelled, or the visitor left the page.
    if (controller.signal.aborted) return;
    controllerRef.current = null;
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    savePlan(result.plan);
    setLastPlan(result.plan);
    showResult.current = true;
    setPlan(result.plan);
  };

  const cancel = () => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setBusy(false);
  };

  const startOver = () => {
    setPlan(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isPlot = form.kind === 'plot';
  const width = Number(form.width);
  const depth = Number(form.depth);
  const area = width > 0 && depth > 0 ? Math.round(width * depth) : 0;
  const budget = BUDGETS.find((item) => item.value === form.budget);
  const extras = EXTRAS.filter((extra) => isPlot || !extra.plotOnly);
  const [low, high] = LIMITS[form.kind].side;
  const sizeError = error && error === sizeProblem(form);

  return (
    <>
      <NavBar />
      <PageHeader
        eyebrow="AI Home Planner"
        title="Design your future home"
        subtitle="Describe your empty plot or flat, or add a photo of it, and the AI draws a furnished floor plan with room sizes, a 3D view, interior ideas, Vastu tips and a rough cost."
        align="center"
      />

      <section className="dh-container dh-overlap pb-5 dh-planner">
        {plan ? (
          <div ref={resultRef} tabIndex={-1} className="dh-planner-result">
            <PlanResult key={plan.title + plan.floors.length} plan={plan} onReset={startOver} />
          </div>
        ) : (
          <div className="row g-4">
            <div className="col-lg-8">
              <form ref={formRef} className="form-box dh-planner-form" onSubmit={submit} noValidate aria-busy={busy}>
                {aiEnabled === false && (
                  <div className="alert alert-light dh-planner-alert" role="note">
                    <IoInformationCircleOutline aria-hidden="true" /> The AI Home Planner is not available on this server right now. Please try again later.
                  </div>
                )}
                {listing && (
                  <div className="dh-planner-listing" role="note">
                    <IoSparklesOutline aria-hidden="true" />
                    <p className="mb-0">
                      Planning for <Link to={`/property/${listing.property._id}`}>{listing.property.title}</Link>
                      {listing.property.area > 0 && `, ${listing.property.area.toLocaleString('en-IN')} sq ft`} in {formatPlace(listing.property)}.{' '}
                      {listing.guessed
                        ? 'The width and depth are a guess from its area: change them to the real size.'
                        : 'Enter its width and depth below.'}
                    </p>
                  </div>
                )}
                {lastPlan && (
                  <p className="dh-planner-last">
                    Your last plan: <strong>{lastPlan.title}</strong>{' '}
                    <button type="button" className="btn btn-link p-0 align-baseline" onClick={() => setPlan(lastPlan)}>Show it</button>
                  </p>
                )}

                <fieldset disabled={busy} className="dh-planner-fields">
                  <fieldset className="dh-planner-field">
                    <legend className="form-label">What do you have?</legend>
                    <div className="dh-kind-cards">
                      {KINDS.map((kind) => (
                        <label key={kind.value} className={`dh-kind-card ${form.kind === kind.value ? 'is-active' : ''}`}>
                          <input type="radio" name="kind" value={kind.value} checked={form.kind === kind.value} onChange={() => set('kind', kind.value)} />
                          <span className="dh-icon dh-icon-sm" aria-hidden="true">{kind.value === 'plot' ? <IoMapOutline /> : <IoBusinessOutline />}</span>
                          <span>
                            <strong>{kind.label}</strong>
                            <small>{kind.hint}</small>
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  <div className="dh-planner-field">
                    <div className="row g-3">
                      <div className="col-sm-6">
                        <label className="form-label" htmlFor="plan-width">Width, along the {isPlot ? 'road' : 'main door side'}</label>
                        <div className="input-group">
                          <input
                            id="plan-width"
                            type="number"
                            inputMode="decimal"
                            min={low}
                            max={high}
                            step="0.5"
                            className="form-control"
                            value={form.width}
                            onChange={(event) => set('width', event.target.value)}
                            aria-invalid={sizeError || undefined}
                            aria-describedby="plan-size-note"
                          />
                          <span className="input-group-text">ft</span>
                        </div>
                      </div>
                      <div className="col-sm-6">
                        <label className="form-label" htmlFor="plan-depth">Depth, front to back</label>
                        <div className="input-group">
                          <input
                            id="plan-depth"
                            type="number"
                            inputMode="decimal"
                            min={low}
                            max={high}
                            step="0.5"
                            className="form-control"
                            value={form.depth}
                            onChange={(event) => set('depth', event.target.value)}
                            aria-invalid={sizeError || undefined}
                            aria-describedby="plan-size-note"
                          />
                          <span className="input-group-text">ft</span>
                        </div>
                      </div>
                    </div>
                    <p id="plan-size-note" className="dh-planner-hint">
                      {area > 0 && <strong>{area.toLocaleString('en-IN')} sq ft. </strong>}
                      {low} to {high} ft a side, up to {LIMITS[form.kind].area.toLocaleString('en-IN')} sq ft.
                    </p>
                  </div>

                  <Pills
                    name="facing"
                    legend={isPlot ? 'Which side is the road on?' : 'Which way does the main door face?'}
                    options={FACINGS.map((facing) => ({ value: facing, label: capital(facing) }))}
                    value={form.facing}
                    onChange={(value) => set('facing', value)}
                  />

                  {isPlot && (
                    <Pills name="floors" legend="Floors" options={FLOORS} value={form.floors} onChange={(value) => set('floors', value)} />
                  )}

                  <div className="dh-planner-field">
                    <div className="row g-3">
                      <div className="col-6">
                        <label className="form-label" htmlFor="plan-bedrooms">Bedrooms</label>
                        <select id="plan-bedrooms" className="form-select" value={form.bedrooms} onChange={(event) => set('bedrooms', event.target.value)}>
                          {COUNTS.map((count) => <option key={count} value={count}>{count}</option>)}
                        </select>
                      </div>
                      <div className="col-6">
                        <label className="form-label" htmlFor="plan-bathrooms">Bathrooms</label>
                        <select id="plan-bathrooms" className="form-select" value={form.bathrooms} onChange={(event) => set('bathrooms', event.target.value)}>
                          {COUNTS.map((count) => <option key={count} value={count}>{count}</option>)}
                        </select>
                      </div>
                    </div>
                  </div>

                  <fieldset className="dh-planner-field">
                    <legend className="form-label">Also wanted</legend>
                    <div className="dh-pills">
                      {extras.map((extra) => (
                        <label key={extra.value} className={`dh-pill ${form.extras.includes(extra.value) ? 'is-active' : ''}`}>
                          <input type="checkbox" name="extras" value={extra.value} checked={form.extras.includes(extra.value)} onChange={() => toggleExtra(extra.value)} />
                          {extra.label}
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  <Pills name="style" legend="Interior style" options={STYLES} value={form.style} onChange={(value) => set('style', value)} />

                  <Pills
                    name="budget"
                    legend="Budget"
                    options={BUDGETS}
                    value={form.budget}
                    onChange={(value) => set('budget', value)}
                    hint={budget && (isPlot
                      ? `About ${rateText(budget.build)} per sq ft to build and ${rateText(budget.interior)} for interiors.`
                      : `About ${rateText(budget.interior)} per sq ft for interiors and furniture.`)}
                  />

                  <div className="dh-planner-field form-check form-switch">
                    <input className="form-check-input" type="checkbox" role="switch" id="plan-vastu" checked={form.vastu} onChange={(event) => set('vastu', event.target.checked)} />
                    <label className="form-check-label" htmlFor="plan-vastu">Follow Vastu</label>
                  </div>

                  <div className="dh-planner-field">
                    <div className="dh-label-row">
                      <label className="form-label" htmlFor="plan-notes">Anything else? <span className="dh-planner-optional">(optional)</span></label>
                      <small className="dh-planner-count" aria-live="polite">{form.notes.length}/{MAX_NOTES}</small>
                    </div>
                    <textarea
                      id="plan-notes"
                      rows="3"
                      maxLength={MAX_NOTES}
                      className="form-control"
                      placeholder="For example: a bedroom on the ground floor for my parents, an open kitchen, a home office."
                      value={form.notes}
                      onChange={(event) => set('notes', event.target.value)}
                    />
                  </div>

                  <div className="dh-planner-field">
                    <span className="form-label d-block" id="plan-photo-label">Photo of the {isPlot ? 'plot' : 'empty flat'} <span className="dh-planner-optional">(optional)</span></span>
                    {photo ? (
                      <div className="dh-planner-photo">
                        <img src={photo.url} alt={`Your photo: ${photo.name}`} />
                        <div>
                          <strong>{photo.name}</strong>
                          <small>The AI looks at the land or rooms, the light and the road. Sizes come from the numbers above.</small>
                        </div>
                        <button type="button" className="btn btn-sm dh-btn-outline" onClick={() => setPhoto(null)} aria-label="Remove the photo">
                          <IoCloseOutline aria-hidden="true" /> Remove
                        </button>
                      </div>
                    ) : (
                      <label
                        className="dh-planner-drop"
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) => {
                          event.preventDefault();
                          if (!busy) choosePhoto(event.dataTransfer.files?.[0]);
                        }}
                      >
                        <input
                          type="file"
                          accept={PHOTO_TYPES}
                          aria-labelledby="plan-photo-label"
                          aria-describedby="plan-photo-help"
                          onChange={(event) => {
                            choosePhoto(event.target.files?.[0]);
                            event.target.value = '';
                          }}
                        />
                        <IoCameraOutline aria-hidden="true" />
                        <span>
                          <strong>Add a photo</strong> or drop one here
                          <small id="plan-photo-help">JPG, PNG, WEBP or GIF. It is sent to the AI and not kept.</small>
                        </span>
                      </label>
                    )}
                    {photoError && <p className="text-danger small mt-2 mb-0" role="alert">{photoError}</p>}
                  </div>
                </fieldset>

                {error && (
                  <div className="dh-planner-error" role="alert">
                    <IoAlertCircleOutline aria-hidden="true" /> {error}
                  </div>
                )}

                {busy ? (
                  <div className="dh-planner-busy">
                    <span className="spinner-border" aria-hidden="true" />
                    <div role="status">
                      <strong>The AI is designing your home…</strong>
                      <small>This usually takes one to two minutes.</small>
                    </div>
                    <span className="dh-planner-clock" aria-hidden="true">{clock(elapsed)}</span>
                    <button type="button" className="btn btn-sm dh-btn-outline" onClick={cancel}>Cancel</button>
                  </div>
                ) : (
                  <div className="dh-planner-submit">
                    {user ? (
                      <button type="submit" className="dh-btn dh-btn-accent" disabled={aiEnabled === false}>
                        <IoSparklesOutline aria-hidden="true" /> Design my home
                      </button>
                    ) : (
                      <Link to="/login" state={{ from: '/home-planner' }} className="dh-btn">
                        <IoLockClosedOutline aria-hidden="true" /> Log in to design your home
                      </Link>
                    )}
                    <small>{user ? 'Free. Your details are kept in this browser.' : 'It is free: log in or create an account first. Your details stay filled in.'}</small>
                  </div>
                )}
              </form>
            </div>

            <div className="col-lg-4">
              <aside className="amenity-card dh-planner-side" aria-labelledby="planner-benefits">
                <h2 id="planner-benefits">What you get</h2>
                <ul>
                  {BENEFITS.map((item) => (
                    <li key={item.title}>
                      <span className="dh-icon dh-icon-sm" aria-hidden="true">{item.icon}</span>
                      <span>
                        <strong>{item.title}</strong>
                        <small>{item.text}</small>
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="dh-tool-note">
                  The plan is an AI concept to explore ideas. Have a licensed architect prepare the real drawings before you build.
                </p>
              </aside>
            </div>
          </div>
        )}
      </section>
    </>
  );
};

export default HomePlanner;
