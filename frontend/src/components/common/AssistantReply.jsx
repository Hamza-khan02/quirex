import React, { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { getImageUrl } from '../../config/api';
import { linkKind, parseReply } from '../../config/assistant';
import { formatPrice, formatPlace, STATUS_LABELS } from '../../config/property';
import RupeePrice from './RupeePrice';

const Inline = ({ parts, onNavigate }) =>
  parts.map((part, index) => {
    if (part.type === 'br') return <br key={index} />;
    if (part.type === 'bold') return <strong key={index}>{part.text}</strong>;
    if (part.type === 'link') {
      const kind = linkKind(part.href);
      if (kind === 'internal') {
        return <Link key={index} to={part.href} onClick={onNavigate}>{part.text}</Link>;
      }
      if (kind === 'external') {
        return <a key={index} href={part.href} target="_blank" rel="noopener noreferrer">{part.text}</a>;
      }
    }
    return <Fragment key={index}>{part.text}</Fragment>;
  });

// One answer from the assistant: its text, then cards for the listings it
// links to. onNavigate runs when a link inside the site is followed.
const AssistantReply = ({ text, cards = [], onNavigate }) => (
  <>
    {parseReply(text).map((block, index) => {
      if (block.type === 'p') {
        return <p key={index}><Inline parts={block.parts} onNavigate={onNavigate} /></p>;
      }
      const List = block.type;
      return (
        <List key={index}>
          {block.items.map((parts, item) => (
            <li key={item}><Inline parts={parts} onNavigate={onNavigate} /></li>
          ))}
        </List>
      );
    })}
    {cards.length > 0 && (
      <div className="dh-ai-cards">
        {cards.map((card) => (
          <Link key={card._id} to={`/property/${card._id}`} className="dh-ai-card" onClick={onNavigate}>
            {card.pic ? (
              <img src={getImageUrl(card.pic)} alt="" loading="lazy" />
            ) : (
              <span className="dh-ai-card-img" aria-hidden="true" />
            )}
            <span className="dh-ai-card-body">
              <b>{card.title}</b>
              <span className="dh-ai-card-price">
                {formatPrice(card.price, card.listingType)}
                <RupeePrice price={card.price} listingType={card.listingType} className="dh-inr dh-inr-inline" />
              </span>
              <span className="dh-ai-card-place">{formatPlace(card)}</span>
            </span>
            {card.status !== 'available' && (
              <span className="dh-ai-card-status">{STATUS_LABELS[card.status] ?? card.status}</span>
            )}
          </Link>
        ))}
      </div>
    )}
  </>
);

export default AssistantReply;
