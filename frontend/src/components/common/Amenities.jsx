import React from 'react';
import {
  FaParking, FaBolt, FaShieldAlt, FaDumbbell, FaSwimmingPool, FaSeedling, FaCouch, FaSnowflake, FaPaw,
} from 'react-icons/fa';
import { MdElevator } from 'react-icons/md';
import { AMENITIES, labelFor } from '../../config/property';

const ICONS = {
  parking: FaParking,
  lift: MdElevator,
  'power-backup': FaBolt,
  security: FaShieldAlt,
  gym: FaDumbbell,
  pool: FaSwimmingPool,
  garden: FaSeedling,
  furnished: FaCouch,
  'air-conditioning': FaSnowflake,
  'pet-friendly': FaPaw,
};

export const AmenityIcon = ({ name }) => {
  const Icon = ICONS[name];
  return Icon ? <Icon aria-hidden="true" /> : null;
};

// A property's amenities as labelled icons, for the detail page.
const AmenityList = ({ amenities }) => (
  <ul className="dh-amenities">
    {amenities.map((name) => (
      <li key={name}>
        <span className="dh-icon dh-icon-sm"><AmenityIcon name={name} /></span>
        {labelFor(AMENITIES, name)}
      </li>
    ))}
  </ul>
);

export default AmenityList;
