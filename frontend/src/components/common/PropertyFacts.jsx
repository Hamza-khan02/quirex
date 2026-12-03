import React from 'react';
import { IoBedOutline } from 'react-icons/io5';
import { LuBath } from 'react-icons/lu';
import { BiArea } from 'react-icons/bi';

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// Bedrooms, bathrooms and size as small pills. Missing values are left out.
const PropertyFacts = ({ property, className = '' }) => {
  const facts = [];
  if (property.bedrooms > 0) facts.push({ key: 'bed', icon: <IoBedOutline />, text: plural(property.bedrooms, 'Bed') });
  if (property.bathrooms > 0) facts.push({ key: 'bath', icon: <LuBath />, text: plural(property.bathrooms, 'Bath') });
  if (property.area > 0) facts.push({ key: 'area', icon: <BiArea />, text: `${property.area.toLocaleString('en-US')} sq ft` });
  if (facts.length === 0) return null;
  return (
    <ul className={`dh-facts ${className}`}>
      {facts.map((fact) => (
        <li key={fact.key}><span aria-hidden="true">{fact.icon}</span>{fact.text}</li>
      ))}
    </ul>
  );
};

export default PropertyFacts;
