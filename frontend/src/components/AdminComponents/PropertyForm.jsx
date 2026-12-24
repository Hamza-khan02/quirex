import React, { useEffect, useState } from 'react';
import { FaHome, FaDollarSign, FaRupeeSign, FaAlignLeft } from 'react-icons/fa';
import { IoBedOutline } from 'react-icons/io5';
import { BiArea } from 'react-icons/bi';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { LuBath } from 'react-icons/lu';
import PageHeader from '../common/PageHeader';
import { api, getImageUrl } from '../../config/api';
import { SITE } from '../../config/site';
import { LISTER_LABELS } from '../../config/lister';
import { AmenityIcon } from '../common/Amenities';
import LocationFields from '../common/LocationFields';
import PinField from './PinField';
import PriceSuggestion from './PriceSuggestion';
import { PROPERTY_TYPES, LISTING_TYPES, AMENITIES, MAX_GALLERY, formatPrice } from '../../config/property';
import { PINCODE_PATTERN, forgetLocations } from '../../config/locations';
import {
  useRupeeRate,
  rupeePrice,
  rateNote,
  formatRupees,
  typedCurrency,
  rememberTypedCurrency,
  readRupees,
  groupRupees,
  rupeesToDollars,
} from '../../config/currency';
import CurrencySwitch from '../common/CurrencySwitch';
import { insideIndia } from '../../config/map';

// Set by LocationFields and PinField rather than typed into registered
// inputs.
const PLACE_FIELDS = ['state', 'city', 'pincode', 'location'];
const PIN_FIELDS = ['lat', 'lng'];

const text = (value) => String(value ?? '').trim();

// Number inputs give '' when empty; turn that into a default (or undefined).
const emptyTo = (fallback) => (value, original) => (original === '' ? fallback : value);

const buildSchema = (imageRequired) => yup.object().shape({
  title: yup.string().trim().required().min(2).max(60),
  listingType: yup.string().oneOf(LISTING_TYPES.map((t) => t.value)).required(),
  propertyType: yup.string().oneOf(PROPERTY_TYPES.map((t) => t.value)).required(),
  price: yup.number().typeError('Price must be a number').required().positive(),
  bedrooms: yup.number().transform(emptyTo(0)).typeError('Bedrooms must be a number').integer().min(0).max(50),
  bathrooms: yup.number().transform(emptyTo(0)).typeError('Bathrooms must be a number').integer().min(0).max(50),
  area: yup.number().transform(emptyTo(undefined)).typeError('Area must be a number').min(0),
  state: yup.string().trim().required('Choose the state.'),
  city: yup.string().trim().required('Choose the city or district.'),
  pincode: yup
    .string()
    .trim()
    .test('pincode', 'A pincode has 6 digits and does not start with 0.', (value) => !value || PINCODE_PATTERN.test(value)),
  location: yup
    .string()
    .trim()
    .required('Enter the area or locality, such as the road or neighbourhood.')
    .min(2, 'The area must be at least 2 characters.')
    .max(60, 'The area can be at most 60 characters.'),
  description: yup.string().trim().required().min(2).max(500),
  pic: imageRequired
    ? yup.mixed().test('required', 'Image is required', (files) => files?.length > 0)
    : yup.mixed(),
  gallery: yup.mixed(),
  // An array of ticked values (react-hook-form gives false when none are).
  amenities: yup.mixed(),
  featured: yup.boolean(),
  // An owner's or agent's account id, or '' for the site's own team.
  listedBy: yup.string(),
  // The map pin: both coordinates, a point in India, or neither.
  lat: yup
    .mixed()
    .test('both', 'Enter both the latitude and the longitude, or remove the pin.', (value, { parent }) => !text(value) === !text(parent.lng))
    .test('india', 'The pin must be a point in India: latitude 6 to 38, longitude 68 to 98.', (value, { parent }) => {
      if (!text(value) || !text(parent.lng)) return true;
      const lat = Number(text(value));
      const lng = Number(text(parent.lng));
      return Number.isFinite(lat) && Number.isFinite(lng) && insideIndia(lat, lng);
    }),
  lng: yup.mixed(),
});

// Shared by Add Property and Edit Property. `onSubmit` receives FormData and
// returns true when the save worked. `currentGallery` lists the extra photos
// the property already has; each can be marked for removal.
const PropertyForm = ({
  title,
  submitLabel,
  onSubmit,
  defaultValues,
  currentImage,
  currentGallery = [],
  imageRequired = false,
  resetOnSuccess = false,
}) => {
  // Existing gallery photos the admin chose to remove.
  const [removed, setRemoved] = useState([]);
  const { register, handleSubmit, reset, watch, setValue, setError, formState: { errors, isSubmitting, isSubmitted } } = useForm({
    resolver: yupResolver(buildSchema(imageRequired)),
    defaultValues: {
      title: defaultValues?.title ?? '',
      listingType: defaultValues?.listingType ?? 'sale',
      propertyType: defaultValues?.propertyType ?? 'house',
      price: defaultValues?.price ?? '',
      bedrooms: defaultValues?.bedrooms ?? '',
      bathrooms: defaultValues?.bathrooms ?? '',
      area: defaultValues?.area ?? '',
      state: defaultValues?.state ?? '',
      city: defaultValues?.city ?? '',
      pincode: defaultValues?.pincode ?? '',
      location: defaultValues?.location ?? '',
      lat: defaultValues?.lat ?? '',
      lng: defaultValues?.lng ?? '',
      description: defaultValues?.description ?? '',
      amenities: defaultValues?.amenities ?? [],
      featured: defaultValues?.featured ?? false,
      listedBy: defaultValues?.listedBy ?? '',
    },
  });

  // Owners and agents the property can be listed under. Blocked ones are
  // left out, unless the property is already theirs.
  const [listers, setListers] = useState(null);
  useEffect(() => {
    api.get('/api/admin-user-list?type=lister').then((response) => {
      setListers(response?.data?.code == 200 ? response.data.data : []);
    });
  }, []);
  const currentLister = defaultValues?.listedBy ?? '';
  const listerOptions = (listers ?? []).filter((lister) => !lister.isBlocked || lister._id === currentLister);
  const listerOptionLabel = (lister) =>
    `${lister.name} (${[
      LISTER_LABELS[lister.userType] ?? lister.userType,
      lister.agency,
      lister.verified ? 'verified' : 'not verified',
      lister.isBlocked && 'blocked',
    ].filter(Boolean).join(', ')})`;
  useEffect(() => {
    for (const name of [...PLACE_FIELDS, ...PIN_FIELDS]) register(name);
  }, [register]);
  const [state, city, pincode, location] = watch(PLACE_FIELDS);
  const [lat, lng] = watch(PIN_FIELDS);
  const changePin = (newLat, newLng) => changePlace({ lat: newLat, lng: newLng });
  const changePlace = (patch) => {
    for (const [name, value] of Object.entries(patch)) {
      setValue(name, value, { shouldDirty: true, shouldValidate: isSubmitted });
    }
  };

  const isRent = watch('listingType') === 'rent';
  const listing = isRent ? 'rent' : 'sale';
  const rate = useRupeeRate();
  const price = watch('price');

  // Prices are saved in dollars but can be typed in rupees (once the rate is
  // known); the choice is remembered on this browser.
  const [currency, setCurrency] = useState(typedCurrency);
  // The rupees as typed; null shows the saved price in rupees.
  const [rupeesText, setRupeesText] = useState(null);
  const inRupees = currency === 'INR' && Boolean(rate);
  const shownRupees =
    rupeesText ?? (Number(price) > 0 && rate ? groupRupees(Number(price) * rate.rate) : '');
  const typedRupees = inRupees ? readRupees(shownRupees) : NaN;
  const perMonth = isRent ? '/month' : '';

  const chooseCurrency = (next) => {
    setCurrency(next);
    setRupeesText(null);
    rememberTypedCurrency(next);
  };
  // Typing rupees sets the dollar price that is saved.
  const changeRupees = (event) => {
    const { value } = event.target;
    setRupeesText(value);
    const amount = readRupees(value);
    const dollars = value.trim() === '' ? '' : Number.isFinite(amount) ? String(rupeesToDollars(amount, rate)) : value;
    setValue('price', dollars, { shouldDirty: true, shouldValidate: isSubmitted });
  };
  // The suggested price's button: the dollars go in the price box, and the
  // rupee box (if shown) shows them in rupees.
  const applySuggestedPrice = (dollars) => {
    setRupeesText(null);
    setValue('price', String(dollars), { shouldDirty: true, shouldValidate: isSubmitted });
  };
  const [propertyType, area, bedrooms] = watch(['propertyType', 'area', 'bedrooms']);

  let priceHint = '';
  if (inRupees) {
    if (Number.isFinite(typedRupees) && typedRupees > 0) {
      const exact = formatRupees(typedRupees, { exact: true });
      const short = formatRupees(typedRupees);
      priceHint = `${exact}${perMonth}${short !== exact ? ` (${short})` : ''} = ${formatPrice(rupeesToDollars(typedRupees, rate), listing)} at ${rateNote(rate)}`;
    }
  } else if (Number(price) > 0 && rate) {
    priceHint = `${rupeePrice(price, listing, rate)} at ${rateNote(rate)}`;
  }
  const newPhotoCount = watch('gallery')?.length ?? 0;
  const keptCount = currentGallery.filter((name) => !removed.includes(name)).length;

  const toggleRemoved = (name) =>
    setRemoved((list) => (list.includes(name) ? list.filter((item) => item !== name) : [...list, name]));

  const submit = async (data) => {
    const newPhotos = Array.from(data.gallery ?? []);
    if (keptCount + newPhotos.length > MAX_GALLERY) {
      setError('gallery', {
        message: `A property can have at most ${MAX_GALLERY} extra photos. You have ${keptCount + newPhotos.length}; remove some first.`,
      });
      return;
    }

    const formData = new FormData();
    for (const field of ['title', 'listingType', 'propertyType', 'price', 'bedrooms', 'bathrooms', 'state', 'city', 'pincode', 'location', 'description']) {
      formData.append(field, String(data[field]));
    }
    // An empty area clears it.
    formData.append('area', data.area === undefined ? '' : String(data.area));
    // Both empty removes the pin.
    formData.append('lat', text(data.lat));
    formData.append('lng', text(data.lng));
    if (data.pic?.[0]) formData.append('pic', data.pic[0]);
    const amenities = Array.isArray(data.amenities) ? data.amenities : data.amenities ? [data.amenities] : [];
    for (const name of amenities) formData.append('amenities', name);
    formData.append('featured', data.featured ? 'true' : 'false');
    formData.append('listedBy', data.listedBy ?? '');
    for (const file of newPhotos) formData.append('gallery', file);
    for (const name of removed) formData.append('removeGallery', name);

    const saved = await onSubmit(formData);
    // The number of properties per place has changed.
    if (saved) forgetLocations();
    if (saved && resetOnSuccess) {
      reset();
      setRemoved([]);
      setRupeesText(null);
    }
  };

  return (
    <>
    <PageHeader eyebrow="Admin" title={title} subtitle="Give buyers what they look for first: price, location, size and a clear photo." />
    <div className="dh-container dh-overlap pb-5">
      <div className="row justify-content-center">
        <div className="col-lg-10 col-xl-9">
          <div className="form-box">
            <form onSubmit={handleSubmit(submit)}>
              <div className="row g-3">

                <div className="col-md-6">
                  <label htmlFor="pf-title" className="form-label">Title</label>
                  <div className="input-group">
                    <span className="input-group-text"><FaHome /></span>
                    <input id="pf-title" {...register('title')} type="text" className="form-control" placeholder="Enter title" />
                  </div>
                  {errors?.title && <p className='text-danger'>{errors.title.message}</p>}
                </div>

                <div className="col-md-3 col-6">
                  <label htmlFor="pf-listingType" className="form-label">Listing</label>
                  <select id="pf-listingType" {...register('listingType')} className="form-select">
                    {LISTING_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                  </select>
                </div>

                <div className="col-md-3 col-6">
                  <label htmlFor="pf-propertyType" className="form-label">Type</label>
                  <select id="pf-propertyType" {...register('propertyType')} className="form-select">
                    {PROPERTY_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                  </select>
                </div>

                <div className="col-md-4">
                  <div className="dh-label-row">
                    <label htmlFor={inRupees ? 'pf-price-rupees' : 'pf-price'} className="form-label">
                      {isRent ? 'Monthly Rent' : 'Price'} ({inRupees ? '₹' : '$'})
                    </label>
                    <CurrencySwitch idPrefix="pf" value={inRupees ? 'INR' : 'USD'} onChange={chooseCurrency} rupeesDisabled={!rate} />
                  </div>
                  {/* The dollar box stays on the page (hidden) while rupees are
                      typed: it holds the price that is saved. */}
                  <div className="input-group" hidden={inRupees}>
                    <span className="input-group-text"><FaDollarSign /></span>
                    <input id="pf-price" {...register('price')} type="number" min="0" step="any" className="form-control" placeholder={isRent ? 'Rent per month' : 'Sale price'} aria-describedby={priceHint ? 'pf-price-inr' : undefined} />
                  </div>
                  {inRupees && (
                    <div className="input-group">
                      <span className="input-group-text"><FaRupeeSign /></span>
                      <input
                        id="pf-price-rupees"
                        type="text"
                        inputMode="decimal"
                        value={shownRupees}
                        onChange={changeRupees}
                        className="form-control"
                        placeholder={isRent ? 'Rent per month, e.g. 45,000' : 'Sale price, e.g. 85,00,000'}
                        aria-invalid={errors?.price ? 'true' : undefined}
                        aria-describedby={priceHint ? 'pf-price-inr' : undefined}
                      />
                    </div>
                  )}
                  {priceHint && <p id="pf-price-inr" className="form-text mb-0">{priceHint}</p>}
                  {inRupees && <p className="form-text mb-0">Saved in dollars; the site shows both.</p>}
                  {errors?.price && <p className='text-danger'>{errors.price.message}</p>}
                </div>

                <div className="col-md-2 col-6">
                  <label htmlFor="pf-bedrooms" className="form-label">Bedrooms</label>
                  <div className="input-group">
                    <span className="input-group-text"><IoBedOutline /></span>
                    <input id="pf-bedrooms" {...register('bedrooms')} type="number" min="0" step="1" className="form-control" placeholder="0" />
                  </div>
                  {errors?.bedrooms && <p className='text-danger'>{errors.bedrooms.message}</p>}
                </div>

                <div className="col-md-2 col-6">
                  <label htmlFor="pf-bathrooms" className="form-label">Bathrooms</label>
                  <div className="input-group">
                    <span className="input-group-text"><LuBath /></span>
                    <input id="pf-bathrooms" {...register('bathrooms')} type="number" min="0" step="1" className="form-control" placeholder="0" />
                  </div>
                  {errors?.bathrooms && <p className='text-danger'>{errors.bathrooms.message}</p>}
                </div>

                <div className="col-md-4">
                  <label htmlFor="pf-area" className="form-label">Area (sq ft)</label>
                  <div className="input-group">
                    <span className="input-group-text"><BiArea /></span>
                    <input id="pf-area" {...register('area')} type="number" min="0" step="any" className="form-control" placeholder="Optional" />
                  </div>
                  {errors?.area && <p className='text-danger'>{errors.area.message}</p>}
                </div>

                <LocationFields
                  idPrefix="pf"
                  mode="form"
                  values={{ state, city, pincode, location }}
                  onChange={changePlace}
                  errors={Object.fromEntries(PLACE_FIELDS.map((name) => [name, errors?.[name]?.message]))}
                  areaPlaceholder="e.g. Baner Road, near the IT park"
                  columns={{ state: 'col-md-6', city: 'col-md-6', pincode: 'col-md-4', location: 'col-md-8' }}
                />

                <PinField
                  lat={lat}
                  lng={lng}
                  place={{ state, city, pincode }}
                  onChange={changePin}
                  error={errors?.lat?.message}
                />

                {/* Once the place and size are in: what similar properties cost. */}
                <div className="col-12">
                  <PriceSuggestion
                    fields={{ listingType: listing, propertyType, state, city, area, bedrooms }}
                    price={price}
                    excludeId={defaultValues?._id}
                    onUse={applySuggestedPrice}
                  />
                </div>

                <div className="col-12">
                  <label htmlFor="pf-description" className="form-label">Description</label>
                  <div className="input-group">
                    <span className="input-group-text"><FaAlignLeft /></span>
                    <textarea id="pf-description" {...register('description')} rows="3" className="form-control" placeholder="Description" />
                  </div>
                  {errors?.description && <p className='text-danger'>{errors.description.message}</p>}
                </div>

                <fieldset className="col-12">
                  <legend className="form-label">Amenities</legend>
                  <div className="dh-amenity-picker">
                    {AMENITIES.map((amenity) => (
                      <label key={amenity.value} className="dh-amenity-option" htmlFor={`pf-amenity-${amenity.value}`}>
                        <input id={`pf-amenity-${amenity.value}`} type="checkbox" value={amenity.value} {...register('amenities')} />
                        <AmenityIcon name={amenity.value} />
                        {amenity.label}
                      </label>
                    ))}
                  </div>
                </fieldset>

                <div className="col-12">
                  <div className="form-check">
                    <input id="pf-featured" type="checkbox" className="form-check-input" {...register('featured')} />
                    <label htmlFor="pf-featured" className="form-check-label">Feature on the home page</label>
                  </div>
                  <p className="form-text mb-0">Featured properties are shown first under Featured Properties on the home page. Up to 8 at a time.</p>
                </div>

                <div className="col-md-8">
                  <label htmlFor="pf-listedBy" className="form-label">Listed by</label>
                  {/* Shown once the accounts are loaded, so the saved choice
                      has its option to select. */}
                  {listers ? (
                    <select id="pf-listedBy" {...register('listedBy')} className="form-select">
                      <option value="">{SITE.name} team</option>
                      {listerOptions.map((lister) => (
                        <option key={lister._id} value={lister._id}>{listerOptionLabel(lister)}</option>
                      ))}
                    </select>
                  ) : (
                    <select id="pf-listedBy" className="form-select" disabled><option>Loading owners and agents…</option></select>
                  )}
                  <p className="form-text mb-0">
                    Buyers see the owner or agent on the property and can call or message them directly. With the team, questions come to you through the Contact page.
                  </p>
                </div>

                <div className="col-md-6">
                  <label htmlFor="pf-pic" className="form-label">Cover photo{imageRequired ? '' : ' (leave empty to keep the current one)'}</label>
                  <input id="pf-pic" {...register('pic')} type="file" accept="image/*" className="form-control" />
                  {errors?.pic && <p className='text-danger'>{errors.pic.message}</p>}
                </div>

                {currentImage && (
                  <div className="col-md-6">
                    <span className="form-label d-block">Current cover photo</span>
                    <img src={getImageUrl(currentImage)} alt="Current cover" height="80" className="rounded" />
                  </div>
                )}

                <div className="col-12">
                  <label htmlFor="pf-gallery" className="form-label">More photos (optional, up to {MAX_GALLERY})</label>
                  <input id="pf-gallery" {...register('gallery')} type="file" accept="image/*" multiple className="form-control" />
                  <p className="form-text mb-0">
                    Shown in the gallery on the property page. You can select several at once.
                    {newPhotoCount > 0 && ` ${newPhotoCount} new ${newPhotoCount === 1 ? 'photo' : 'photos'} selected.`}
                  </p>
                  {errors?.gallery && <p className='text-danger'>{errors.gallery.message}</p>}
                </div>

                {currentGallery.length > 0 && (
                  <div className="col-12">
                    <span className="form-label d-block">Current extra photos ({keptCount} kept)</span>
                    <div className="dh-form-gallery">
                      {currentGallery.map((name, i) => {
                        const isRemoved = removed.includes(name);
                        return (
                          <div key={name} className={`dh-form-photo ${isRemoved ? 'is-removed' : ''}`}>
                            <img src={getImageUrl(name)} alt={`Extra photo ${i + 1}`} />
                            <button
                              type="button"
                              className={`btn btn-sm ${isRemoved ? 'btn-secondary' : 'btn-outline-danger'}`}
                              onClick={() => toggleRemoved(name)}
                              aria-pressed={isRemoved}
                              aria-label={`${isRemoved ? 'Keep' : 'Remove'} extra photo ${i + 1}`}
                            >
                              {isRemoved ? 'Undo' : 'Remove'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="mt-4">
                  <input type="submit" className="btn px-5 btn-login" value={isSubmitting ? 'Saving...' : submitLabel} disabled={isSubmitting} />
                </div>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
    </>
  );
};

export default PropertyForm;
